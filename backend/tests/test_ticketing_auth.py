import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import routers.ticketing as ticketing
from auth import require_ticketing_auth
from database import Base
from models import DailyTask, Product, TicketingUser, ValidationCheck
from routers.validation import list_workspace_checks


class TicketingAuthTests(unittest.TestCase):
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

    def create_engineer(self):
        return ticketing.create_ticketing_user(
            ticketing.TicketingUserCreate(
                display_name="Board Engineer",
                email="board@example.test",
                password="Test-password-123",
            ),
            self.db,
        )

    def test_ticketing_login_and_role_update(self):
        created = self.create_engineer()
        login = ticketing.ticketing_user_login(
            ticketing.TicketingLogin(email=created["email"], password="Test-password-123"),
            self.db,
        )
        self.assertEqual(require_ticketing_auth(f"Bearer {login['token']}"), created["id"])

        updated = ticketing.update_ticketing_user(
            created["id"],
            ticketing.TicketingUserUpdate(role="ticket_admin"),
            self.db,
        )
        self.assertEqual(updated["role"], "ticket_admin")

    def test_user_can_update_own_profile_and_password(self):
        created = self.create_engineer()
        user = self.db.query(TicketingUser).filter(TicketingUser.id == created["id"]).first()
        user.password_hash = ticketing.hash_password("InitialPassword123")
        self.db.commit()

        updated = ticketing.update_ticketing_user_profile(
            ticketing.TicketingProfileUpdate(
                display_name="  Updated Engineer ",
                email=" UPDATED@example.test ",
                current_password="InitialPassword123",
                new_password="NewPassword123",
            ),
            created["id"],
            self.db,
        )

        self.assertEqual(updated["display_name"], "Updated Engineer")
        self.assertEqual(updated["email"], "updated@example.test")
        saved_user = self.db.query(TicketingUser).filter(TicketingUser.id == created["id"]).first()
        self.assertTrue(ticketing.verify_password("NewPassword123", saved_user.password_hash))

    def test_profile_password_update_requires_correct_current_password(self):
        created = self.create_engineer()
        with self.assertRaises(HTTPException) as invalid_password:
            ticketing.update_ticketing_user_profile(
                ticketing.TicketingProfileUpdate(
                    current_password="WrongPassword",
                    new_password="NewPassword123",
                ),
                created["id"],
                self.db,
            )

        self.assertEqual(invalid_password.exception.status_code, 400)

    def test_admin_can_issue_temporary_password_and_revoke_existing_sessions(self):
        created = self.create_engineer()
        user = self.db.query(TicketingUser).filter(TicketingUser.id == created["id"]).first()
        user.password_hash = ticketing.hash_password("InitialPassword123")
        self.db.commit()
        existing_token = ticketing.issue_ticketing_token(user.id)

        result = ticketing.admin_reset_ticketing_user_password(user.id, self.db)

        self.assertGreaterEqual(len(result["temporary_password"]), 8)
        user = self.db.query(TicketingUser).filter(TicketingUser.id == created["id"]).first()
        self.assertTrue(ticketing.verify_password(result["temporary_password"], user.password_hash))
        with self.assertRaises(HTTPException):
            require_ticketing_auth(f"Bearer {existing_token}")
        login = ticketing.ticketing_user_login(
            ticketing.TicketingLogin(email=created["email"], password=result["temporary_password"]),
            self.db,
        )
        self.assertEqual(require_ticketing_auth(f"Bearer {login['token']}"), created["id"])

    def test_admin_can_remove_user_and_their_assigned_tasks(self):
        created = self.create_engineer()
        user = self.db.query(TicketingUser).filter(TicketingUser.id == created["id"]).first()
        self.db.add(DailyTask(
            user_id=user.id,
            task="Assigned validation",
            remarks="Complete validation",
            status="not_started",
            task_date="2026-11-20",
        ))
        self.db.commit()
        token = ticketing.issue_ticketing_token(user.id)

        result = ticketing.delete_ticketing_user(user.id, self.db)

        self.assertEqual(result["message"], "User removed")
        self.assertIsNone(self.db.get(TicketingUser, user.id))
        self.assertEqual(self.db.query(DailyTask).filter(DailyTask.user_id == user.id).count(), 0)
        with self.assertRaises(HTTPException):
            require_ticketing_auth(f"Bearer {token}")

    def test_admin_remove_user_returns_not_found_for_unknown_user(self):
        with self.assertRaises(HTTPException) as error:
            ticketing.delete_ticketing_user(9999, self.db)
        self.assertEqual(error.exception.status_code, 404)

    def test_ticket_contains_only_checks_matching_selected_motherboard(self):
        x13 = Product(
            title="X13 Board",
            model="TV-X13DEI-T · E-ATX, 12 x 13",
            sku="TV-X13DEI-T",
            category="Server Boards",
            description="",
        )
        h13 = Product(
            title="H13 Board",
            model="TV-H13SSI-NT · ATX",
            sku="TV-H13SSI-NT",
            category="Server Boards",
            description="",
        )
        self.db.add_all([
            x13,
            h13,
            ValidationCheck(
                sheet_name="X13",
                test_item="X13 power check",
                platform_model="TV-X13DEI-T · E-ATX, 12 x 13",
            ),
            ValidationCheck(
                sheet_name="H13",
                test_item="H13 power check",
                platform_model="TV-H13SSI-NT · ATX",
            ),
        ])
        self.db.commit()
        self.db.refresh(x13)
        self.db.refresh(h13)
        engineer = self.create_engineer()

        ticket = ticketing.create_ticket(
            ticketing.TicketCreate(
                user_id=engineer["id"],
                product_id=x13.id,
                description="Validate X13 only.",
            ),
            self.db,
        )
        self.assertEqual(ticket["checklist_count"], 1)
        checks = list_workspace_checks(ticket["id"], engineer["id"], self.db)["checks"]
        self.assertEqual([check["test_item"] for check in checks], ["X13 power check"])

        with self.assertRaises(HTTPException) as duplicate:
            ticketing.create_ticket(
                ticketing.TicketCreate(
                    user_id=engineer["id"],
                    product_id=x13.id,
                    description="Second ticket for same model.",
                ),
                self.db,
            )
        self.assertEqual(duplicate.exception.status_code, 409)

    def test_ticket_requires_model_matched_checklist(self):
        product = Product(
            title="No Checklist Board",
            model="TV-NOCHECK-1",
            sku="TV-NOCHECK-1",
            category="Server Boards",
            description="",
        )
        self.db.add(product)
        self.db.commit()
        self.db.refresh(product)
        engineer = self.create_engineer()

        with self.assertRaises(HTTPException) as missing_checklist:
            ticketing.create_ticket(
                ticketing.TicketCreate(
                    user_id=engineer["id"],
                    product_id=product.id,
                    description="Needs a real model-matched checklist.",
                ),
                self.db,
            )
        self.assertEqual(missing_checklist.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
