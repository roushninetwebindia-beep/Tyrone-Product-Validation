import unittest
import asyncio
from datetime import date
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException
from fastapi import UploadFile
from openpyxl import Workbook, load_workbook
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base
from models import DailyTask, DailyTaskDownload, DailyTaskWorkbook, TicketingUser
from routers.daily_tasks import (
    AdminDailyTaskCreate,
    ChecklistProgressUpdate,
    ChecklistItemCreate,
    ChecklistSheetCreate,
    DailyTaskCreate,
    DailyTaskUpdate,
    TaskDownloadCreate,
    admin_create_daily_task,
    admin_delete_daily_task,
    get_task_checklist_for_admin,
    get_my_task_checklist,
    get_my_checklist_document,
    get_checklist_document_for_admin,
    get_my_task_download,
    add_my_task_checklist_item,
    add_my_task_checklist_sheet,
    add_shared_task_checklist_sheet,
    update_my_task_checklist_item,
    upload_my_checklist_document,
    delete_my_checklist_document,
    upload_shared_daily_task_checklist,
    export_daily_tasks,
    create_my_daily_task,
    create_task_download,
    delete_task_download,
    list_daily_tasks_for_admin,
    list_my_daily_tasks,
    update_my_daily_task,
    upload_task_download,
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
                task_date=date.today().isoformat(),
            ),
            self.user.id,
            self.db,
        )
        self.assertEqual(created["task"], "Resolve Windows activation")
        self.assertEqual(created["sr_id"], "SR-009")
        self.assertEqual(created["client_details"], "Client X")
        self.assertEqual(created["status"], "in_progress")
        self.assertFalse(created["is_allotted"])
        self.assertEqual(len(list_my_daily_tasks(self.user.id, self.db)["tasks"]), 1)

        updated = update_my_daily_task(
            created["id"],
            DailyTaskUpdate(status="closed", remarks="Resolved and verified"),
            self.user.id,
            self.db,
        )
        self.assertEqual(updated["status"], "closed")
        self.assertEqual(updated["remarks"], "Resolved and verified")
        with self.assertRaises(HTTPException) as error:
            update_my_daily_task(created["id"], DailyTaskUpdate(status="closed"), self.other_user.id, self.db)
        self.assertEqual(error.exception.status_code, 404)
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
            ),
            self.db,
        )
        listed = list_daily_tasks_for_admin(self.db)
        self.assertEqual(len(listed["tasks"]), 1)
        self.assertEqual(listed["tasks"][0]["user_email"], self.user.email)
        self.assertEqual(listed["tasks"][0]["status"], "not_started")
        self.assertTrue(listed["tasks"][0]["is_allotted"])
        self.assertIn(self.user.id, [user["id"] for user in listed["users"]])
        self.assertEqual(admin_delete_daily_task(created["id"], self.db)["message"], "Daily task deleted")
        self.assertEqual(self.db.query(DailyTask).count(), 0)

    def test_daily_task_requires_task_and_remarks(self):
        with self.assertRaises(ValueError):
            DailyTaskCreate(task="   ", remarks="required")
        with self.assertRaises(ValueError):
            DailyTaskCreate(task="Valid task", remarks="  ")
        with self.assertRaises(ValidationError):
            DailyTaskCreate(task="Valid task", remarks="Required", status="WIP")

    def test_daily_task_accepts_all_work_allotted_statuses(self):
        for status in ("not_started", "in_progress", "closed"):
            with self.subTest(status=status):
                self.assertEqual(
                    DailyTaskCreate(task="Task", remarks="Required", status=status).status,
                    status,
                )

    def test_shared_workbook_updates_user_progress_and_admin_status(self):
        source = Workbook()
        sheet = source.active
        sheet.title = "Server Checks"
        sheet.append(["Category", "Subcategory", "Test Item", "Description"])
        sheet.append(["Setup", "Network", "Verify connection", "Check network availability"])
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

        created = create_my_daily_task(
            DailyTaskCreate(task="Investigate SR-999", remarks="Starting checks"),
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

        with self.assertRaises(HTTPException) as error:
            get_my_task_checklist(created["id"], self.other_user.id, self.db)
        self.assertEqual(error.exception.status_code, 404)

    def test_checklist_only_exposes_master_checklist_and_downloads(self):
        source = Workbook()
        source.active.title = "Master Checklist"
        source.active.append(["Category", "Subcategory", "Test Item", "Description"])
        source.active.append(["System", "Basics", "Verify system", "Check basic system behavior"])
        extra_sheet = source.create_sheet("IPMI-BMC")
        extra_sheet.append(["Category", "Subcategory", "Test Item", "Description"])
        extra_sheet.append(["BMC", "Power", "Verify remote power", "Check remote power control"])
        contents = BytesIO()
        source.save(contents)
        source.close()
        asyncio.run(upload_shared_daily_task_checklist(
            UploadFile(filename="shared-checklist.xlsx", file=BytesIO(contents.getvalue())),
            self.db,
        ))
        task = create_my_daily_task(
            DailyTaskCreate(task="Validate server", remarks="Begin validation"),
            self.user.id,
            self.db,
        )

        checklist = get_my_task_checklist(task["id"], self.user.id, self.db)
        self.assertEqual(checklist["sheets"], ["Master Checklist", "Downloads"])
        self.assertEqual(len(checklist["items"]), 1)
        self.assertEqual(checklist["items"][0]["sheet_name"], "Master Checklist")
        self.assertEqual(checklist["items"][0]["test_item"], "Verify system")
        with self.assertRaises(HTTPException) as error:
            add_shared_task_checklist_sheet(
                task["id"], ChecklistSheetCreate(sheet_name="Another tab"), self.db
            )
        self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            add_my_task_checklist_sheet(
                task["id"], ChecklistSheetCreate(sheet_name="Private tab"),
                self.other_user.id, self.db,
            )
        self.assertEqual(error.exception.status_code, 404)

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
        self.assertEqual(admin_checklist["sheets"], ["Master Checklist", "Downloads"])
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
            DailyTaskCreate(task="Share BIOS update", remarks="Prepare download"),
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
            DailyTaskCreate(task="Validate server", remarks="Begin validation"),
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
                self.assertEqual(error.exception.status_code, 404)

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
        admin_create_daily_task(
            AdminDailyTaskCreate(
                user_id=self.user.id,
                task="Resolve service request",
                sr_id="SR-456",
                remarks="=1+1",
                status="closed",
            ),
            self.db,
        )
        response = export_daily_tasks(status="closed", search="SR-456", db=self.db)
        workbook = load_workbook(BytesIO(response.body), read_only=True, data_only=True)
        sheet = workbook["Daily Tasks"]
        self.assertEqual(sheet.max_row, 2)
        self.assertEqual(sheet["A2"].value, "Resolve service request")
        self.assertEqual(sheet["G2"].value, "Completed")
        self.assertEqual(sheet["F2"].value, "'=1+1")
        workbook.close()


if __name__ == "__main__":
    unittest.main()
