import unittest
import asyncio
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile

from fastapi import HTTPException
from fastapi import UploadFile
from openpyxl import Workbook, load_workbook
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base
from models import DailyTask, DailyTaskAssignee, DailyTaskAttachment, DailyTaskDownload, DailyTaskWorkbook, DailyTaskWorkLog, DailyTaskWorkLogAttachment, TicketingUser, ValidationCheck
from routers.daily_tasks import (
    AdminDailyTaskCreate,
    AdminDailyTaskUpdate,
    ChecklistProgressUpdate,
    ChecklistItemCreate,
    ChecklistSheetCreate,
    DailyTaskCreate,
    DailyTaskUpdate,
    EscalateDailyTask,
    TaskDownloadCreate,
    admin_create_daily_task,
    admin_delete_daily_task,
    admin_update_daily_task,
    get_admin_task_status_logbook,
    get_my_task_status_logbook,
    get_my_task_work_logbook,
    get_task_checklist_for_admin,
    get_my_task_checklist,
    get_my_checklist_document,
    get_checklist_document_for_admin,
    get_my_task_download,
    get_my_task_attachment,
    add_my_task_checklist_item,
    add_my_task_checklist_sheet,
    add_shared_task_checklist_sheet,
    update_my_task_checklist_item,
    upload_my_checklist_document,
    delete_my_checklist_document,
    upload_shared_daily_task_checklist,
    export_daily_tasks,
    create_my_daily_task,
    delete_my_task_attachment,
    escalate_my_daily_task,
    create_task_download,
    delete_task_download,
    list_daily_tasks_for_admin,
    list_validation_checks_for_tasks,
    list_my_daily_tasks,
    list_task_escalation_assignees,
    update_my_daily_task,
    upload_my_task_attachment,
    add_my_task_work_log,
    update_my_task_work_log,
    upload_task_download,
)

VALID_WORK_DESCRIPTION = (
    "The technician reviewed system logs, reproduced the reported fault, verified the proposed fix, recorded the "
    "result, and informed the assigned team about the remaining follow-up actions."
)


class DailyTaskApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False, autocommit=False)
        self.db = self.session_factory()
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)
        self.user = TicketingUser(
            display_name="Taylor User",
            email="taylor@example.test",
            password_hash="not-used-in-this-test",
            role="engineer",
            is_active=True,
        )
        self.other_user = TicketingUser(
            display_name="Other User",
            email="other@example.test",
            password_hash="not-used-in-this-test",
            role="engineer",
            is_active=True,
        )
        self.db.add_all([self.user, self.other_user])
        self.db.commit()
        self.db.refresh(self.user)
        self.db.refresh(self.other_user)

    def test_checklist_result_accepts_only_current_statuses(self):
        for result in ("Pending", "Completed", "Work in Progress", "Escalated"):
            with self.subTest(result=result):
                self.assertEqual(ChecklistProgressUpdate(result=result).result, result)
        for result in ("Pass", "Fail"):
            with self.subTest(result=result):
                with self.assertRaises(ValidationError):
                    ChecklistProgressUpdate(result=result)

    def test_user_creates_and_updates_only_their_own_daily_task(self):
        created = create_my_daily_task(
            DailyTaskCreate(
                task="  Resolve Windows activation  ",
                sr_id=" SR-009 ",
                client_details=" Client X ",
                remarks="  Started investigation  ",
                work_description=VALID_WORK_DESCRIPTION,
                priority="high",
                task_date=date.today().isoformat(),
            ),
            self.user.id,
            self.db,
        )
        self.assertEqual(created["task"], "Resolve Windows activation")
        self.assertEqual(created["sr_id"], "SR-009")
        self.assertEqual(created["client_details"], "Client X")
        self.assertEqual(created["status"], "in_progress")
        self.assertEqual(created["priority"], "high")
        self.assertFalse(created["is_escalated"])
        self.assertFalse(created["is_allotted"])
        self.assertIsNone(created["closed_at"])
        creation_history = get_my_task_status_logbook(created["id"], self.user.id, self.db)["entries"]
        self.assertTrue(any(
            entry["event_type"] == "task_created"
            and entry["field_name"] == "Remarks"
            and entry["new_value"] == "Started investigation"
            for entry in creation_history
        ))
        self.assertEqual(len(list_my_daily_tasks(self.user.id, self.db)["tasks"]), 1)

        updated = update_my_daily_task(
            created["id"],
            DailyTaskUpdate(status="closed", remarks="Resolved and verified"),
            self.user.id,
            self.db,
        )
        self.assertEqual(updated["status"], "closed")
        self.assertEqual(updated["remarks"], "Resolved and verified")
        self.assertIsNotNone(updated["closed_at"])
        update_history = get_my_task_status_logbook(created["id"], self.user.id, self.db)["entries"]
        self.assertTrue(any(
            entry["event_type"] == "task_updated"
            and entry["field_name"] == "Remarks"
            and entry["old_value"] == "Started investigation"
            and entry["new_value"] == "Resolved and verified"
            for entry in update_history
        ))
        with self.assertRaises(HTTPException) as error:
            update_my_daily_task(created["id"], DailyTaskUpdate(status="closed"), self.other_user.id, self.db)
        self.assertEqual(error.exception.status_code, 403)
        visible = list_my_daily_tasks(self.other_user.id, self.db)["tasks"]
        self.assertEqual(len(visible), 1)
        self.assertFalse(visible[0]["can_edit"])
        with self.assertRaises(HTTPException) as error:
            update_my_daily_task(created["id"], DailyTaskUpdate(status=None), self.user.id, self.db)
        self.assertEqual(error.exception.status_code, 422)

    def test_admin_can_create_list_and_delete_tasks_for_engineers(self):
        created = admin_create_daily_task(
            AdminDailyTaskCreate(
                user_id=self.user.id,
                task="Investigate server ticket",
                sr_id="SR-123",
                client_details="Server room",
                remarks="Please update after initial checks",
                work_description=VALID_WORK_DESCRIPTION,
            ),
            self.db,
        )
        listed = list_daily_tasks_for_admin(self.db)
        self.assertEqual(len(listed["tasks"]), 1)
        self.assertEqual(listed["tasks"][0]["user_email"], self.user.email)
        self.assertEqual(listed["tasks"][0]["status"], "not_started")
        self.assertTrue(listed["tasks"][0]["is_allotted"])
        self.assertIn(self.user.id, [user["id"] for user in listed["users"]])
        creation_history = get_admin_task_status_logbook(created["id"], self.db)["entries"]
        self.assertTrue(any(
            entry["event_type"] == "task_created"
            and entry["field_name"] == "Remarks"
            and entry["new_value"] == "Please update after initial checks"
            for entry in creation_history
        ))
        deleted_task_id = created["id"]
        self.assertEqual(admin_delete_daily_task(deleted_task_id, self.db)["message"], "Daily task deleted")
        self.assertEqual(self.db.query(DailyTask).count(), 0)
        deletion_history = get_admin_task_status_logbook(deleted_task_id, self.db)["entries"]
        self.assertTrue(any(entry["event_type"] == "task_deleted" for entry in deletion_history))

    def test_work_logbook_records_daily_notes_and_supported_files(self):
        first_work_date = date.today() - timedelta(days=4)
        task = create_my_daily_task(
            DailyTaskCreate(
                task="Complete validation report",
                remarks="Validation report work started",
                work_description=VALID_WORK_DESCRIPTION,
                task_date=first_work_date.isoformat(),
            ),
            self.user.id,
            self.db,
        )
        with TemporaryDirectory() as work_dir, patch(
            "routers.daily_tasks.TASK_WORK_LOG_DIR", Path(work_dir)
        ):
            zip_contents = BytesIO()
            with ZipFile(zip_contents, "w") as archive:
                archive.writestr("readme.txt", "Validation evidence")
            docx_contents = BytesIO()
            with ZipFile(docx_contents, "w") as archive:
                archive.writestr("[Content_Types].xml", "<Types/>")
                archive.writestr("word/document.xml", "<document/>")
            files_by_type = [
                UploadFile(filename="notes.txt", file=BytesIO(b"Reviewed test results")),
                UploadFile(filename="run.sh", file=BytesIO(b"#!/bin/sh\necho reviewed\n")),
                UploadFile(filename="report.pdf", file=BytesIO(b"%PDF-1.7 validation")),
                UploadFile(filename="evidence.png", file=BytesIO(b"\x89PNG\r\n\x1a\n")),
                UploadFile(filename="evidence.zip", file=BytesIO(zip_contents.getvalue())),
                UploadFile(filename="report.docx", file=BytesIO(docx_contents.getvalue())),
            ]
            for day in range(5):
                asyncio.run(
                    add_my_task_work_log(
                        task["id"],
                        first_work_date + timedelta(days=day),
                        f"Validation report progress for day {day + 1}",
                        files_by_type if day == 0 else [],
                        self.user.id,
                        self.db,
                    )
                )

            work_log = get_my_task_work_logbook(task["id"], self.user.id, self.db)["entries"]
            self.assertEqual(len(work_log), 5)
            self.assertEqual(
                {entry["work_date"] for entry in work_log},
                {(first_work_date + timedelta(days=day)).isoformat() for day in range(5)},
            )
            attachments = work_log[-1]["attachments"]
            self.assertEqual(
                {attachment["filename"] for attachment in attachments},
                {"notes.txt", "run.sh", "report.pdf", "evidence.png", "evidence.zip", "report.docx"},
            )
            self.assertEqual(
                {attachment["content_type"] for attachment in attachments},
                {
                    "text/plain",
                    "application/pdf",
                    "image/png",
                    "application/zip",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                },
            )
            self.assertEqual(
                sum(entry["event_type"] == "work_log_added"
                    for entry in get_my_task_status_logbook(task["id"], self.user.id, self.db)["entries"]),
                5,
            )
            with self.assertRaises(HTTPException) as error:
                asyncio.run(
                    add_my_task_work_log(
                        task["id"],
                        date.today(),
                        "",
                        [UploadFile(filename="payload.exe", file=BytesIO(b"not allowed"))],
                        self.user.id,
                        self.db,
                    )
                )
            self.assertEqual(error.exception.status_code, 400)
            stored_paths = [
                Path(work_dir) / attachment.stored_filename
                for attachment in self.db.query(DailyTaskWorkLogAttachment).all()
            ]
            self.assertTrue(all(path.is_file() for path in stored_paths))
            admin_delete_daily_task(task["id"], self.db)
            self.assertTrue(all(not path.exists() for path in stored_paths))

    def test_work_log_can_be_edited_for_three_days_from_creation_only_by_its_author(self):
        task = create_my_daily_task(
            DailyTaskCreate(
                task="Complete validation report",
                remarks="Validation report work started",
                work_description=VALID_WORK_DESCRIPTION,
                task_date=date.today().isoformat(),
            ),
            self.user.id,
            self.db,
        )
        with TemporaryDirectory() as work_dir, patch("routers.daily_tasks.TASK_WORK_LOG_DIR", Path(work_dir)):
            entry = asyncio.run(
                add_my_task_work_log(
                    task["id"],
                    date.today(),
                    "Initial progress note",
                    [UploadFile(filename="old.txt", file=BytesIO(b"old attachment"))],
                    self.user.id,
                    self.db,
                )
            )
            self.assertTrue(entry["can_edit"])
            work_log = self.db.get(DailyTaskWorkLog, entry["id"])
            old_attachment = self.db.query(DailyTaskWorkLogAttachment).filter_by(work_log_id=entry["id"]).one()
            old_attachment_path = Path(work_dir) / old_attachment.stored_filename
            work_log.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=2)
            self.db.commit()

            updated = asyncio.run(update_my_task_work_log(
                task["id"],
                entry["id"],
                date.today() - timedelta(days=1),
                "Updated progress note",
                [UploadFile(filename="new.txt", file=BytesIO(b"new attachment"))],
                [old_attachment.id],
                self.user.id,
                self.db,
            ))
            self.assertEqual(updated["note"], "Updated progress note")
            self.assertTrue(updated["can_edit"])
            self.assertEqual([attachment["filename"] for attachment in updated["attachments"]], ["new.txt"])
            self.assertFalse(old_attachment_path.exists())
            self.assertTrue((Path(work_dir) / self.db.query(DailyTaskWorkLogAttachment).one().stored_filename).is_file())
            self.assertTrue(any(
                event["event_type"] == "work_log_updated"
                for event in get_my_task_status_logbook(task["id"], self.user.id, self.db)["entries"]
            ))

            work_log.created_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=3, seconds=1)
            self.db.commit()
            self.assertFalse(get_my_task_work_logbook(task["id"], self.user.id, self.db)["entries"][0]["can_edit"])
            with self.assertRaises(HTTPException) as error:
                asyncio.run(update_my_task_work_log(
                    task["id"],
                    entry["id"],
                    date.today(),
                    "Too late to edit",
                    [],
                    [],
                    self.user.id,
                    self.db,
                ))
            self.assertEqual(error.exception.status_code, 403)

    def test_critical_incidents_and_activity_logbook_track_user_and_admin_changes(self):
        created = create_my_daily_task(
            DailyTaskCreate(
                task="Investigate a production outage",
                remarks=VALID_WORK_DESCRIPTION,
                is_critical_incident=True,
            ),
            self.user.id,
            self.db,
        )
        self.assertTrue(created["is_critical_incident"])
        assigned_incident = admin_create_daily_task(
            AdminDailyTaskCreate(
                assignee_ids=[self.user.id, self.other_user.id],
                task="Coordinate emergency recovery",
                remarks=VALID_WORK_DESCRIPTION,
                is_critical_incident=True,
                priority="urgent",
            ),
            self.db,
        )
        self.assertTrue(assigned_incident["is_critical_incident"])
        self.assertEqual(len(assigned_incident["assigned_users"]), 2)
        visible_to_admin = list_daily_tasks_for_admin(self.db)["tasks"]
        self.assertTrue(next(task for task in visible_to_admin if task["id"] == created["id"])["is_critical_incident"])

        update_my_daily_task(
            created["id"], DailyTaskUpdate(status="blocked"), self.user.id, self.db
        )
        update_my_daily_task(
            created["id"], DailyTaskUpdate(status="blocked"), self.user.id, self.db
        )
        user_logbook = get_my_task_status_logbook(created["id"], self.other_user.id, self.db)
        status_entries = [entry for entry in user_logbook["entries"] if entry["event_type"] == "status_changed"]
        self.assertEqual(len(status_entries), 1)
        self.assertEqual(status_entries[0]["actor_name"], self.user.display_name)
        self.assertEqual(status_entries[0]["from_status"], "in_progress")
        self.assertEqual(status_entries[0]["to_status"], "blocked")
        self.assertTrue(status_entries[0]["changed_at"])
        self.assertTrue(any(entry["event_type"] == "task_created" for entry in user_logbook["entries"]))

        admin_update_daily_task(
            created["id"],
            AdminDailyTaskUpdate(
                status="closed",
                priority="urgent",
                remarks="Admin confirmed the incident remains under active investigation and coordinated additional follow-up checks.",
            ),
            self.db,
        )
        admin_logbook = get_admin_task_status_logbook(created["id"], self.db)
        status_entries = [entry for entry in admin_logbook["entries"] if entry["event_type"] == "status_changed"]
        self.assertEqual(len(status_entries), 2)
        admin_status_entry = next(entry for entry in status_entries if entry["to_status"] == "closed")
        self.assertEqual(admin_status_entry["actor_name"], "Admin")
        self.assertEqual(admin_status_entry["from_status"], "blocked")
        self.assertEqual(admin_status_entry["to_status"], "closed")
        self.assertTrue(any(
            entry["field_name"] == "Priority" and entry["old_value"] == "medium" and entry["new_value"] == "urgent"
            for entry in admin_logbook["entries"]
        ))
        self.assertTrue(any(
            entry["field_name"] == "Remarks"
            and entry["old_value"] == VALID_WORK_DESCRIPTION
            and entry["new_value"] == "Admin confirmed the incident remains under active investigation and coordinated additional follow-up checks."
            for entry in admin_logbook["entries"]
        ))
        user_updated_logbook = get_my_task_status_logbook(created["id"], self.user.id, self.db)
        self.assertTrue(any(
            entry["actor_name"] == "Admin" and entry["field_name"] == "Priority"
            for entry in user_updated_logbook["entries"]
        ))

    def test_multi_assignee_task_is_visible_and_editable_by_each_assignee(self):
        created = admin_create_daily_task(
            AdminDailyTaskCreate(
                assignee_ids=[self.user.id, self.other_user.id],
                task="Validate shared platform",
                remarks="Coordinate the validation",
                work_description=VALID_WORK_DESCRIPTION,
            ),
            self.db,
        )

        other_user_tasks = list_my_daily_tasks(self.other_user.id, self.db)["tasks"]
        shared_task = next(task for task in other_user_tasks if task["id"] == created["id"])
        self.assertTrue(shared_task["can_edit"])
        self.assertEqual(
            {assignee["id"] for assignee in shared_task["assigned_users"]},
            {self.user.id, self.other_user.id},
        )

        updated = update_my_daily_task(
            created["id"],
            DailyTaskUpdate(status="blocked"),
            self.other_user.id,
            self.db,
        )
        self.assertEqual(updated["status"], "blocked")

    def test_user_can_escalate_to_multiple_assignees_without_losing_write_access(self):
        created = create_my_daily_task(
            DailyTaskCreate(task="Investigate a service issue", remarks="Started review", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )
        third_user = TicketingUser(
            display_name="Third User",
            email="third@example.test",
            password_hash="not-used-in-this-test",
            role="engineer",
            is_active=True,
        )
        self.db.add(third_user)
        self.db.commit()
        self.db.refresh(third_user)
        available = list_task_escalation_assignees(self.user.id, self.db)["users"]
        self.assertIn(self.other_user.id, {user["id"] for user in available})
        self.assertIn(third_user.id, {user["id"] for user in available})

        with self.assertRaises(HTTPException) as error:
            escalate_my_daily_task(
                created["id"], EscalateDailyTask(assignee_ids=[self.other_user.id, third_user.id]),
                self.other_user.id, self.db,
            )
        self.assertEqual(error.exception.status_code, 403)

        escalated = escalate_my_daily_task(
            created["id"], EscalateDailyTask(assignee_ids=[self.other_user.id, third_user.id]),
            self.user.id, self.db,
        )
        self.assertTrue(escalated["is_escalated"])
        self.assertEqual(
            {assignee["id"] for assignee in escalated["assigned_users"]},
            {self.user.id, self.other_user.id, third_user.id},
        )
        self.assertTrue(escalated["can_edit"])
        user_logbook = get_my_task_status_logbook(created["id"], self.user.id, self.db)["entries"]
        escalation_entry = next(entry for entry in user_logbook if entry["event_type"] == "task_escalated")
        self.assertEqual(escalation_entry["actor_name"], self.user.display_name)
        self.assertEqual(escalation_entry["field_name"], "Escalated to")
        self.assertEqual(escalation_entry["new_value"], "Other User, Third User")
        admin_logbook = get_admin_task_status_logbook(created["id"], self.db)["entries"]
        self.assertTrue(any(entry["event_type"] == "task_escalated" for entry in admin_logbook))
        self.assertEqual(self.db.query(DailyTaskAssignee).filter(
            DailyTaskAssignee.task_id == created["id"]
        ).count(), 3)

        updated = update_my_daily_task(
            created["id"], DailyTaskUpdate(priority="urgent"), self.other_user.id, self.db
        )
        self.assertEqual(updated["priority"], "urgent")

    def test_admin_assignee_expansion_is_logged_as_task_escalation(self):
        created = admin_create_daily_task(
            AdminDailyTaskCreate(
                user_id=self.user.id,
                task="Review an infrastructure issue",
                remarks="Initial investigation",
                work_description=VALID_WORK_DESCRIPTION,
            ),
            self.db,
        )

        admin_update_daily_task(
            created["id"],
            AdminDailyTaskUpdate(assignee_ids=[self.user.id, self.other_user.id]),
            self.db,
        )

        admin_logbook = get_admin_task_status_logbook(created["id"], self.db)["entries"]
        escalation_entry = next(entry for entry in admin_logbook if entry["event_type"] == "task_escalated")
        self.assertEqual(escalation_entry["actor_name"], "Admin")
        self.assertEqual(escalation_entry["field_name"], "Escalated to")
        self.assertIn(self.user.display_name, escalation_entry["old_value"])
        self.assertEqual(
            set(escalation_entry["new_value"].split(", ")),
            {self.user.display_name, self.other_user.display_name},
        )
        user_logbook = get_my_task_status_logbook(created["id"], self.user.id, self.db)["entries"]
        self.assertTrue(any(entry["event_type"] == "task_escalated" for entry in user_logbook))
        retained = next(
            task for task in list_my_daily_tasks(self.user.id, self.db)["tasks"]
            if task["id"] == created["id"]
        )
        self.assertTrue(retained["can_edit"])

        with self.assertRaises(HTTPException) as error:
            escalate_my_daily_task(
                created["id"], EscalateDailyTask(assignee_ids=[self.other_user.id]),
                self.user.id, self.db,
            )
        self.assertEqual(error.exception.status_code, 409)

        with self.assertRaises(HTTPException) as error:
            escalate_my_daily_task(
                created["id"], EscalateDailyTask(assignee_ids=[self.user.id]),
                self.user.id, self.db,
            )
        self.assertEqual(error.exception.status_code, 422)

    def test_validation_id_selector_returns_linked_check_details(self):
        check = ValidationCheck(
            validation_id="VAL-009",
            sheet_name="Server Checks",
            category="Storage",
            subcategory="NVMe",
            test_item="Verify drive discovery",
            description="Confirm the drive is detected.",
            platform_model="R1",
        )
        self.db.add(check)
        self.db.commit()
        self.db.refresh(check)

        created = create_my_daily_task(
            DailyTaskCreate(
                task="Validate storage",
                remarks="Starting validation",
                work_description=VALID_WORK_DESCRIPTION,
                sr_id="Old service request reference",
                validation_check_id=check.id,
            ),
            self.user.id,
            self.db,
        )
        self.assertEqual(created["sr_id"], "VAL-009")
        self.assertEqual(created["validation_check_id"], check.id)
        self.assertEqual(created["validation_check"]["test_item"], "Verify drive discovery")
        self.assertEqual(created["validation_check"]["platform_model"], "R1")
        available = list_validation_checks_for_tasks(self.db)["validation_checks"]
        self.assertEqual(available[0]["id"], check.id)

        stored_task = self.db.get(DailyTask, created["id"])
        stored_task.sr_id = "Legacy reference"
        self.db.commit()
        updated = update_my_daily_task(
            created["id"],
            DailyTaskUpdate(remarks="Validation is underway"),
            self.user.id,
            self.db,
        )
        self.assertEqual(updated["sr_id"], "VAL-009")
        self.assertEqual(self.db.get(DailyTask, created["id"]).sr_id, "VAL-009")

    def test_task_attachments_are_optional_and_shared_read_only(self):
        created = create_my_daily_task(
            DailyTaskCreate(task="Review customer report", remarks="Started review", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )
        self.assertEqual(created["attachments"], [])

        with TemporaryDirectory() as directory:
            with patch("routers.daily_tasks.TASK_ATTACHMENT_DIR", Path(directory)):
                attachment = asyncio.run(upload_my_task_attachment(
                    created["id"],
                    UploadFile(filename="report.pdf", file=BytesIO(b"%PDF-1.4 report")),
                    self.user.id,
                    self.db,
                ))
                other_user_tasks = list_my_daily_tasks(self.other_user.id, self.db)["tasks"]
                shared_task = next(task for task in other_user_tasks if task["id"] == created["id"])
                self.assertEqual(shared_task["attachments"][0]["filename"], "report.pdf")
                with self.assertRaises(HTTPException) as error:
                    delete_my_task_attachment(
                        created["id"], attachment["id"], self.other_user.id, self.db
                    )
                self.assertEqual(error.exception.status_code, 403)

                response = get_my_task_attachment(
                    created["id"], attachment["id"], self.other_user.id, self.db
                )
                self.assertEqual(Path(response.path).read_bytes(), b"%PDF-1.4 report")
                delete_my_task_attachment(created["id"], attachment["id"], self.user.id, self.db)
                self.assertEqual(self.db.query(DailyTaskAttachment).count(), 0)

    def test_task_attachment_supports_text_shell_and_zip_files(self):
        created = create_my_daily_task(
            DailyTaskCreate(task="Review evidence", remarks="Started review", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )
        zip_contents = BytesIO()
        with ZipFile(zip_contents, "w") as archive:
            archive.writestr("notes.txt", "Evidence")

        with TemporaryDirectory() as directory:
            with patch("routers.daily_tasks.TASK_ATTACHMENT_DIR", Path(directory)):
                for filename, contents in (
                    ("notes.txt", b"Validation notes"),
                    ("run.sh", b"#!/bin/sh\necho validation\n"),
                    ("evidence.zip", zip_contents.getvalue()),
                ):
                    asyncio.run(upload_my_task_attachment(
                        created["id"],
                        UploadFile(filename=filename, file=BytesIO(contents)),
                        self.user.id,
                        self.db,
                    ))
        filenames = {attachment.filename for attachment in self.db.query(DailyTaskAttachment).all()}
        self.assertEqual(filenames, {"notes.txt", "run.sh", "evidence.zip"})

    def test_daily_task_requires_task_and_remarks(self):
        with self.assertRaises(ValueError):
            DailyTaskCreate(task="   ", remarks="required")
        with self.assertRaises(ValueError):
            DailyTaskCreate(task="Valid task", remarks="  ")
        with self.assertRaises(ValidationError):
            DailyTaskCreate(task="Valid task", remarks="Required", status="WIP")

    def test_task_descriptions_require_at_least_fifty_letters(self):
        self.assertLess(len(VALID_WORK_DESCRIPTION.split()), 50)
        self.assertGreaterEqual(sum(character.isalpha() for character in VALID_WORK_DESCRIPTION), 50)
        with self.assertRaises(ValidationError):
            DailyTaskCreate(
                task="Validate the server",
                remarks="A short remark",
                work_description="Too short.",
            )
        with self.assertRaises(ValidationError):
            DailyTaskCreate(
                task="Investigate a production outage",
                remarks="Too short.",
                is_critical_incident=True,
            )

        created = create_my_daily_task(
            DailyTaskCreate(
                task="Validate the server",
                remarks="A short remark",
                work_description=VALID_WORK_DESCRIPTION,
            ),
            self.user.id,
            self.db,
        )
        with self.assertRaises(HTTPException) as error:
            update_my_daily_task(
                created["id"],
                DailyTaskUpdate(work_description="Too short."),
                self.user.id,
                self.db,
            )
        self.assertEqual(error.exception.status_code, 422)

    def test_daily_task_accepts_statuses_and_validates_priority(self):
        for status in ("not_started", "in_progress", "blocked", "closed"):
            with self.subTest(status=status):
                self.assertEqual(
                    DailyTaskCreate(task="Task", remarks="Required", work_description=VALID_WORK_DESCRIPTION, status=status).status,
                    status,
                )
        with self.assertRaises(ValidationError):
            DailyTaskCreate(task="Task", remarks="Required", work_description=VALID_WORK_DESCRIPTION, priority="critical")

    def test_shared_workbook_updates_user_progress_and_admin_status(self):
        source = Workbook()
        sheet = source.active
        sheet.title = "Master Checklist"
        sheet.append(["Category", "Subcategory", "Test Item", "Description", "SR-ID"])
        sheet.append(["Setup", "Network", "Verify connection", "Check network availability", "V-1001"])
        sheet.append(["Setup", "Power", "Verify power", "Check power status"])
        contents = BytesIO()
        source.save(contents)
        source.close()
        uploaded = asyncio.run(upload_shared_daily_task_checklist(
            UploadFile(filename="shared-checklist.xlsx", file=BytesIO(contents.getvalue())),
            self.db,
        ))
        self.assertEqual(uploaded["item_count"], 2)
        self.assertEqual(self.db.query(DailyTaskWorkbook).count(), 1)
        validation_check = self.db.query(ValidationCheck).filter_by(validation_id="V-1001").one()
        self.assertEqual(validation_check.test_item, "Verify connection")

        created = create_my_daily_task(
            DailyTaskCreate(task="Investigate SR-999", remarks="Starting checks", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )
        checklist = get_my_task_checklist(created["id"], self.user.id, self.db)
        self.assertEqual(checklist["workbook"]["filename"], "shared-checklist.xlsx")
        self.assertEqual(len(checklist["items"]), 2)
        first_id, second_id = [item["id"] for item in checklist["items"]]

        first_update = update_my_task_checklist_item(
            created["id"], first_id,
            ChecklistProgressUpdate(
                result="Completed",
                remarks="Connection is stable",
                process="Ran the network diagnostic",
            ),
            self.user.id, self.db,
        )
        self.assertEqual(first_update["task"]["status"], "in_progress")
        self.assertEqual(first_update["item"]["remarks"], "Connection is stable")
        self.assertEqual(first_update["item"]["process"], "Ran the network diagnostic")
        checklist_history = get_my_task_status_logbook(created["id"], self.user.id, self.db)["entries"]
        self.assertTrue(any(
            entry["event_type"] == "checklist_updated"
            and entry["field_name"].endswith("· Result")
            and entry["new_value"] == "Completed"
            for entry in checklist_history
        ))
        second_update = update_my_task_checklist_item(
            created["id"], second_id,
            ChecklistProgressUpdate(result="Completed", remarks=""),
            self.user.id, self.db,
        )
        self.assertEqual(second_update["task"]["status"], "in_progress")

        closed_task = update_my_daily_task(
            created["id"], DailyTaskUpdate(status="closed"), self.user.id, self.db
        )
        self.assertEqual(closed_task["status"], "closed")
        admin_task = list_daily_tasks_for_admin(self.db)["tasks"][0]
        self.assertEqual(admin_task["status"], "closed")
        self.assertEqual(admin_task["completed_checklist_items"], 2)
        self.assertEqual(admin_task["total_checklist_items"], 2)
        admin_checklist = get_task_checklist_for_admin(created["id"], self.db)
        self.assertEqual(admin_checklist["items"][0]["remarks"], "Connection is stable")
        self.assertEqual(admin_checklist["items"][0]["process"], "Ran the network diagnostic")

        shared_checklist = get_my_task_checklist(created["id"], self.other_user.id, self.db)
        self.assertFalse(shared_checklist["task"]["can_edit"])

    def test_checklist_exposes_all_imported_worksheets_and_downloads(self):
        source = Workbook()
        source.active.title = "Master Checklist"
        sheet_names = [
            "Master Checklist",
            "IPMI-BMC",
            "GPU-Addon",
            "Cables-SFP",
            "Storage-RAID",
            "IO-PCIe",
        ]
        for sheet_name in sheet_names:
            sheet = source[sheet_name] if sheet_name == "Master Checklist" else source.create_sheet(sheet_name)
            sheet.append(["Category", "Subcategory", "Test Item", "Description"])
            sheet.append([sheet_name, "Validation", f"Verify {sheet_name}", f"Check {sheet_name} coverage"])
        contents = BytesIO()
        source.save(contents)
        source.close()
        asyncio.run(upload_shared_daily_task_checklist(
            UploadFile(filename="shared-checklist.xlsx", file=BytesIO(contents.getvalue())),
            self.db,
        ))
        task = create_my_daily_task(
            DailyTaskCreate(task="Validate server", remarks="Begin validation", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )

        checklist = get_my_task_checklist(task["id"], self.user.id, self.db)
        expected_sheets = sheet_names + ["Downloads"]
        self.assertEqual(checklist["sheets"], expected_sheets)
        self.assertEqual(len(checklist["items"]), len(sheet_names))
        self.assertEqual(checklist["items"][0]["sheet_name"], "Master Checklist")
        self.assertEqual(
            {item["sheet_name"] for item in checklist["items"]},
            set(sheet_names),
        )
        self.assertEqual(checklist["items"][0]["test_item"], "Verify Master Checklist")
        with self.assertRaises(HTTPException) as error:
            add_shared_task_checklist_sheet(
                task["id"], ChecklistSheetCreate(sheet_name="Another tab"), self.db
            )
        self.assertEqual(error.exception.status_code, 409)
        task_history = get_admin_task_status_logbook(task["id"], self.db)["entries"]
        self.assertTrue(any(
            entry["event_type"] == "operation_failed"
            and entry["field_name"] == "Admin add checklist worksheet"
            and "HTTP 409" in entry["new_value"]
            for entry in task_history
        ))
        with self.assertRaises(HTTPException) as error:
            add_my_task_checklist_sheet(
                task["id"], ChecklistSheetCreate(sheet_name="Private tab"),
                self.other_user.id, self.db,
            )
        self.assertEqual(error.exception.status_code, 403)

        private_row = add_my_task_checklist_item(
            task["id"],
            ChecklistItemCreate(
                sheet_name="Master Checklist",
                test_item="Validate cable link-up and throughput",
            ),
            self.user.id,
            self.db,
        )["item"]
        update_my_task_checklist_item(
            task["id"],
            private_row["id"],
            ChecklistProgressUpdate(
                result="Completed",
                remarks="Link and throughput passed",
                process="Checked link and throughput",
            ),
            self.user.id,
            self.db,
        )
        admin_checklist = get_task_checklist_for_admin(task["id"], self.db)
        visible_private_row = next(item for item in admin_checklist["items"] if item["id"] == private_row["id"])
        self.assertTrue(visible_private_row["is_done"])
        self.assertEqual(visible_private_row["remarks"], "Link and throughput passed")
        self.assertEqual(admin_checklist["sheets"], expected_sheets)
        task_summary = list_my_daily_tasks(self.user.id, self.db)["tasks"][0]
        self.assertEqual(task_summary["total_checklist_items"], 2)
        self.assertEqual(task_summary["completed_checklist_items"], 1)

    def test_task_download_can_be_uploaded_listed_downloaded_and_deleted(self):
        source = Workbook()
        source.active.title = "Master Checklist"
        source.active.append(["Category", "Subcategory", "Test Item", "Description"])
        source.active.append(["System", "Basics", "Verify system", "Check basic system behavior"])
        contents = BytesIO()
        source.save(contents)
        source.close()
        asyncio.run(upload_shared_daily_task_checklist(
            UploadFile(filename="shared-checklist.xlsx", file=BytesIO(contents.getvalue())),
            self.db,
        ))
        task = create_my_daily_task(
            DailyTaskCreate(task="Share BIOS update", remarks="Prepare download", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )
        created = create_task_download(
            task["id"],
            TaskDownloadCreate(section="BIOS", title="Server BIOS", version="1.2"),
            self.db,
        )["download"]
        upload_result = asyncio.run(upload_task_download(
            task["id"],
            created["id"],
            UploadFile(filename="server-bios.bin", file=BytesIO(b"firmware")),
            self.db,
        ))
        self.assertEqual(upload_result["download"]["filename"], "server-bios.bin")
        self.assertEqual(upload_result["download"]["section"], "BIOS")

        checklist = get_my_task_checklist(task["id"], self.user.id, self.db)
        self.assertEqual(checklist["downloads"][0]["title"], "Server BIOS")
        response = get_my_task_download(task["id"], created["id"], self.user.id, self.db)
        self.assertEqual(Path(response.path).read_bytes(), b"firmware")

        stored_filename = self.db.query(DailyTaskDownload).filter(
            DailyTaskDownload.id == created["id"]
        ).one().stored_filename
        delete_task_download(task["id"], created["id"], self.db)
        self.assertFalse((Path(__file__).parents[1] / "private_uploads" / "daily-task-downloads" / stored_filename).exists())

    def test_checklist_documents_attach_to_shared_and_custom_master_rows(self):
        source = Workbook()
        source.active.title = "Master Checklist"
        source.active.append(["Category", "Subcategory", "Test Item", "Description"])
        source.active.append(["System", "Basics", "Verify system", "Check basic system behavior"])
        contents = BytesIO()
        source.save(contents)
        source.close()
        asyncio.run(upload_shared_daily_task_checklist(
            UploadFile(filename="shared-checklist.xlsx", file=BytesIO(contents.getvalue())),
            self.db,
        ))
        task = create_my_daily_task(
            DailyTaskCreate(task="Validate server", remarks="Begin validation", work_description=VALID_WORK_DESCRIPTION),
            self.user.id,
            self.db,
        )
        shared_item = get_my_task_checklist(task["id"], self.user.id, self.db)["items"][0]
        custom_item = add_my_task_checklist_item(
            task["id"],
            ChecklistItemCreate(sheet_name="Master Checklist", test_item="Verify BMC access"),
            self.user.id,
            self.db,
        )["item"]

        with TemporaryDirectory() as directory:
            with patch("routers.daily_tasks.CHECKLIST_DOCUMENT_DIR", Path(directory)):
                uploaded = asyncio.run(upload_my_checklist_document(
                    task["id"],
                    shared_item["id"],
                    UploadFile(filename="client-reference.pdf", file=BytesIO(b"%PDF-1.4 reference")),
                    self.user.id,
                    self.db,
                ))
                self.assertEqual(uploaded["filename"], "client-reference.pdf")
                self.assertEqual(uploaded["content_type"], "application/pdf")

                custom_upload = asyncio.run(upload_my_checklist_document(
                    task["id"],
                    custom_item["id"],
                    UploadFile(filename="bmc-photo.png", file=BytesIO(b"\x89PNG\r\n\x1a\nimage")),
                    self.user.id,
                    self.db,
                ))
                checklist = get_my_task_checklist(task["id"], self.user.id, self.db)
                shared_docs = next(item for item in checklist["items"] if item["id"] == shared_item["id"])["documents"]
                custom_docs = next(item for item in checklist["items"] if item["id"] == custom_item["id"])["documents"]
                self.assertEqual([document["id"] for document in shared_docs], [uploaded["id"]])
                self.assertEqual([document["id"] for document in custom_docs], [custom_upload["id"]])
                self.assertEqual(custom_docs[0]["content_type"], "image/png")

                user_file = get_my_checklist_document(
                    task["id"], shared_item["id"], uploaded["id"], self.user.id, self.db
                )
                self.assertEqual(user_file.media_type, "application/pdf")
                self.assertIn("inline", user_file.headers["content-disposition"])
                admin_file = get_checklist_document_for_admin(
                    task["id"], shared_item["id"], uploaded["id"], self.db
                )
                self.assertEqual(admin_file.media_type, "application/pdf")
                admin_checklist = get_task_checklist_for_admin(task["id"], self.db)
                self.assertEqual(
                    next(item for item in admin_checklist["items"] if item["id"] == shared_item["id"])["documents"][0]["filename"],
                    "client-reference.pdf",
                )
                with self.assertRaises(HTTPException) as error:
                    asyncio.run(upload_my_checklist_document(
                        task["id"],
                        shared_item["id"],
                        UploadFile(filename="not-a-pdf.pdf", file=BytesIO(b"not a PDF")),
                        self.user.id,
                        self.db,
                    ))
                self.assertEqual(error.exception.status_code, 400)
                with self.assertRaises(HTTPException) as error:
                    asyncio.run(upload_my_checklist_document(
                        task["id"],
                        shared_item["id"],
                        UploadFile(filename="other-user.pdf", file=BytesIO(b"%PDF-1.4 private")),
                        self.other_user.id,
                        self.db,
                    ))
                self.assertEqual(error.exception.status_code, 403)

                delete_my_checklist_document(
                    task["id"], shared_item["id"], uploaded["id"], self.user.id, self.db
                )
                self.assertEqual(
                    next(item for item in get_my_task_checklist(task["id"], self.user.id, self.db)["items"]
                         if item["id"] == shared_item["id"])["documents"],
                    [],
                )
                self.assertEqual(len(list(Path(directory).iterdir())), 1)
                self.assertEqual(admin_delete_daily_task(task["id"], self.db)["message"], "Daily task deleted")
                self.assertEqual(list(Path(directory).iterdir()), [])

    def test_shared_workbook_rejects_non_xlsx_and_invalid_checklists(self):
        with self.assertRaises(HTTPException) as error:
            asyncio.run(upload_shared_daily_task_checklist(
                UploadFile(filename="checklist.csv", file=BytesIO(b"not xlsx")),
                self.db,
            ))
        self.assertEqual(error.exception.status_code, 400)

        source = Workbook()
        source.active.append(["No checklist", "headers", "here"])
        contents = BytesIO()
        source.save(contents)
        source.close()
        with self.assertRaises(HTTPException) as error:
            asyncio.run(upload_shared_daily_task_checklist(
                UploadFile(filename="invalid.xlsx", file=BytesIO(contents.getvalue())),
                self.db,
            ))
        self.assertEqual(error.exception.status_code, 400)
        self.assertEqual(self.db.query(DailyTaskWorkbook).count(), 0)

    def test_shared_workbook_upload_enforces_file_size_limit(self):
        with self.assertRaises(HTTPException) as error:
            asyncio.run(upload_shared_daily_task_checklist(
                UploadFile(filename="oversized.xlsx", file=BytesIO(b"x" * (10 * 1024 * 1024 + 1))),
                self.db,
            ))
        self.assertEqual(error.exception.status_code, 413)

    def test_admin_export_includes_tasks_matching_status_and_search(self):
        task = admin_create_daily_task(
            AdminDailyTaskCreate(
                user_id=self.user.id,
                task="Resolve service request",
                sr_id="SR-456",
                remarks="=1+1",
                work_description=VALID_WORK_DESCRIPTION,
                status="closed",
                priority="urgent",
            ),
            self.db,
        )
        escalate_my_daily_task(
            task["id"], EscalateDailyTask(assignee_ids=[self.other_user.id]),
            self.user.id, self.db,
        )
        response = export_daily_tasks(status="closed", search="SR-456", db=self.db)
        workbook = load_workbook(BytesIO(response.body), read_only=True, data_only=True)
        sheet = workbook["Daily Tasks"]
        self.assertEqual(sheet.max_row, 2)
        self.assertEqual(sheet.max_column, 23)
        self.assertEqual(sheet["B2"].value, "Resolve service request")
        self.assertEqual(sheet["N1"].value, "Status")
        self.assertEqual(sheet["O1"].value, "Priority")
        self.assertEqual(sheet["P1"].value, "Escalated")
        self.assertEqual(sheet["Q1"].value, "Critical Incident")
        self.assertEqual(sheet["T1"].value, "Checklist Progress")
        self.assertEqual(sheet["U1"].value, "Attachments")
        self.assertEqual(sheet["N2"].value, "Completed")
        self.assertEqual(sheet["O2"].value, "Urgent")
        self.assertEqual(sheet["P2"].value, "Yes")
        self.assertEqual(sheet["Q2"].value, "No")
        self.assertEqual(sheet["M2"].value, "'=1+1")
        workbook.close()


if __name__ == "__main__":
    unittest.main()
