import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base
from models import CommandReferenceColumn, CommandReferenceRow, TicketingUser
from routers.command_reference import (
    CommandReferenceColumnCreate,
    CommandReferenceRowCreate,
    add_admin_command_reference_column,
    add_admin_command_reference_row,
    add_user_command_reference_column,
    add_user_command_reference_row,
    get_admin_command_reference,
    get_user_command_reference,
    update_admin_command_reference_row,
    update_user_command_reference_row,
)


class CommandReferenceTests(unittest.TestCase):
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
            display_name="Command User",
            email="command@example.test",
            password_hash="not-used-in-this-test",
            role="engineer",
            is_active=True,
        )
        self.db.add(self.user)
        self.db.commit()
        self.db.refresh(self.user)

    def test_admin_and_user_share_added_columns_and_rows(self):
        column = add_admin_command_reference_column(
            CommandReferenceColumnCreate(name="Owner"),
            self.db,
        )
        row = add_user_command_reference_row(
            CommandReferenceRowCreate(values={
                "commandId": "IPMI-103",
                "validationPurpose": "Check a custom behavior",
                "Owner": "Engineering",
            }),
            self.user.id,
            self.db,
        )

        reference = get_admin_command_reference(self.db)
        self.assertEqual(reference["columns"], [column])
        self.assertEqual(reference["rows"], [row])

        updated = update_admin_command_reference_row(
            row["id"],
            CommandReferenceRowCreate(values={"Owner": "Validation"}),
            self.db,
        )
        self.assertEqual(updated["values"]["Owner"], "Validation")
        self.assertEqual(
            get_user_command_reference(self.user.id, self.db)["rows"][0]["values"]["Owner"],
            "Validation",
        )

    def test_user_and_admin_can_add_columns_and_rows(self):
        column = add_user_command_reference_column(
            CommandReferenceColumnCreate(name="Notes"),
            self.user.id,
            self.db,
        )
        row = add_admin_command_reference_row(
            CommandReferenceRowCreate(values={"Notes": "Shared note"}),
            self.db,
        )
        self.assertEqual(column["name"], "Notes")
        self.assertEqual(row["values"]["Notes"], "Shared note")

    def test_rows_reject_unknown_columns(self):
        with self.assertRaises(HTTPException) as error:
            add_admin_command_reference_row(
                CommandReferenceRowCreate(values={"Unknown": "Value"}),
                self.db,
            )
        self.assertEqual(error.exception.status_code, 422)

    def test_duplicate_column_names_are_rejected_case_insensitively(self):
        add_admin_command_reference_column(
            CommandReferenceColumnCreate(name="Owner"),
            self.db,
        )
        with self.assertRaises(HTTPException) as error:
            add_user_command_reference_column(
                CommandReferenceColumnCreate(name="owner"),
                self.user.id,
                self.db,
            )
        self.assertEqual(error.exception.status_code, 409)

    def test_model_tables_are_available(self):
        self.assertEqual(self.db.query(CommandReferenceColumn).count(), 0)
        self.assertEqual(self.db.query(CommandReferenceRow).count(), 0)


if __name__ == "__main__":
    unittest.main()
