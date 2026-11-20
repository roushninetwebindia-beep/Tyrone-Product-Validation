from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from auth import (
    hash_password,
    issue_ticketing_token,
    require_admin_auth,
    require_ticketing_auth,
    revoke_ticketing_tokens,
    verify_password,
)
from database import get_db
from models import DailyTask, Product, TicketingPasswordReset, TicketingUser, TicketingWorkspace, ValidationCheck
from validation_matching import check_matches_product

admin_router = APIRouter(
    prefix="/admin/ticketing/users",
    tags=["Ticketing Users"],
    dependencies=[Depends(require_admin_auth)],
)
tickets_router = APIRouter(
    prefix="/admin/ticketing/tickets",
    tags=["Validation Tickets"],
    dependencies=[Depends(require_admin_auth)],
)
auth_router = APIRouter(prefix="/auth/users", tags=["Ticketing User Auth"])
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
RESET_TOKEN_TTL = timedelta(minutes=30)
logger = logging.getLogger(__name__)


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        raise ValueError("Enter a valid email address")
    return email


class TicketingUserCreate(BaseModel):
    display_name: str = Field(min_length=1, max_length=150)
    email: str
    password: str = Field(min_length=8, max_length=128)
    role: Literal["engineer", "ticket_admin"] = "engineer"

    @field_validator("display_name")
    @classmethod
    def trim_display_name(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Display name is required")
        return trimmed

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)


class TicketingLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=32, max_length=200)
    password: str = Field(min_length=8, max_length=128)


class UserStatusUpdate(BaseModel):
    is_active: bool


class TicketingUserUpdate(BaseModel):
    role: Literal["engineer", "ticket_admin"] | None = None


class TicketingProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=150)
    email: str | None = None
    current_password: str | None = Field(default=None, min_length=8, max_length=128)
    new_password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("display_name")
    @classmethod
    def trim_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Display name is required")
        return trimmed

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        return normalize_email(value) if value is not None else None


