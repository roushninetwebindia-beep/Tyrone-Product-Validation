import unittest
import asyncio
from datetime import date
from io import BytesIO

from fastapi import HTTPException
from fastapi import UploadFile
from openpyxl import Workbook, load_workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base
from models import DailyTask, DailyTaskWorkbook, TicketingUser
from routers.daily_tasks import (
    AdminDailyTaskCreate,
    ChecklistProgressUpdate,
    DailyTaskCreate,
    DailyTaskUpdate,
    admin_create_daily_task,
    admin_delete_daily_task,
    get_task_checklist_for_admin,
    get_my_task_checklist,
    update_my_task_checklist_item,
    upload_shared_daily_task_checklist,
    export_daily_tasks,
    create_my_daily_task,
    list_daily_tasks_for_admin,
    list_my_daily_tasks,
    update_my_daily_task,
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
        self.assertIn(self.user.id, [user["id"] for user in listed["users"]])
        self.assertEqual(admin_delete_daily_task(created["id"], self.db)["message"], "Daily task deleted")
        self.assertEqual(self.db.query(DailyTask).count(), 0)

    def test_daily_task_requires_task_and_remarks(self):
        with self.assertRaises(ValueError):
            DailyTaskCreate(task="   ", remarks="required")
        with self.assertRaises(ValueError):
            DailyTaskCreate(task="Valid task", remarks="  ")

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
            ChecklistProgressUpdate(is_done=True, result="Pass", remarks="Connection is stable"),
            self.user.id, self.db,
        )
        self.assertEqual(first_update["task"]["status"], "in_progress")
        self.assertEqual(first_update["item"]["remarks"], "Connection is stable")
        second_update = update_my_task_checklist_item(
            created["id"], second_id,
            ChecklistProgressUpdate(is_done=True, result="Pass", remarks=""),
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

        with self.assertRaises(HTTPException) as error:
            get_my_task_checklist(created["id"], self.other_user.id, self.db)
        self.assertEqual(error.exception.status_code, 404)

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
        self.assertEqual(sheet["G2"].value, "Closed")
        self.assertEqual(sheet["F2"].value, "'=1+1")
        workbook.close()


if __name__ == "__main__":
    unittest.main()
