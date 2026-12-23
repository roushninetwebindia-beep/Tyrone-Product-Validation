import unittest
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from auth import ensure_admin_user
from database import Base
from models import AdminUser
from routers.auth import LoginBody, admin_login


class AdminAuthTests(unittest.TestCase):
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

    def test_bootstrap_credentials_create_an_active_admin_that_can_log_in(self):
        with patch("auth.ADMIN_USERNAME", "configured-admin"), patch(
            "auth.ADMIN_PASSWORD", "configured-password"
        ):
            ensure_admin_user(self.db)
            result = admin_login(
                LoginBody(username="configured-admin", password="configured-password"),
                self.db,
            )

        self.assertEqual(result["username"], "configured-admin")
        self.assertTrue(self.db.query(AdminUser).filter_by(username="configured-admin").one().is_active)

    def test_bootstrap_credentials_repair_existing_admin_password_and_active_state(self):
        with patch("auth.ADMIN_USERNAME", "configured-admin"), patch(
            "auth.ADMIN_PASSWORD", "configured-password"
        ):
            self.db.add(AdminUser(
                username="configured-admin",
                password_hash="invalid-old-hash",
                is_active=False,
            ))
            self.db.commit()

            ensure_admin_user(self.db)
            result = admin_login(
                LoginBody(username="configured-admin", password="configured-password"),
                self.db,
            )

        self.assertEqual(result["username"], "configured-admin")
        self.assertTrue(self.db.query(AdminUser).filter_by(username="configured-admin").one().is_active)

    def test_invalid_password_is_rejected(self):
        with patch("auth.ADMIN_USERNAME", "configured-admin"), patch(
            "auth.ADMIN_PASSWORD", "configured-password"
        ):
            ensure_admin_user(self.db)
            with self.assertRaises(HTTPException) as error:
                admin_login(LoginBody(username="configured-admin", password="wrong-password"), self.db)

        self.assertEqual(error.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