class TicketCreate(BaseModel):
    user_id: int
    product_id: int
    description: str = Field(min_length=1, max_length=5000)

    @field_validator("description")
    @classmethod
    def trim_description(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Ticket description is required")
        return trimmed


def serialize_user(user: TicketingUser) -> dict[str, object]:
    return {
        "id": user.id,
        "display_name": user.display_name,
        "email": user.email,
        "role": user.role,
        "product_ids": [workspace.product_id for workspace in user.workspaces],
        "is_active": user.is_active,
        "created_at": user.created_at.isoformat(),
    }


def _ticket_check_count(db: Session, product: Product) -> int:
    return sum(
        check_matches_product(check, product)
        for check in db.query(ValidationCheck).all()
    )


def _serialize_ticket(workspace: TicketingWorkspace, db: Session) -> dict[str, object]:
    return {
        "id": workspace.id,
        "user_id": workspace.user_id,
        "engineer": workspace.user.display_name,
        "product_id": workspace.product_id,
        "product_title": workspace.product.title,
        "model": workspace.product.model.strip(),
        "description": workspace.description or "",
        "checklist_count": _ticket_check_count(db, workspace.product),
        "created_at": workspace.created_at.isoformat(),
    }


def _smtp_settings() -> tuple[str, int, str, str, bool, bool, str, str]:
    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM", "").strip()
    if not host or not sender:
        raise HTTPException(status_code=503, detail="Password recovery email is not configured")
    try:
        port = int(os.getenv("SMTP_PORT", "587"))
    except ValueError as error:
        raise HTTPException(status_code=503, detail="Password recovery email is not configured") from error

    frontend_url = os.getenv("FRONTEND_BASE_URL", f"http://localhost:{os.getenv('FRONTEND_PORT', '6801')}")
    return (
        host,
        port,
        os.getenv("SMTP_USERNAME", ""),
        os.getenv("SMTP_PASSWORD", ""),
        os.getenv("SMTP_USE_SSL", "false").lower() == "true",
        os.getenv("SMTP_STARTTLS", "true").lower() == "true",
        sender,
        frontend_url.rstrip("/"),
    )


def _send_reset_email(email: str, token: str, settings: tuple[str, int, str, str, bool, bool, str, str]) -> None:
    host, port, username, password, use_ssl, use_starttls, sender, frontend_url = settings
    reset_url = f"{frontend_url}/reset-password?token={quote(token)}"
    message = EmailMessage()
    message["Subject"] = "Reset your Tyrone ticketing password"
    message["From"] = sender
    message["To"] = email
    message.set_content(
        "We received a request to reset your ticketing account password.\n\n"
        f"Use this one-time link within 30 minutes: {reset_url}\n\n"
        "If you did not request this change, you can ignore this email."
    )

    smtp_type = smtplib.SMTP_SSL if use_ssl else smtplib.SMTP
    with smtp_type(host, port, timeout=10) as server:
        if use_starttls and not use_ssl:
            server.starttls()
        if username:
            server.login(username, password)
        server.send_message(message)


@admin_router.get("")
def list_ticketing_users(db: Session = Depends(get_db)):
    users = db.query(TicketingUser).order_by(TicketingUser.created_at.desc()).all()
    return [serialize_user(user) for user in users]


@admin_router.post("", status_code=201)
def create_ticketing_user(body: TicketingUserCreate, db: Session = Depends(get_db)):
    if db.query(TicketingUser).filter(TicketingUser.email == body.email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user = TicketingUser(
        display_name=body.display_name,
        email=body.email,
        password_hash=hash_password(body.password),
        role=body.role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return serialize_user(user)


@admin_router.patch("/{user_id}")
def update_ticketing_user(
    user_id: int,
    body: TicketingUserUpdate,
    db: Session = Depends(get_db),
):
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    role = body.role or user.role
    if body.role is not None:
        user.role = body.role
    db.commit()
    db.refresh(user)
    return serialize_user(user)


@admin_router.patch("/{user_id}/status")
def update_ticketing_user_status(user_id: int, body: UserStatusUpdate, db: Session = Depends(get_db)):
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.is_active = body.is_active
    db.commit()
    if not body.is_active:
        revoke_ticketing_tokens(user.id)
    return serialize_user(user)


@admin_router.post("/{user_id}/reset-password")
def admin_reset_ticketing_user_password(user_id: int, db: Session = Depends(get_db)):
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    temporary_password = secrets.token_urlsafe(12)
    user.password_hash = hash_password(temporary_password)
    db.query(TicketingPasswordReset).filter(TicketingPasswordReset.user_id == user.id).delete()
    db.commit()
    revoke_ticketing_tokens(user.id)
    return {"temporary_password": temporary_password}


@admin_router.delete("/{user_id}")
def delete_ticketing_user(user_id: int, db: Session = Depends(get_db)):
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    from routers.daily_tasks import admin_delete_daily_task

    task_ids = [
        task_id for (task_id,) in db.query(DailyTask.id).filter(DailyTask.user_id == user_id).all()
    ]
    for task_id in task_ids:
        admin_delete_daily_task(task_id, db)

    db.query(TicketingPasswordReset).filter(TicketingPasswordReset.user_id == user_id).delete()
    db.delete(user)
    db.commit()
    revoke_ticketing_tokens(user_id)
    return {"message": "User removed"}


@tickets_router.get("/options")
def ticket_creation_options(db: Session = Depends(get_db)):
    engineers = (
        db.query(TicketingUser)
        .filter(TicketingUser.is_active.is_(True), TicketingUser.role == "engineer")
        .order_by(TicketingUser.display_name)
        .all()
    )
    products = db.query(Product).order_by(Product.title).all()
    checks = db.query(ValidationCheck).all()
    return {
        "engineers": [
            {"id": user.id, "display_name": user.display_name, "email": user.email}
            for user in engineers
        ],
        "products": [
            {
                "id": product.id,
                "title": product.title,
                "model": product.model.strip(),
                "category": product.category,
                "checklist_count": sum(check_matches_product(check, product) for check in checks),
            }
            for product in products
        ],
    }


@tickets_router.get("")
def list_tickets(db: Session = Depends(get_db)):
    tickets = (
        db.query(TicketingWorkspace)
        .order_by(TicketingWorkspace.created_at.desc(), TicketingWorkspace.id.desc())
        .all()
    )
    return [_serialize_ticket(ticket, db) for ticket in tickets]


@tickets_router.post("", status_code=201)
def create_ticket(body: TicketCreate, db: Session = Depends(get_db)):
    user = db.query(TicketingUser).filter(
        TicketingUser.id == body.user_id,
        TicketingUser.is_active.is_(True),
        TicketingUser.role == "engineer",
    ).first()
    if not user:
        raise HTTPException(status_code=400, detail="Select an active engineer")

    product = db.query(Product).filter(Product.id == body.product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Motherboard or model not found")

    checklist_count = _ticket_check_count(db, product)
    if not checklist_count:
        raise HTTPException(
            status_code=400,
            detail=f"No checklist items match {product.model.strip()}. Import or create checks for this exact model before creating its ticket.",
        )

    if db.query(TicketingWorkspace).filter(
        TicketingWorkspace.user_id == user.id,
        TicketingWorkspace.product_id == product.id,
    ).first():
        raise HTTPException(
            status_code=409,
            detail="This engineer already has a ticket for this motherboard",
        )

    ticket = TicketingWorkspace(
        user_id=user.id,
        product_id=product.id,
        description=body.description,
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return _serialize_ticket(ticket, db)


@tickets_router.delete("/{ticket_id}")
def delete_ticket(ticket_id: int, db: Session = Depends(get_db)):
    ticket = db.query(TicketingWorkspace).filter(TicketingWorkspace.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    db.delete(ticket)
    db.commit()
    return {"message": "Ticket deleted"}


@auth_router.post("/login")
def ticketing_user_login(body: TicketingLogin, db: Session = Depends(get_db)):
    user = db.query(TicketingUser).filter(TicketingUser.email == body.email).first()
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    return {
        "token": issue_ticketing_token(user.id),
        "user": {"id": user.id, "display_name": user.display_name, "email": user.email, "role": user.role},
    }


@auth_router.get("/me")
def ticketing_user_me(user_id: int = Depends(require_ticketing_auth), db: Session = Depends(get_db)):
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user or not user.is_active:
        revoke_ticketing_tokens(user_id)
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    return {"id": user.id, "display_name": user.display_name, "email": user.email, "role": user.role}


@auth_router.patch("/me")
def update_ticketing_user_profile(
    body: TicketingProfileUpdate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user or not user.is_active:
        revoke_ticketing_tokens(user_id)
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    if body.current_password and not body.new_password:
        raise HTTPException(status_code=400, detail="Enter a new password to change your password")
    if body.new_password and not body.current_password:
        raise HTTPException(status_code=400, detail="Enter your current password to change your password")
    if body.current_password and not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    if body.email and db.query(TicketingUser).filter(
        TicketingUser.email == body.email,
        TicketingUser.id != user.id,
    ).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    if body.display_name is not None:
        user.display_name = body.display_name
    if body.email is not None:
        user.email = body.email
    if body.new_password:
        user.password_hash = hash_password(body.new_password)

    db.commit()
    db.refresh(user)
    return {"id": user.id, "display_name": user.display_name, "email": user.email, "role": user.role}


@auth_router.post("/forgot-password", status_code=202)
def request_password_reset(body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    settings = _smtp_settings()
    user = db.query(TicketingUser).filter(TicketingUser.email == body.email).first()
    if not user or not user.is_active:
        return {"message": "If an active account matches that email, a reset link will be sent."}

    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    db.query(TicketingPasswordReset).filter(TicketingPasswordReset.user_id == user.id).delete()
    reset = TicketingPasswordReset(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.now(timezone.utc).replace(tzinfo=None) + RESET_TOKEN_TTL,
    )
    db.add(reset)
    db.commit()

    try:
        _send_reset_email(user.email, token, settings)
    except Exception:
        db.delete(reset)
        db.commit()
        logger.exception("Ticketing password reset email failed")

    return {"message": "If an active account matches that email, a reset link will be sent."}


@auth_router.post("/reset-password")
def reset_ticketing_password(body: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_hash = hashlib.sha256(body.token.encode("utf-8")).hexdigest()
    reset = db.query(TicketingPasswordReset).filter(TicketingPasswordReset.token_hash == token_hash).first()
    if not reset or reset.expires_at <= datetime.now(timezone.utc).replace(tzinfo=None):
        if reset:
            db.delete(reset)
            db.commit()
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired")

    user = db.query(TicketingUser).filter(TicketingUser.id == reset.user_id).first()
    if not user or not user.is_active:
        db.delete(reset)
        db.commit()
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired")

    user.password_hash = hash_password(body.password)
    db.delete(reset)
    db.commit()
    revoke_ticketing_tokens(user.id)
    return {"message": "Password reset successfully. You can now sign in."}