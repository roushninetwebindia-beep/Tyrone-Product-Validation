from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
from typing import Optional

from fastapi import Header, HTTPException
from sqlalchemy.orm import Session

from app_config import load_local_env
from models import AdminUser

load_local_env()

ADMIN_USERNAME = os.getenv("ADMIN_BOOTSTRAP_USERNAME", "admin").strip() or "admin"
ADMIN_PASSWORD = os.getenv("ADMIN_BOOTSTRAP_PASSWORD", "Netweb@123")
_TOKEN_STORE: dict[str, str] = {}
_TICKETING_TOKEN_STORE: dict[str, int] = {}


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    actual_salt = salt or os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), actual_salt, 200_000)
    return f"{base64.b64encode(actual_salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, encoded_hash: str) -> bool:
    try:
        salt_b64, digest_b64 = encoded_hash.split("$", 1)
        salt = base64.b64decode(salt_b64.encode())
        expected = base64.b64decode(digest_b64.encode())
    except Exception:
        return False

    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
    return hmac.compare_digest(actual, expected)


def issue_token(username: str) -> str:
    token = secrets.token_urlsafe(32)
    _TOKEN_STORE[token] = username
    return token


def get_username_for_token(token: str) -> Optional[str]:
    return _TOKEN_STORE.get(token)


def require_admin_auth(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")

    token = authorization.split(" ", 1)[1].strip()
    username = get_username_for_token(token)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    return username


def issue_ticketing_token(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    _TICKETING_TOKEN_STORE[token] = user_id
    return token


def require_ticketing_auth(authorization: str | None = Header(default=None)) -> int:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")

    token = authorization.split(" ", 1)[1].strip()
    user_id = _TICKETING_TOKEN_STORE.get(token)
    if user_id is None:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    return user_id


def revoke_ticketing_tokens(user_id: int) -> None:
    revoked = [token for token, token_user_id in _TICKETING_TOKEN_STORE.items() if token_user_id == user_id]
    for token in revoked:
        del _TICKETING_TOKEN_STORE[token]


def ensure_admin_user(db: Session) -> None:
    user = db.query(AdminUser).filter(AdminUser.username == ADMIN_USERNAME).first()
    if not user:
        user = AdminUser(
            username=ADMIN_USERNAME,
            password_hash=hash_password(ADMIN_PASSWORD),
            is_active=True,
        )
        db.add(user)
        db.commit()
        return

    changed = False
    if not verify_password(ADMIN_PASSWORD, user.password_hash):
        user.password_hash = hash_password(ADMIN_PASSWORD)
        changed = True
    if not user.is_active:
        user.is_active = True
        changed = True
    if changed:
        db.commit()
