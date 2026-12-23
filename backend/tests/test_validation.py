import asyncio
import unittest
from io import BytesIO

from fastapi import HTTPException
from openpyxl import Workbook, load_workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from auth import issue_ticketing_token, require_ticketing_auth, revoke_ticketing_tokens
from database import Base
from models import Product, TicketingUser, TicketingWorkspace, ValidationCheck, ValidationResult
from routers.validation import (
    AdminActivityCreate,
    ValidationUpdate,
    admin_export_validation_activities,
    _workbook_checks,
    admin_create_validation_activity,
    admin_delete_validation_activity,
    admin_list_validation_checks,
    admin_update_validation_activity,
    import_validation_workbook,
    list_workspace_checks,
    list_validation_workspaces,
    update_validation_result,
)
from starlette.datastructures import UploadFile


class ValidationWorkbookTests(unittest.TestCase):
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

    def make_workbook(self, rows):
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Master Checklist"
        sheet.append(["Master Validation Checklist"])
        sheet.append(["Category", "Subcategory", "Test Item", "Description", "Done", "Result", "Engineer", "Date", "Platform", "Remarks", "SR-ID"])
        for row in rows:
            sheet.append(row)
        contents = BytesIO()
        workbook.save(contents)
        workbook.close()
        return contents.getvalue()

    def test_parses_check_rows_and_preserves_result_fields(self):
        checks = _workbook_checks(self.make_workbook([
            ["Board", "Power", "Power on", "Verify startup", 1, "Pass", "Taylor", None, "MBD-X", "Stable", "VAL-001"],
            ["Board", "Memory", "DIMM detection", "Check all slots", 0, "Pending", None, None, None, None],
        ]))

        self.assertEqual(len(checks), 2)
        self.assertEqual(checks[0]["sheet_name"], "Master Checklist")
        self.assertEqual(checks[0]["result"], "Pass")
        self.assertTrue(checks[0]["is_done"])
        self.assertEqual(checks[0]["platform_model"], "MBD-X")
        self.assertEqual(checks[0]["validation_id"], "VAL-001")
        self.assertFalse(checks[1]["is_done"])
        self.assertEqual(checks[1]["result"], "Pending")

    def test_rejects_workbook_without_checklist_rows(self):
        with self.assertRaises(HTTPException) as error:
            _workbook_checks(self.make_workbook([]))
        self.assertEqual(error.exception.status_code, 400)

    def test_admin_can_list_edit_and_delete_individual_user_activities(self):
        user = TicketingUser(
            display_name="Taylor User",
            email="taylor@example.test",
            password_hash="not-used-in-this-test",
            is_active=True,
        )
        product = Product(
            title="Test Motherboard",
            model="MBD-X",
            category="Server Boards",
            description="",
        )
        check = ValidationCheck(
            sheet_name="Master Checklist",
            test_item="Power on",
            description="Verify startup",
            platform_model="MBD-X",
        )
        self.db.add_all([user, product, check])
        self.db.commit()
        self.db.refresh(user)
        self.db.refresh(product)
        self.db.refresh(check)

        workspace = TicketingWorkspace(user_id=user.id, product_id=product.id, description="Check startup")
        self.db.add(workspace)
        self.db.commit()
        self.db.refresh(workspace)

        activity = ValidationResult(
            workspace_id=workspace.id,
            check_id=check.id,
            updated_by=user.display_name,
            platform_model=product.model,
            remarks="Initial note",
        )
        self.db.add(activity)
        self.db.commit()
        self.db.refresh(activity)

        listed = admin_list_validation_checks(self.db)["checks"]
        self.assertEqual(len(listed), 1)
        self.assertEqual(listed[0]["workspace_results"][0]["workspace_id"], workspace.id)
        self.assertEqual(listed[0]["workspace_results"][0]["engineer"], "Taylor User")
        self.assertEqual(listed[0]["workspace_results"][0]["email"], "taylor@example.test")
        self.assertEqual(listed[0]["workspace_results"][0]["id"], activity.id)
        self.assertTrue(listed[0]["workspace_results"][0]["is_submitted"])

        updated = admin_update_validation_activity(
            listed[0]["workspace_results"][0]["id"],
            ValidationUpdate(result="Fail", is_done=True, remarks="Needs review"),
            self.db,
        )
        self.assertEqual(updated["result"], "Fail")
        self.assertTrue(updated["is_done"])
        self.assertEqual(updated["remarks"], "Needs review")
        self.assertEqual(updated["engineer"], "Taylor User")

        deleted = admin_delete_validation_activity(activity.id, self.db)
        self.assertEqual(deleted["message"], "User activity deleted")
        self.assertEqual(self.db.query(ValidationResult).count(), 0)

        created = admin_create_validation_activity(
            AdminActivityCreate(
                workspace_id=workspace.id,
                check_id=check.id,
                result="Pass",
                is_done=True,
                remarks="Admin marked complete",
            ),
            self.db,
        )
        self.assertEqual(created["workspace_id"], workspace.id)
        self.assertTrue(created["is_submitted"])
        self.assertEqual(created["result"], "Pass")

    def test_admin_can_export_filtered_validation_activities_as_xlsx(self):
        user = TicketingUser(
            display_name="Taylor User",
            email="taylor@example.test",
            password_hash="not-used-in-this-test",
            is_active=True,
        )
        product = Product(title="Test Motherboard", model="MBD-X", category="Server Boards", description="")
        check = ValidationCheck(
            sheet_name="Master Checklist",
            test_item="Power on",
            description="Verify startup",
            platform_model="MBD-X",
        )
        self.db.add_all([user, product, check])
        self.db.commit()
        self.db.refresh(user)
        self.db.refresh(product)
        self.db.refresh(check)
        workspace = TicketingWorkspace(user_id=user.id, product_id=product.id)
        self.db.add(workspace)
        self.db.commit()
        self.db.refresh(workspace)
        self.db.add(ValidationResult(
            workspace_id=workspace.id,
            check_id=check.id,
            updated_by=user.display_name,
            platform_model=product.model,
            is_done=True,
            result="Pass",
            remarks="=1+1",
        ))
        self.db.commit()

        response = admin_export_validation_activities(status="closed", search="taylor", db=self.db)
        exported = load_workbook(BytesIO(response.body), read_only=True, data_only=True)
        worksheet = exported["Validation Activities"]
        self.assertEqual(response.media_type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        self.assertEqual(worksheet.max_row, 2)
        self.assertEqual(worksheet["A2"].value, "Power on")
        self.assertEqual(worksheet["F2"].value, "Taylor User")
        self.assertEqual(worksheet["J2"].value, "Closed")
        self.assertEqual(worksheet["M2"].value, "'=1+1")
        exported.close()

    def test_import_and_results_are_private_to_assigned_workspace(self):
        contents = self.make_workbook([
            ["Board", "Power", "Power on", "Verify startup", 0, "Pending", None, None, "MBD-X", None],
        ])
        upload = UploadFile(filename="validation.xlsx", file=BytesIO(contents))
        result = asyncio.run(import_validation_workbook(upload, self.db))
        self.assertEqual(result["imported"], 1)

        user = TicketingUser(
            display_name="Taylor User",
            email="taylor@example.test",
            password_hash="not-used-in-this-test",
            is_active=True,
        )
        other_user = TicketingUser(
            display_name="Other Engineer",
            email="other@example.test",
            password_hash="not-used-in-this-test",
            is_active=True,
        )
        product = Product(
            title="Test Motherboard",
            model="MBD-X",
            category="Server Boards",
            description="",
        )
        self.db.add_all([user, other_user, product])
        self.db.commit()
        self.db.refresh(user)
        self.db.refresh(other_user)
        self.db.refresh(product)
        workspace = TicketingWorkspace(user_id=user.id, product_id=product.id)
        other_workspace = TicketingWorkspace(user_id=other_user.id, product_id=product.id)
        self.db.add_all([workspace, other_workspace])
        self.db.commit()
        self.db.refresh(workspace)
        self.db.refresh(other_workspace)
        token = issue_ticketing_token(user.id)
        self.addCleanup(revoke_ticketing_tokens, user.id)
        authenticated_user_id = require_ticketing_auth(f"Bearer {token}")

        updated = update_validation_result(
            workspace.id,
            1,
            ValidationUpdate(result="Pass", is_done=True, remarks="Stable"),
            authenticated_user_id,
            self.db,
        )

        self.assertEqual(updated["result"], "Pass")
        self.assertEqual(updated["engineer"], "Taylor User")
        self.assertEqual(self.db.query(ValidationCheck).count(), 1)
        self.assertEqual(self.db.query(ValidationCheck).first().result, "Pending")
        self.assertEqual(self.db.query(ValidationResult).count(), 1)
        admin_checks = admin_list_validation_checks(self.db)["checks"]
        self.assertEqual(admin_checks[0]["result"], "Pending")
        self.assertEqual(len(admin_checks[0]["workspace_results"]), 2)
        results_by_workspace = {
            item["workspace_id"]: item for item in admin_checks[0]["workspace_results"]
        }
        self.assertEqual(results_by_workspace[workspace.id]["engineer"], "Taylor User")
        self.assertEqual(results_by_workspace[workspace.id]["remarks"], "Stable")
        self.assertTrue(results_by_workspace[workspace.id]["is_submitted"])
        self.assertEqual(results_by_workspace[other_workspace.id]["result"], "Pending")
        self.assertFalse(results_by_workspace[other_workspace.id]["is_submitted"])
        self.assertEqual(
            list_workspace_checks(workspace.id, user.id, self.db)["checks"][0]["result"],
            "Pass",
        )
        self.assertEqual(
            list_workspace_checks(other_workspace.id, other_user.id, self.db)["checks"][0]["result"],
            "Pending",
        )
        self.assertEqual(
            [item["workspace_id"] for item in list_validation_workspaces(user.id, self.db)["workspaces"]],
            [workspace.id],
        )
        ticket_admin = TicketingUser(
            display_name="Ticket Admin",
            email="ticket-admin@example.test",
            password_hash="not-used-in-this-test",
            is_active=True,
            role="ticket_admin",
        )
        self.db.add(ticket_admin)
        self.db.commit()
        self.db.refresh(ticket_admin)
        self.assertEqual(
            {
                item["workspace_id"]
                for item in list_validation_workspaces(ticket_admin.id, self.db)["workspaces"]
            },
            {workspace.id, other_workspace.id},
        )
        with self.assertRaises(HTTPException) as denied:
            update_validation_result(
                other_workspace.id,
                1,
                ValidationUpdate(result="Fail"),
                user.id,
                self.db,
            )
        self.assertEqual(denied.exception.status_code, 404)

if __name__ == "__main__":
    unittest.main()