from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from functools import wraps
from inspect import iscoroutinefunction, signature
from io import BytesIO
from pathlib import Path
from typing import Literal
from uuid import uuid4
from zipfile import BadZipFile, ZipFile, is_zipfile

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from auth import require_admin_auth, require_ticketing_auth
from database import get_db
from models import (
    DailyTask,
    DailyTaskAssignee,
    DailyTaskAttachment,
    DailyTaskChecklistDocument,
    DailyTaskChecklistSheet,
    DailyTaskChecklistItem,
    DailyTaskCustomChecklistItem,
    DailyTaskCustomChecklistSheet,
    DailyTaskChecklistProgress,
    DailyTaskDownload,
    DailyTaskActivityLog,
    DailyTaskStatusLog,
    DailyTaskWorkLog,
    DailyTaskWorkLogAttachment,
    DailyTaskWorkbook,
    TicketingUser,
    ValidationCheck,
)
from routers.validation import _workbook_checks

user_router = APIRouter(
    prefix="/daily-tasks",
    tags=["Daily Tasks"],
    dependencies=[Depends(require_ticketing_auth)],
)
admin_router = APIRouter(
    prefix="/admin/daily-tasks",
    tags=["Daily Tasks Admin"],
    dependencies=[Depends(require_admin_auth)],
)

TaskStatus = Literal["not_started", "in_progress", "blocked", "closed"]
TaskPriority = Literal["low", "medium", "high", "urgent"]
ChecklistResult = Literal["Pending", "Completed", "Work in Progress", "Escalated"]
CHECKLIST_RESULTS = {"Pending", "Completed", "Work in Progress", "Escalated"}
MAX_WORKBOOK_BYTES = 10 * 1024 * 1024
MAX_CHECKLIST_DOCUMENT_BYTES = 10 * 1024 * 1024
CHECKLIST_DOCUMENT_DIR = Path(__file__).resolve().parent.parent / "private_uploads" / "daily-task-checklist-documents"
TASK_DOWNLOAD_DIR = Path(__file__).resolve().parent.parent / "private_uploads" / "daily-task-downloads"
TASK_ATTACHMENT_DIR = Path(__file__).resolve().parent.parent / "private_uploads" / "daily-task-attachments"
TASK_WORK_LOG_DIR = Path(__file__).resolve().parent.parent / "private_uploads" / "daily-task-work-logs"
MAX_TASK_DOWNLOAD_BYTES = 50 * 1024 * 1024
MAX_TASK_ATTACHMENT_BYTES = 10 * 1024 * 1024
logger = logging.getLogger(__name__)
CHECKLIST_DOCUMENT_DIR.mkdir(parents=True, exist_ok=True)
TASK_DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
TASK_ATTACHMENT_DIR.mkdir(parents=True, exist_ok=True)
TASK_WORK_LOG_DIR.mkdir(parents=True, exist_ok=True)
MINIMUM_DESCRIPTION_LETTERS = 50


def _validate_minimum_letters(value: object, field_name: str) -> None:
    letter_count = sum(character.isalpha() for character in value) if isinstance(value, str) else 0
    if letter_count < MINIMUM_DESCRIPTION_LETTERS:
        raise ValueError(f"{field_name} must contain at least {MINIMUM_DESCRIPTION_LETTERS} letters.")


def _validate_task_detail_update(task: DailyTask, values: dict[str, object]) -> None:
    updated_incident_flag = values.get("is_critical_incident")
    is_critical_incident = (
        task.is_critical_incident if updated_incident_flag is None else bool(updated_incident_flag)
    )
    if is_critical_incident:
        field_name = "remarks"
        label = "Incident details"
    else:
        field_name = "work_description"
        label = "Work description"
    incident_type_changed = (
        updated_incident_flag is not None
        and is_critical_incident != task.is_critical_incident
    )
    if field_name in values or incident_type_changed:
        try:
            _validate_minimum_letters(values.get(field_name, getattr(task, field_name)), label)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error


class DailyTaskCreate(BaseModel):
    task: str = Field(min_length=1, max_length=5000)
    sr_id: str | None = Field(default=None, max_length=150)
    validation_check_id: int | None = None
    client_details: str | None = Field(default=None, max_length=5000)
    mail_subject: str | None = Field(default=None, max_length=5000)
    work_description: str | None = Field(default=None, max_length=10000)
    remarks: str = Field(min_length=1, max_length=10000)
    status: TaskStatus = "in_progress"
    priority: TaskPriority = "medium"
    is_critical_incident: bool = False
    task_date: str = Field(default_factory=lambda: date.today().isoformat(), max_length=50)

    @field_validator("task", "remarks")
    @classmethod
    def require_nonblank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field is required")
        return value

    @field_validator("sr_id", "client_details", "mail_subject", "work_description")
    @classmethod
    def trim_optional_fields(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def require_minimum_description(self) -> DailyTaskCreate:
        if self.is_critical_incident:
            _validate_minimum_letters(self.remarks, "Incident details")
        else:
            _validate_minimum_letters(self.work_description, "Work description")
        return self


class AdminDailyTaskCreate(DailyTaskCreate):
    user_id: int | None = None
    assignee_ids: list[int] = Field(default_factory=list)
    status: TaskStatus = "not_started"


class DailyTaskUpdate(BaseModel):
    task: str | None = Field(default=None, min_length=1, max_length=5000)
    sr_id: str | None = Field(default=None, max_length=150)
    validation_check_id: int | None = None
    client_details: str | None = Field(default=None, max_length=5000)
    mail_subject: str | None = Field(default=None, max_length=5000)
    work_description: str | None = Field(default=None, max_length=10000)
    remarks: str | None = Field(default=None, min_length=1, max_length=10000)
    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    is_critical_incident: bool | None = None
    task_date: str | None = Field(default=None, max_length=50)


class AdminDailyTaskUpdate(DailyTaskUpdate):
    user_id: int | None = None
    assignee_ids: list[int] | None = None


class EscalateDailyTask(BaseModel):
    assignee_ids: list[int] = Field(min_length=1, max_length=100)

    @field_validator("assignee_ids")
    @classmethod
    def require_positive_assignee_ids(cls, value: list[int]) -> list[int]:
        if any(assignee_id <= 0 for assignee_id in value):
            raise ValueError("Select valid engineers to escalate the task to")
        return value


class ChecklistProgressUpdate(BaseModel):
    result: ChecklistResult
    remarks: str | None = Field(default=None, max_length=10000)
    process: str | None = Field(default=None, max_length=10000)


class ChecklistSheetCreate(BaseModel):
    sheet_name: str = Field(min_length=1, max_length=100)

    @field_validator("sheet_name")
    @classmethod
    def require_nonblank_sheet_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Column name is required")
        return value


class ChecklistItemCreate(BaseModel):
    sheet_name: str = Field(min_length=1, max_length=100)
    test_item: str = Field(min_length=1, max_length=250)
    category: str = Field(default="", max_length=150)
    subcategory: str = Field(default="", max_length=150)
    description: str = Field(default="", max_length=10000)

    @field_validator("sheet_name", "test_item")
    @classmethod
    def require_nonblank_checklist_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field is required")
        return value

    @field_validator("category", "subcategory", "description")
    @classmethod
    def trim_checklist_optional_text(cls, value: str) -> str:
        return value.strip()


class TaskDownloadCreate(BaseModel):
    section: str = Field(default="", max_length=100)
    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=10000)
    version: str | None = Field(default=None, max_length=50)


class TaskDownloadUpdate(BaseModel):
    section: str | None = Field(default=None, max_length=100)
    title: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    version: str | None = Field(default=None, max_length=50)


def _serialize_task(task: DailyTask, db: Session, viewer_id: int | None = None) -> dict[str, object]:
    user = db.get(TicketingUser, task.user_id)
    if not user:
        raise HTTPException(status_code=500, detail="Daily task owner account is missing")
    workbook_id = task.checklist_workbook_id
    if workbook_id is None:
        workbook = db.query(DailyTaskWorkbook).filter(DailyTaskWorkbook.is_active.is_(True)).first()
        workbook_id = workbook.id if workbook else None
    total_items = db.query(DailyTaskChecklistItem).filter(
        DailyTaskChecklistItem.workbook_id == workbook_id,
        DailyTaskChecklistItem.sheet_name.ilike("Master Checklist"),
    ).count() if workbook_id else 0
    custom_items = db.query(DailyTaskCustomChecklistItem).filter(
        DailyTaskCustomChecklistItem.task_id == task.id,
        DailyTaskCustomChecklistItem.sheet_name.ilike("Master Checklist"),
    ).all()
    total_items += len(custom_items)
    completed_items = db.query(DailyTaskChecklistProgress).join(
        DailyTaskChecklistItem,
        DailyTaskChecklistProgress.checklist_item_id == DailyTaskChecklistItem.id,
    ).filter(
        DailyTaskChecklistProgress.task_id == task.id,
        DailyTaskChecklistItem.workbook_id == workbook_id,
        DailyTaskChecklistItem.sheet_name.ilike("Master Checklist"),
        DailyTaskChecklistProgress.is_done.is_(True),
    ).count() if workbook_id else 0
    completed_items += sum(item.is_done for item in custom_items)
    assignees = db.query(TicketingUser).join(
        DailyTaskAssignee, DailyTaskAssignee.user_id == TicketingUser.id
    ).filter(DailyTaskAssignee.task_id == task.id).order_by(TicketingUser.display_name).all()
    if not assignees:
        assignees = [user]
    validation_check = db.get(ValidationCheck, task.validation_check_id) if task.validation_check_id else None
    attachments = db.query(DailyTaskAttachment).filter(
        DailyTaskAttachment.task_id == task.id
    ).order_by(DailyTaskAttachment.uploaded_at, DailyTaskAttachment.id).all()
    closed_log = db.query(DailyTaskStatusLog).filter(
        DailyTaskStatusLog.task_id == task.id,
        DailyTaskStatusLog.to_status == "closed",
    ).order_by(DailyTaskStatusLog.changed_at.desc(), DailyTaskStatusLog.id.desc()).first()
    task_reference = task.sr_id
    if validation_check:
        task_reference = validation_check.validation_id or (
            task.sr_id if task.sr_id != str(validation_check.id) else None
        )
    return {
        "id": task.id,
        "user_id": user.id,
        "user_name": ", ".join(assignee.display_name for assignee in assignees),
        "user_email": ", ".join(assignee.email for assignee in assignees),
        "assigned_users": [
            {"id": assignee.id, "display_name": assignee.display_name, "email": assignee.email}
            for assignee in assignees
        ],
        "can_edit": viewer_id is not None and any(assignee.id == viewer_id for assignee in assignees),
        "task": task.task,
        "sr_id": task_reference,
        "validation_check_id": task.validation_check_id,
        "validation_check": _serialize_validation_check(validation_check) if validation_check else None,
        "client_details": task.client_details,
        "mail_subject": task.mail_subject or task.client_details,
        "work_description": task.work_description,
        "remarks": task.remarks,
        "status": task.status,
        "priority": task.priority,
        "is_escalated": task.is_escalated,
        "is_critical_incident": task.is_critical_incident,
        "task_date": task.task_date,
        "closed_at": closed_log.changed_at.isoformat() if closed_log else None,
        "is_allotted": task.is_allotted,
        "checklist_workbook_id": workbook_id,
        "completed_checklist_items": completed_items,
        "total_checklist_items": total_items,
        "attachments": [_serialize_task_attachment(attachment) for attachment in attachments],
        "created_at": task.created_at.isoformat(),
        "updated_at": task.updated_at.isoformat(),
    }


def _serialize_validation_check(check: ValidationCheck) -> dict[str, object]:
    return {
        "id": check.id,
        "validation_id": check.validation_id,
        "sheet_name": check.sheet_name,
        "category": check.category,
        "subcategory": check.subcategory,
        "test_item": check.test_item,
        "description": check.description,
        "platform_model": check.platform_model,
    }


def _serialize_task_attachment(attachment: DailyTaskAttachment) -> dict[str, object]:
    return {
        "id": attachment.id,
        "filename": attachment.filename,
        "content_type": attachment.content_type,
        "file_size": attachment.file_size,
        "uploaded_at": attachment.uploaded_at.isoformat(),
    }


def _serialize_task_status_log(log: DailyTaskStatusLog) -> dict[str, object]:
    return {
        "id": f"status-{log.id}",
        "actor_name": log.actor_name,
        "event_type": "status_changed",
        "field_name": "Status",
        "old_value": log.from_status,
        "new_value": log.to_status,
        "from_status": log.from_status,
        "to_status": log.to_status,
        "changed_at": log.changed_at.isoformat(),
    }


def _serialize_task_activity_log(log: DailyTaskActivityLog) -> dict[str, object]:
    return {
        "id": f"activity-{log.id}",
        "actor_name": log.actor_name,
        "event_type": log.event_type,
        "field_name": log.field_name,
        "old_value": log.old_value,
        "new_value": log.new_value,
        "changed_at": log.changed_at.isoformat(),
    }


def _serialize_task_work_log(
    log: DailyTaskWorkLog,
    db: Session,
    viewer_id: int | None = None,
) -> dict[str, object]:
    attachments = db.query(DailyTaskWorkLogAttachment).filter(
        DailyTaskWorkLogAttachment.work_log_id == log.id
    ).order_by(DailyTaskWorkLogAttachment.id).all()
    return {
        "id": log.id,
        "actor_name": log.actor_name,
        "work_date": log.work_date.isoformat(),
        "note": log.note,
        "created_at": log.created_at.isoformat(),
        "can_edit": (
            viewer_id == log.user_id
            and datetime.now(timezone.utc).replace(tzinfo=None) <= log.created_at + timedelta(days=3)
        ),
        "attachments": [
            {
                "id": attachment.id,
                "filename": attachment.filename,
                "content_type": attachment.content_type,
                "file_size": attachment.file_size,
                "uploaded_at": attachment.uploaded_at.isoformat(),
            }
            for attachment in attachments
        ],
    }


def _task_work_logbook(
    task_id: int,
    db: Session,
    viewer_id: int | None = None,
) -> dict[str, object]:
    logs = db.query(DailyTaskWorkLog).filter(
        DailyTaskWorkLog.task_id == task_id
    ).order_by(DailyTaskWorkLog.work_date.desc(), DailyTaskWorkLog.created_at.desc()).all()
    return {"entries": [_serialize_task_work_log(log, db, viewer_id) for log in logs]}


def _record_task_activity(
    task: DailyTask | int,
    actor_name: str,
    event_type: str,
    field_name: str | None,
    old_value: object,
    new_value: object,
    db: Session,
) -> None:
    if old_value == new_value:
        return
    db.add(DailyTaskActivityLog(
        task_id=task.id if isinstance(task, DailyTask) else task,
        actor_name=actor_name,
        event_type=event_type,
        field_name=field_name,
        old_value=None if old_value is None else str(old_value),
        new_value=None if new_value is None else str(new_value),
    ))


def _record_task_operation_failure(
    handler,
    operation: str,
    args: tuple[object, ...],
    kwargs: dict[str, object],
    error: HTTPException | SQLAlchemyError,
) -> None:
    if isinstance(error, HTTPException):
        if error.status_code not in {400, 404, 409, 413, 422} and error.status_code < 500:
            return
        detail = f"HTTP {error.status_code}: {error.detail}"
        is_server_error = error.status_code >= 500
    else:
        detail = "Database operation failed."
        is_server_error = True
    arguments = signature(handler).bind_partial(*args, **kwargs).arguments
    task_id = arguments.get("task_id")
    db = arguments.get("db")
    if not isinstance(db, Session):
        return
    try:
        db.rollback()
        user_id = arguments.get("user_id")
        user = db.get(TicketingUser, user_id) if isinstance(user_id, int) else None
        actor_name = user.display_name if user else "Admin"
        if isinstance(task_id, int):
            task = db.get(DailyTask, task_id)
            if task:
                _record_task_activity(task, actor_name, "operation_failed", operation, None, detail, db)
            elif is_server_error:
                _record_task_activity(task_id, actor_name, "operation_failed", operation, None, detail, db)
        elif operation == "Upload validation report":
            for task in db.query(DailyTask).all():
                _record_task_activity(task, actor_name, "operation_failed", operation, None, detail, db)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Could not save failed task-operation activity")


def _audit_task_failures(operation: str):
    def decorate(handler):
        if iscoroutinefunction(handler):
            @wraps(handler)
            async def async_wrapper(*args, **kwargs):
                try:
                    return await handler(*args, **kwargs)
                except HTTPException as error:
                    _record_task_operation_failure(handler, operation, args, kwargs, error)
                    raise
                except SQLAlchemyError as error:
                    _record_task_operation_failure(handler, operation, args, kwargs, error)
                    raise

            return async_wrapper

        @wraps(handler)
        def sync_wrapper(*args, **kwargs):
            try:
                return handler(*args, **kwargs)
            except HTTPException as error:
                _record_task_operation_failure(handler, operation, args, kwargs, error)
                raise
            except SQLAlchemyError as error:
                _record_task_operation_failure(handler, operation, args, kwargs, error)
                raise

        return sync_wrapper

    return decorate


def _record_task_field_updates(
    task: DailyTask,
    old_values: dict[str, object],
    actor_name: str,
    db: Session,
) -> None:
    field_labels = {
        "task": "Task name",
        "sr_id": "SR-ID / Validation ID",
        "validation_check_id": "Validation check",
        "client_details": "Client details",
        "mail_subject": "Mail subject",
        "work_description": "Work description",
        "remarks": "Remarks",
        "priority": "Priority",
        "is_critical_incident": "Critical incident",
        "task_date": "Assigned date",
    }
    for field, label in field_labels.items():
        old_value = old_values.get(field)
        new_value = getattr(task, field)
        if isinstance(old_value, bool):
            old_value = "Yes" if old_value else "No"
        if isinstance(new_value, bool):
            new_value = "Yes" if new_value else "No"
        _record_task_activity(
            task, actor_name, "task_updated", label, old_value, new_value, db
        )


def _record_task_status_change(
    task: DailyTask,
    old_status: str,
    user_id: int | None,
    db: Session,
) -> None:
    if task.status == old_status:
        return
    user = db.get(TicketingUser, user_id) if user_id is not None else None
    actor_name = user.display_name if user else "Admin"
    db.add(DailyTaskStatusLog(
        task_id=task.id,
        user_id=user_id,
        actor_name=actor_name,
        from_status=old_status,
        to_status=task.status,
    ))
    if task.status == "blocked":
        _record_task_activity(
            task,
            actor_name,
            "blocker_reported",
            "Blocker details",
            None,
            task.remarks or "No blocker details provided",
            db,
        )
    elif old_status == "blocked":
        _record_task_activity(
            task,
            actor_name,
            "blocker_resolved",
            "Blocker",
            "Blocked",
            task.status.replace("_", " ").title(),
            db,
        )


def _task_status_logbook(task_id: int, db: Session) -> dict[str, object]:
    status_logs = db.query(DailyTaskStatusLog).filter(
        DailyTaskStatusLog.task_id == task_id
    ).all()
    activity_logs = db.query(DailyTaskActivityLog).filter(
        DailyTaskActivityLog.task_id == task_id
    ).all()
    entries = [
        _serialize_task_status_log(entry) for entry in status_logs
    ] + [
        _serialize_task_activity_log(entry) for entry in activity_logs
    ]
    entries.sort(key=lambda entry: (entry["changed_at"], entry["id"]), reverse=True)
    return {"entries": entries}


def _task_user(db: Session, user_id: int, engineer_only: bool = True) -> TicketingUser:
    user = db.query(TicketingUser).filter(
        TicketingUser.id == user_id,
        TicketingUser.is_active.is_(True),
    ).first()
    if not user:
        raise HTTPException(status_code=401, detail="Active ticketing account required")
    if engineer_only and user.role != "engineer":
        raise HTTPException(status_code=403, detail="Daily tasks are only available to engineer accounts")
    return user


def _task_for_user(db: Session, task_id: int, user_id: int, editable: bool = False) -> DailyTask:
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    if editable:
        assigned = db.query(DailyTaskAssignee.id).filter(
            DailyTaskAssignee.task_id == task.id,
            DailyTaskAssignee.user_id == user_id,
        ).first()
        if not assigned and task.user_id != user_id:
            raise HTTPException(status_code=403, detail="Only assigned users can update this task")
    return task


def _set_task_assignees(task: DailyTask, assignee_ids: list[int], db: Session) -> list[TicketingUser]:
    unique_ids = list(dict.fromkeys(assignee_ids))
    if not unique_ids:
        raise HTTPException(status_code=422, detail="Assign the task to at least one engineer")
    users = db.query(TicketingUser).filter(
        TicketingUser.id.in_(unique_ids),
        TicketingUser.is_active.is_(True),
        TicketingUser.role == "engineer",
    ).all()
    if len(users) != len(unique_ids):
        raise HTTPException(status_code=422, detail="Choose active engineer accounts for all assignees")
    db.query(DailyTaskAssignee).filter(DailyTaskAssignee.task_id == task.id).delete()
    db.add_all(DailyTaskAssignee(task_id=task.id, user_id=user_id) for user_id in unique_ids)
    task.user_id = unique_ids[0]
    return users


def _validate_task_validation_id(validation_check_id: int | None, db: Session) -> None:
    if validation_check_id is not None and not db.get(ValidationCheck, validation_check_id):
        raise HTTPException(status_code=422, detail="Validation ID does not exist")


def _normalize_task_reference(
    values: dict[str, object],
    db: Session,
    task: DailyTask | None = None,
) -> None:
    validation_check_id = values.get("validation_check_id")
    if validation_check_id is not None:
        validation_check = db.get(ValidationCheck, validation_check_id)
        if not validation_check:
            raise HTTPException(status_code=422, detail="Validation ID does not exist")
        values["sr_id"] = validation_check.validation_id or values.get("sr_id")
    elif task and "validation_check_id" not in values and task.validation_check_id is not None:
        validation_check = db.get(ValidationCheck, task.validation_check_id)
        if validation_check:
            values["sr_id"] = validation_check.validation_id or (
                task.sr_id if task.sr_id != str(validation_check.id) else None
            )


def _apply_updates(task: DailyTask, values: dict[str, object]) -> None:
    for field, value in values.items():
        if value is None and field in {"task", "remarks", "status", "priority", "is_critical_incident", "task_date"}:
            raise HTTPException(status_code=422, detail=f"{field.replace('_', ' ').title()} is required")
        if isinstance(value, str):
            value = value.strip()
            if field in {"task", "remarks", "task_date"} and not value:
                raise HTTPException(status_code=422, detail=f"{field.replace('_', ' ').title()} is required")
            if field in {"sr_id", "client_details"} and not value:
                value = None
        setattr(task, field, value)


def _active_workbook(db: Session) -> DailyTaskWorkbook | None:
    return db.query(DailyTaskWorkbook).filter(DailyTaskWorkbook.is_active.is_(True)).order_by(
        DailyTaskWorkbook.id.desc()
    ).first()


def _workbook_for_task(task: DailyTask, db: Session) -> DailyTaskWorkbook:
    workbook = db.get(DailyTaskWorkbook, task.checklist_workbook_id) if task.checklist_workbook_id else _active_workbook(db)
    if not workbook:
        raise HTTPException(status_code=409, detail="The admin has not uploaded the shared Excel checklist yet")
    if task.checklist_workbook_id is None:
        task.checklist_workbook_id = workbook.id
        db.commit()
        db.refresh(task)
    return workbook


def _serialize_checklist_item(
    item: DailyTaskChecklistItem,
    progress: DailyTaskChecklistProgress | None,
    documents: list[DailyTaskChecklistDocument] | None = None,
) -> dict[str, object]:
    return {
        "id": item.id,
        "sheet_name": item.sheet_name,
        "category": item.category,
        "subcategory": item.subcategory,
        "test_item": item.test_item,
        "description": item.description,
        "sort_order": item.sort_order,
        "is_done": progress.is_done if progress else False,
        "result": progress.result if progress and progress.result in CHECKLIST_RESULTS else "Pending",
        "remarks": progress.remarks if progress else "",
        "process": progress.process or "" if progress else "",
        "updated_at": progress.updated_at.isoformat() if progress else None,
        "documents": [_serialize_checklist_document(document) for document in documents or []],
    }


def _serialize_custom_checklist_item(
    item: DailyTaskCustomChecklistItem,
    documents: list[DailyTaskChecklistDocument] | None = None,
) -> dict[str, object]:
    return {
        "id": -item.id,
        "sheet_name": item.sheet_name,
        "category": item.category,
        "subcategory": item.subcategory,
        "test_item": item.test_item,
        "description": item.description,
        "sort_order": item.sort_order,
        "is_done": item.is_done,
        "result": item.result if item.result in CHECKLIST_RESULTS else "Pending",
        "remarks": item.remarks or "",
        "process": item.process or "",
        "updated_at": item.updated_at.isoformat(),
        "is_custom": True,
        "documents": [_serialize_checklist_document(document) for document in documents or []],
    }


def _serialize_checklist_document(document: DailyTaskChecklistDocument) -> dict[str, object]:
    return {
        "id": document.id,
        "filename": document.filename,
        "content_type": document.content_type,
        "file_size": document.file_size,
        "uploaded_at": document.uploaded_at.isoformat(),
    }


def _serialize_task_download(download: DailyTaskDownload) -> dict[str, object]:
    return {
        "id": download.id,
        "section": download.section,
        "title": download.title,
        "description": download.description,
        "version": download.version or "",
        "release_date": download.release_date or "",
        "size": download.size or "",
        "filename": download.filename or "",
        "file_size": download.file_size,
        "uploaded_at": download.created_at.isoformat(),
    }


def _task_checklist(
    task: DailyTask,
    workbook: DailyTaskWorkbook,
    db: Session,
    viewer_id: int | None = None,
) -> dict[str, object]:
    items = db.query(DailyTaskChecklistItem).filter(
        DailyTaskChecklistItem.workbook_id == workbook.id
    ).order_by(DailyTaskChecklistItem.id).all()
    item_ids = [item.id for item in items]
    progress = {
        row.checklist_item_id: row
        for row in db.query(DailyTaskChecklistProgress).filter(
            DailyTaskChecklistProgress.task_id == task.id,
            DailyTaskChecklistProgress.checklist_item_id.in_(item_ids),
        ).all()
    } if item_ids else {}
    custom_items = db.query(DailyTaskCustomChecklistItem).filter(
        DailyTaskCustomChecklistItem.task_id == task.id
    ).order_by(DailyTaskCustomChecklistItem.id).all()
    sheet_names = [
        sheet.sheet_name
        for sheet in db.query(DailyTaskChecklistSheet).filter(
            DailyTaskChecklistSheet.workbook_id == workbook.id
        ).order_by(DailyTaskChecklistSheet.id).all()
    ]
    for item in items + custom_items:
        if item.sheet_name not in sheet_names:
            sheet_names.append(item.sheet_name)
    documents_by_item: dict[int, list[DailyTaskChecklistDocument]] = {}
    for document in db.query(DailyTaskChecklistDocument).filter(
        DailyTaskChecklistDocument.task_id == task.id
    ).order_by(DailyTaskChecklistDocument.uploaded_at, DailyTaskChecklistDocument.id).all():
        documents_by_item.setdefault(document.checklist_item_id, []).append(document)
    validation_check = db.get(ValidationCheck, task.validation_check_id) if task.validation_check_id else None
    task_reference = task.sr_id
    if validation_check:
        task_reference = validation_check.validation_id or (
            task.sr_id if task.sr_id != str(validation_check.id) else None
        )
    return {
        "workbook": {"id": workbook.id, "filename": workbook.filename, "uploaded_at": workbook.uploaded_at.isoformat()},
        "task": {
            "id": task.id,
            "task": task.task,
            "sr_id": task_reference,
            "status": task.status,
            "user_id": task.user_id,
            "can_edit": viewer_id is not None and (
                db.query(DailyTaskAssignee.id).filter(
                    DailyTaskAssignee.task_id == task.id,
                    DailyTaskAssignee.user_id == viewer_id,
                ).first() is not None or task.user_id == viewer_id
            ),
        },
        "sheets": sheet_names + ["Downloads"],
        "items": (
            [
                _serialize_checklist_item(item, progress.get(item.id), documents_by_item.get(item.id))
                for item in items
            ]
            + [
                _serialize_custom_checklist_item(item, documents_by_item.get(-item.id))
                for item in custom_items
            ]
        ),
        "downloads": [
            _serialize_task_download(download)
            for download in db.query(DailyTaskDownload).filter(
                DailyTaskDownload.task_id == task.id
            ).order_by(DailyTaskDownload.id).all()
        ],
    }


def _validate_checklist_item(task: DailyTask, item_id: int, db: Session) -> None:
    workbook = _workbook_for_task(task, db)
    if item_id < 0:
        exists = db.query(DailyTaskCustomChecklistItem.id).filter(
            DailyTaskCustomChecklistItem.id == -item_id,
            DailyTaskCustomChecklistItem.task_id == task.id,
        ).first()
    else:
        exists = db.query(DailyTaskChecklistItem.id).filter(
            DailyTaskChecklistItem.id == item_id,
            DailyTaskChecklistItem.workbook_id == workbook.id,
        ).first()
    if not exists:
        raise HTTPException(status_code=404, detail="Checklist item not found for this task")


def _document_content_type(extension: str, contents: bytes) -> str | None:
    if extension in {".txt", ".sh", ".log", ".md", ".csv", ".json"}:
        try:
            text = contents.decode("utf-8")
        except UnicodeDecodeError:
            return None
        if "\x00" in text:
            return None
        return "application/json" if extension == ".json" else "text/csv" if extension == ".csv" else "text/plain"
    signatures = {
        ".png": (b"\x89PNG\r\n\x1a\n", "image/png"),
        ".jpg": (b"\xff\xd8\xff", "image/jpeg"),
        ".jpeg": (b"\xff\xd8\xff", "image/jpeg"),
        ".gif": ((b"GIF87a", b"GIF89a"), "image/gif"),
        ".webp": (b"RIFF", "image/webp"),
        ".bmp": (b"BM", "image/bmp"),
    }
    if extension == ".pdf":
        return "application/pdf" if b"%PDF-" in contents[:1024] else None
    if extension == ".doc":
        return "application/msword" if contents.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1") else None
    if extension in {".docx", ".zip"}:
        if not is_zipfile(BytesIO(contents)):
            return None
        if extension == ".zip":
            return "application/zip"
        try:
            with ZipFile(BytesIO(contents)) as archive:
                names = set(archive.namelist())
        except BadZipFile:
            return None
        return (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            if "[Content_Types].xml" in names and "word/document.xml" in names
            else None
        )
    signature = signatures.get(extension)
    if not signature:
        return None
    marker, content_type = signature
    if extension == ".gif":
        valid = contents.startswith(marker)
    elif extension == ".webp":
        valid = contents.startswith(marker) and contents[8:12] == b"WEBP"
    else:
        valid = contents.startswith(marker)
    return content_type if valid else None


async def _save_checklist_document(
    task: DailyTask,
    item_id: int,
    file: UploadFile,
    actor_name: str,
    db: Session,
) -> dict[str, object]:
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    extension = Path(filename).suffix.casefold()
    if not filename or len(filename) > 255:
        raise HTTPException(status_code=400, detail="Choose a file with a valid name")
    contents = await file.read(MAX_CHECKLIST_DOCUMENT_BYTES + 1)
    if len(contents) > MAX_CHECKLIST_DOCUMENT_BYTES:
        raise HTTPException(status_code=413, detail="Documents must be 10 MB or smaller")
    content_type = _document_content_type(extension, contents)
    if content_type is None:
        raise HTTPException(
            status_code=400,
            detail="Upload a valid text, shell script, PDF, image, Word document, or ZIP file",
        )

    stored_filename = f"{uuid4().hex}{extension}"
    path = CHECKLIST_DOCUMENT_DIR / stored_filename
    try:
        path.write_bytes(contents)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Unable to store the uploaded document") from error

    document = DailyTaskChecklistDocument(
        task_id=task.id,
        checklist_item_id=item_id,
        filename=filename,
        stored_filename=stored_filename,
        content_type=content_type,
        file_size=len(contents),
    )
    try:
        db.add(document)
        _record_task_activity(
            task, actor_name, "checklist_document_uploaded", "Validation document", None, filename, db
        )
        db.commit()
        db.refresh(document)
    except SQLAlchemyError as error:
        db.rollback()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Unable to save the uploaded document") from error
    return _serialize_checklist_document(document)


def _get_checklist_document(
    task_id: int,
    item_id: int,
    document_id: int,
    db: Session,
) -> DailyTaskChecklistDocument:
    document = db.query(DailyTaskChecklistDocument).filter(
        DailyTaskChecklistDocument.id == document_id,
        DailyTaskChecklistDocument.task_id == task_id,
        DailyTaskChecklistDocument.checklist_item_id == item_id,
    ).first()
    if not document:
        raise HTTPException(status_code=404, detail="Checklist document not found")
    return document


def _checklist_document_response(document: DailyTaskChecklistDocument) -> FileResponse:
    path = CHECKLIST_DOCUMENT_DIR / document.stored_filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Checklist document file not found")
    return FileResponse(
        path,
        media_type=document.content_type,
        filename=document.filename,
        content_disposition_type="inline",
        headers={"X-Content-Type-Options": "nosniff"},
    )


async def _save_task_attachment(
    task: DailyTask,
    file: UploadFile,
    actor_name: str,
    db: Session,
) -> dict[str, object]:
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    extension = Path(filename).suffix.casefold()
    if not filename or len(filename) > 255:
        raise HTTPException(status_code=400, detail="Choose a file with a valid name")
    contents = await file.read(MAX_TASK_ATTACHMENT_BYTES + 1)
    if len(contents) > MAX_TASK_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail="Attachments must be 10 MB or smaller")
    content_type = _document_content_type(extension, contents)
    if content_type is None:
        raise HTTPException(
            status_code=400,
            detail="Upload a valid text, shell script, PDF, image, Word document, or ZIP file",
        )

    stored_filename = f"{uuid4().hex}{extension}"
    path = TASK_ATTACHMENT_DIR / stored_filename
    try:
        path.write_bytes(contents)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Unable to store the uploaded attachment") from error

    attachment = DailyTaskAttachment(
        task_id=task.id,
        filename=filename,
        stored_filename=stored_filename,
        content_type=content_type,
        file_size=len(contents),
    )
    try:
        db.add(attachment)
        _record_task_activity(
            task, actor_name, "attachment_uploaded", "Task attachment", None, filename, db
        )
        db.commit()
        db.refresh(attachment)
    except SQLAlchemyError as error:
        db.rollback()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Unable to save the uploaded attachment") from error
    return _serialize_task_attachment(attachment)


def _task_attachment_or_404(task_id: int, attachment_id: int, db: Session) -> DailyTaskAttachment:
    attachment = db.query(DailyTaskAttachment).filter(
        DailyTaskAttachment.id == attachment_id,
        DailyTaskAttachment.task_id == task_id,
    ).first()
    if not attachment:
        raise HTTPException(status_code=404, detail="Task attachment not found")
    return attachment


def _task_attachment_response(attachment: DailyTaskAttachment) -> FileResponse:
    path = TASK_ATTACHMENT_DIR / attachment.stored_filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Task attachment file not found")
    return FileResponse(
        path,
        media_type=attachment.content_type,
        filename=attachment.filename,
        content_disposition_type="attachment",
        headers={"X-Content-Type-Options": "nosniff"},
    )


def _task_work_log_attachment_type(extension: str, contents: bytes) -> str | None:
    if extension in {".txt", ".sh", ".log", ".md", ".csv", ".json"}:
        try:
            text = contents.decode("utf-8")
        except UnicodeDecodeError:
            return None
        if "\x00" in text:
            return None
        return "application/json" if extension == ".json" else "text/csv" if extension == ".csv" else "text/plain"
    return _document_content_type(extension, contents)


async def _prepare_task_work_log_files(
    files: list[UploadFile],
) -> list[tuple[str, str, bytes]]:
    if len(files) > 10:
        raise HTTPException(status_code=422, detail="Attach no more than 10 files to a work log")
    prepared_files = []
    for file in files:
        filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
        extension = Path(filename).suffix.casefold()
        if not filename or len(filename) > 255:
            raise HTTPException(status_code=400, detail="Choose a file with a valid name")
        contents = await file.read(MAX_TASK_ATTACHMENT_BYTES + 1)
        if len(contents) > MAX_TASK_ATTACHMENT_BYTES:
            raise HTTPException(status_code=413, detail="Logbook attachments must be 10 MB or smaller")
        content_type = _task_work_log_attachment_type(extension, contents)
        if content_type is None:
            raise HTTPException(
                status_code=400,
                detail="Upload a valid text, shell script, PDF, image, Word document, or ZIP file",
            )
        prepared_files.append((filename, content_type, contents))
    return prepared_files


def _store_task_work_log_files(
    prepared_files: list[tuple[str, str, bytes]],
) -> list[tuple[str, str, str, bytes]]:
    stored_files = []
    current_path: Path | None = None
    try:
        for filename, content_type, contents in prepared_files:
            extension = Path(filename).suffix.casefold()
            stored_filename = f"{uuid4().hex}{extension}"
            current_path = TASK_WORK_LOG_DIR / stored_filename
            current_path.write_bytes(contents)
            stored_files.append((filename, stored_filename, content_type, contents))
            current_path = None
    except OSError as error:
        if current_path:
            current_path.unlink(missing_ok=True)
        for _, stored_filename, _, _ in stored_files:
            (TASK_WORK_LOG_DIR / stored_filename).unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Unable to store work log attachments") from error
    return stored_files


def _discard_task_work_log_files(stored_files: list[tuple[str, str, str, bytes]]) -> None:
    for _, stored_filename, _, _ in stored_files:
        (TASK_WORK_LOG_DIR / stored_filename).unlink(missing_ok=True)


async def _create_task_work_log(
    task: DailyTask,
    actor: TicketingUser,
    work_date: date,
    note: str,
    files: list[UploadFile],
    db: Session,
) -> dict[str, object]:
    cleaned_note = note.strip()
    if len(cleaned_note) > 10000:
        raise HTTPException(status_code=422, detail="A work log note must be 10,000 characters or fewer")
    if work_date > date.today():
        raise HTTPException(status_code=422, detail="A work log date cannot be in the future")
    prepared_files = await _prepare_task_work_log_files(files)

    if not cleaned_note and not prepared_files:
        raise HTTPException(status_code=422, detail="Add a note or attach at least one file")

    stored_files = _store_task_work_log_files(prepared_files)

    work_log = DailyTaskWorkLog(
        task_id=task.id,
        user_id=actor.id,
        actor_name=actor.display_name,
        work_date=work_date,
        note=cleaned_note,
    )
    try:
        db.add(work_log)
        db.flush()
        db.add_all(
            DailyTaskWorkLogAttachment(
                work_log_id=work_log.id,
                filename=filename,
                stored_filename=stored_filename,
                content_type=content_type,
                file_size=len(contents),
            )
            for filename, stored_filename, content_type, contents in stored_files
        )
        _record_task_activity(
            task,
            actor.display_name,
            "work_log_added",
            "Daily work log",
            None,
            cleaned_note or ", ".join(filename for filename, _, _, _ in stored_files),
            db,
        )
        db.commit()
        db.refresh(work_log)
    except SQLAlchemyError as error:
        db.rollback()
        _discard_task_work_log_files(stored_files)
        raise HTTPException(status_code=500, detail="Unable to save the work log") from error
    return _serialize_task_work_log(work_log, db, actor.id)


def _task_work_log_attachment_or_404(
    task_id: int,
    work_log_id: int,
    attachment_id: int,
    db: Session,
) -> DailyTaskWorkLogAttachment:
    attachment = db.query(DailyTaskWorkLogAttachment).join(
        DailyTaskWorkLog,
        DailyTaskWorkLog.id == DailyTaskWorkLogAttachment.work_log_id,
    ).filter(
        DailyTaskWorkLog.task_id == task_id,
        DailyTaskWorkLog.id == work_log_id,
        DailyTaskWorkLogAttachment.id == attachment_id,
    ).first()
    if not attachment:
        raise HTTPException(status_code=404, detail="Work log attachment not found")
    return attachment


def _task_work_log_attachment_response(attachment: DailyTaskWorkLogAttachment) -> FileResponse:
    path = TASK_WORK_LOG_DIR / attachment.stored_filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Work log attachment file not found")
    return FileResponse(
        path,
        media_type=attachment.content_type,
        filename=attachment.filename,
        content_disposition_type="attachment",
        headers={"X-Content-Type-Options": "nosniff"},
    )


def _task_download_or_404(task_id: int, download_id: int, db: Session) -> DailyTaskDownload:
    download = db.query(DailyTaskDownload).filter(
        DailyTaskDownload.id == download_id,
        DailyTaskDownload.task_id == task_id,
    ).first()
    if not download:
        raise HTTPException(status_code=404, detail="Task download not found")
    return download


def _task_download_response(download: DailyTaskDownload) -> FileResponse:
    if not download.stored_filename or not download.filename or not download.content_type:
        raise HTTPException(status_code=404, detail="Download file not found")
    path = TASK_DOWNLOAD_DIR / download.stored_filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Download file not found")
    return FileResponse(
        path,
        media_type=download.content_type,
        filename=download.filename,
        content_disposition_type="attachment",
        headers={"X-Content-Type-Options": "nosniff"},
    )


async def _save_task_download_file(
    download: DailyTaskDownload,
    file: UploadFile,
    db: Session,
) -> dict[str, object]:
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not filename or len(filename) > 255:
        raise HTTPException(status_code=400, detail="Choose a file with a valid name")
    if not download.section.strip() or not download.title.strip():
        raise HTTPException(status_code=400, detail="Enter a section and title before uploading a file")
    contents = await file.read(MAX_TASK_DOWNLOAD_BYTES + 1)
    if len(contents) > MAX_TASK_DOWNLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Download files must be 50 MB or smaller")

    extension = Path(filename).suffix.casefold()
    stored_filename = f"{uuid4().hex}{extension}"
    path = TASK_DOWNLOAD_DIR / stored_filename
    try:
        path.write_bytes(contents)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Unable to store the download file") from error

    old_filename = download.filename
    old_path = TASK_DOWNLOAD_DIR / download.stored_filename if download.stored_filename else None
    download.filename = filename
    download.stored_filename = stored_filename
    download.content_type = file.content_type or "application/octet-stream"
    download.file_size = len(contents)
    download.size = f"{len(contents) / (1024 * 1024):.1f} MB" if len(contents) >= 1024 * 1024 else f"{len(contents) / 1024:.1f} KB"
    download.release_date = date.today().isoformat()
    try:
        task = db.get(DailyTask, download.task_id)
        if task:
            _record_task_activity(
                task, "Admin", "validation_download_uploaded", "Download file", old_filename or None, filename, db
            )
        db.commit()
        db.refresh(download)
    except SQLAlchemyError as error:
        db.rollback()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Unable to save the download details") from error
    if old_path and old_path != path:
        try:
            old_path.unlink(missing_ok=True)
        except OSError as error:
            raise HTTPException(status_code=500, detail="Download was updated but the previous file could not be removed") from error
    return _serialize_task_download(download)


def _task_with_workbook(task_id: int, db: Session) -> tuple[DailyTask, DailyTaskWorkbook]:
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    return task, _workbook_for_task(task, db)


def _parse_shared_workbook(contents: bytes) -> list[dict[str, object]]:
    try:
        workbook = load_workbook(BytesIO(contents), data_only=True, read_only=True)
    except (BadZipFile, InvalidFileException, OSError, ValueError) as error:
        raise HTTPException(status_code=400, detail="The uploaded file is not a readable Excel workbook") from error

    items: list[dict[str, object]] = []
    ignored_sheets = {"lists", "overview", "coverage", "dashboard"}
    try:
        for sheet in workbook.worksheets:
            if sheet.title.strip().lower() in ignored_sheets:
                continue
            header_row = next(
                (
                    number
                    for number, row in enumerate(sheet.iter_rows(min_col=1, max_col=3, values_only=True), 1)
                    if len(row) > 2 and str(row[2] or "").strip().lower() == "test item"
                ),
                None,
            )
            if header_row is None:
                continue
            for row_number, row in enumerate(
                sheet.iter_rows(min_row=header_row + 1, min_col=1, max_col=10, values_only=True),
                header_row + 1,
            ):
                cells = list(row) + [None] * (10 - len(row))
                test_item = str(cells[2] or "").strip()
                if not test_item:
                    continue
                items.append({
                    "sheet_name": sheet.title[:100],
                    "category": str(cells[0] or "").strip()[:150],
                    "subcategory": str(cells[1] or "").strip()[:150],
                    "test_item": test_item[:250],
                    "description": str(cells[3] or "").strip(),
                    "sort_order": row_number,
                })
    finally:
        workbook.close()

    if not items:
        raise HTTPException(status_code=400, detail="No checklist rows were found; column C must be headed Test Item")
    return items


def _sync_validation_checks(imported_checks: list[dict[str, object]], db: Session) -> None:
    existing_checks = db.query(ValidationCheck).all()
    by_external_id: dict[str, list[ValidationCheck]] = {}
    by_content: dict[tuple[str, str, str, str], list[ValidationCheck]] = {}
    for check in existing_checks:
        if check.validation_id:
            by_external_id.setdefault(check.validation_id, []).append(check)
        key = (check.sheet_name, check.category, check.subcategory, check.test_item)
        by_content.setdefault(key, []).append(check)

    matched_ids: set[int] = set()

    def take_unmatched(matches: list[ValidationCheck]) -> ValidationCheck | None:
        while matches:
            candidate = matches.pop(0)
            if candidate.id not in matched_ids:
                matched_ids.add(candidate.id)
                return candidate
        return None

    for values in imported_checks:
        external_id = values.get("validation_id")
        key = (
            str(values["sheet_name"]),
            str(values["category"]),
            str(values["subcategory"]),
            str(values["test_item"]),
        )
        matches = by_external_id.get(str(external_id), []) if external_id else []
        check = take_unmatched(matches)
        if check is None:
            check = take_unmatched(by_content.get(key, []))
        if check is None:
            db.add(ValidationCheck(**values))
            continue
        for field, value in values.items():
            setattr(check, field, value)


def _read_upload_filename(filename: str | None) -> str:
    return (filename or "daily-task-checklist.xlsx").replace("\\", "/").split("/")[-1][:255]


@user_router.get("")
def list_my_daily_tasks(
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    tasks = db.query(DailyTask).order_by(
        DailyTask.task_date.desc(), DailyTask.id.desc()
    ).all()
    return {"tasks": [_serialize_task(task, db, user.id) for task in tasks]}


@user_router.get("/validation-checks")
def list_validation_checks_for_tasks(db: Session = Depends(get_db)):
    checks = db.query(ValidationCheck).order_by(ValidationCheck.id).all()
    return {"validation_checks": [_serialize_validation_check(check) for check in checks]}


@user_router.get("/assignees")
def list_task_escalation_assignees(
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id)
    users = db.query(TicketingUser).filter(
        TicketingUser.is_active.is_(True),
        TicketingUser.role == "engineer",
        TicketingUser.id != user.id,
    ).order_by(TicketingUser.display_name).all()
    return {
        "users": [
            {"id": assignee.id, "display_name": assignee.display_name, "email": assignee.email}
            for assignee in users
        ]
    }


@user_router.post("", status_code=201)
def create_my_daily_task(
    body: DailyTaskCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _validate_task_validation_id(body.validation_check_id, db)
    workbook = _active_workbook(db)
    values = body.model_dump()
    _normalize_task_reference(values, db)
    task = DailyTask(
        user_id=user.id,
        checklist_workbook_id=workbook.id if workbook else None,
        **values,
    )
    db.add(task)
    db.flush()
    db.add(DailyTaskAssignee(task_id=task.id, user_id=user.id))
    _record_task_activity(task, user.display_name, "task_created", "Task name", None, task.task, db)
    _record_task_activity(task, user.display_name, "task_created", "Remarks", None, task.remarks, db)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, db, user.id)


@user_router.post("/{task_id}/escalate")
@_audit_task_failures("Escalate task")
def escalate_my_daily_task(
    task_id: int,
    body: EscalateDailyTask,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id)
    task = _task_for_user(db, task_id, user.id, editable=True)
    assignees = [
        _task_user(db, assignee_id)
        for assignee_id in dict.fromkeys(body.assignee_ids)
    ]
    if any(assignee.id == user.id for assignee in assignees):
        raise HTTPException(status_code=422, detail="Choose a different engineer to escalate the task to")
    requested_ids = [assignee.id for assignee in assignees]
    existing_ids = {
        row[0]
        for row in db.query(DailyTaskAssignee.user_id).filter(
            DailyTaskAssignee.task_id == task.id,
            DailyTaskAssignee.user_id.in_(requested_ids),
        ).all()
    }
    if existing_ids:
        raise HTTPException(status_code=409, detail="One or more selected engineers are already assigned to the task")
    current_assignees = db.query(DailyTaskAssignee.user_id).filter(
        DailyTaskAssignee.task_id == task.id,
    ).all()
    if not current_assignees:
        db.add(DailyTaskAssignee(task_id=task.id, user_id=task.user_id))
    db.add_all(DailyTaskAssignee(task_id=task.id, user_id=assignee.id) for assignee in assignees)
    task.is_escalated = True
    _record_task_activity(
        task,
        user.display_name,
        "task_escalated",
        "Escalated to",
        None,
        ", ".join(assignee.display_name for assignee in assignees),
        db,
    )
    db.commit()
    db.refresh(task)
    return _serialize_task(task, db, user.id)


@user_router.patch("/{task_id}")
@_audit_task_failures("Update task")
def update_my_daily_task(
    task_id: int,
    body: DailyTaskUpdate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    values = body.model_dump(exclude_unset=True)
    _validate_task_validation_id(values.get("validation_check_id"), db)
    _normalize_task_reference(values, db, task)
    _validate_task_detail_update(task, values)
    old_values = {
        field: getattr(task, field)
        for field in (
            "task", "sr_id", "validation_check_id", "client_details", "mail_subject",
            "work_description", "remarks", "priority", "is_critical_incident", "task_date",
        )
    }
    old_status = task.status
    _apply_updates(task, values)
    _record_task_field_updates(task, old_values, user.display_name, db)
    _record_task_status_change(task, old_status, user.id, db)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, db, user.id)


@user_router.get("/{task_id}/logbook")
def get_my_task_status_logbook(
    task_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _task_for_user(db, task_id, user.id)
    return _task_status_logbook(task_id, db)


@user_router.get("/{task_id}/work-logbook")
def get_my_task_work_logbook(
    task_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _task_for_user(db, task_id, user.id)
    return _task_work_logbook(task_id, db, user.id)


@user_router.post("/{task_id}/work-logbook", status_code=201)
@_audit_task_failures("Add daily work log")
async def add_my_task_work_log(
    task_id: int,
    work_date: date = Form(...),
    note: str = Form(""),
    files: list[UploadFile] = File(default=[]),
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    return await _create_task_work_log(task, user, work_date, note, files, db)


@user_router.patch("/{task_id}/work-logbook/{work_log_id}")
@_audit_task_failures("Edit daily work log")
async def update_my_task_work_log(
    task_id: int,
    work_log_id: int,
    work_date: date = Form(...),
    note: str = Form(""),
    files: list[UploadFile] = File(default=[]),
    remove_attachment_ids: list[int] = Form(default=[]),
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id)
    work_log = db.query(DailyTaskWorkLog).filter(
        DailyTaskWorkLog.id == work_log_id,
        DailyTaskWorkLog.task_id == task.id,
        DailyTaskWorkLog.user_id == user.id,
    ).first()
    if not work_log:
        raise HTTPException(status_code=404, detail="Work log entry not found")
    if datetime.now(timezone.utc).replace(tzinfo=None) > work_log.created_at + timedelta(days=3):
        raise HTTPException(status_code=403, detail="Work logs can only be edited within 3 days of creation")
    if work_date > date.today():
        raise HTTPException(status_code=422, detail="A work log date cannot be in the future")
    cleaned_note = note.strip()
    if len(cleaned_note) > 10000:
        raise HTTPException(status_code=422, detail="A work log note must be 10,000 characters or fewer")
    existing_attachments = db.query(DailyTaskWorkLogAttachment).filter(
        DailyTaskWorkLogAttachment.work_log_id == work_log.id
    ).order_by(DailyTaskWorkLogAttachment.id).all()
    existing_by_id = {attachment.id: attachment for attachment in existing_attachments}
    requested_remove_ids = set(remove_attachment_ids)
    if not requested_remove_ids.issubset(existing_by_id):
        raise HTTPException(status_code=422, detail="One or more selected attachments are invalid")
    remaining_attachments = [
        attachment for attachment in existing_attachments
        if attachment.id not in requested_remove_ids
    ]
    prepared_files = await _prepare_task_work_log_files(files)
    if len(remaining_attachments) + len(prepared_files) > 10:
        raise HTTPException(status_code=422, detail="A work log can have no more than 10 attachments")
    if not cleaned_note and not remaining_attachments and not prepared_files:
        raise HTTPException(status_code=422, detail="Add a note or attach at least one file")

    stored_files = _store_task_work_log_files(prepared_files)
    old_value = (
        f"{work_log.work_date.isoformat()}\n{work_log.note}\n"
        f"Attachments: {', '.join(attachment.filename for attachment in existing_attachments)}"
    )
    new_attachment_names = [
        attachment.filename for attachment in remaining_attachments
    ] + [filename for filename, _, _, _ in stored_files]
    new_value = (
        f"{work_date.isoformat()}\n{cleaned_note}\n"
        f"Attachments: {', '.join(new_attachment_names)}"
    )
    work_log.work_date = work_date
    work_log.note = cleaned_note
    for attachment_id in requested_remove_ids:
        db.delete(existing_by_id[attachment_id])
    db.add_all(
        DailyTaskWorkLogAttachment(
            work_log_id=work_log.id,
            filename=filename,
            stored_filename=stored_filename,
            content_type=content_type,
            file_size=len(contents),
        )
        for filename, stored_filename, content_type, contents in stored_files
    )
    _record_task_activity(
        task,
        user.display_name,
        "work_log_updated",
        "Daily work log",
        old_value,
        new_value,
        db,
    )
    try:
        db.commit()
        db.refresh(work_log)
    except SQLAlchemyError as error:
        db.rollback()
        _discard_task_work_log_files(stored_files)
        raise HTTPException(status_code=500, detail="Unable to update the work log") from error
    for attachment_id in requested_remove_ids:
        attachment_path = TASK_WORK_LOG_DIR / existing_by_id[attachment_id].stored_filename
        try:
            attachment_path.unlink(missing_ok=True)
        except OSError as error:
            raise HTTPException(
                status_code=500,
                detail="Work log updated, but a removed attachment file could not be deleted",
            ) from error
    return _serialize_task_work_log(work_log, db, user.id)


@user_router.get("/{task_id}/work-logbook/{work_log_id}/attachments/{attachment_id}")
@_audit_task_failures("Open work log attachment")
def get_my_task_work_log_attachment(
    task_id: int,
    work_log_id: int,
    attachment_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _task_for_user(db, task_id, user.id)
    attachment = _task_work_log_attachment_or_404(task_id, work_log_id, attachment_id, db)
    return _task_work_log_attachment_response(attachment)


@user_router.post("/{task_id}/attachments", status_code=201)
@_audit_task_failures("Upload task attachment")
async def upload_my_task_attachment(
    task_id: int,
    file: UploadFile = File(...),
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    return await _save_task_attachment(task, file, user.display_name, db)


@user_router.get("/{task_id}/attachments/{attachment_id}")
@_audit_task_failures("Review task attachment")
def get_my_task_attachment(
    task_id: int,
    attachment_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id)
    attachment = _task_attachment_or_404(task_id, attachment_id, db)
    response = _task_attachment_response(attachment)
    _record_task_activity(
        task, user.display_name, "attachment_viewed", "Task attachment", None, attachment.filename, db
    )
    db.commit()
    return response


@user_router.delete("/{task_id}/attachments/{attachment_id}")
@_audit_task_failures("Delete task attachment")
def delete_my_task_attachment(
    task_id: int,
    attachment_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    attachment = _task_attachment_or_404(task_id, attachment_id, db)
    path = TASK_ATTACHMENT_DIR / attachment.stored_filename
    _record_task_activity(
        task, user.display_name, "attachment_deleted", "Task attachment", attachment.filename, None, db
    )
    db.delete(attachment)
    db.commit()
    try:
        path.unlink(missing_ok=True)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Attachment was deleted but its file could not be removed") from error
    return {"id": attachment_id}


@user_router.get("/{task_id}/checklist")
@_audit_task_failures("Open validation report")
def get_my_task_checklist(
    task_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id)
    workbook = _workbook_for_task(task, db)
    _record_task_activity(
        task,
        user.display_name,
        "validation_report_viewed",
        "Validation report",
        None,
        workbook.filename,
        db,
    )
    db.commit()
    return _task_checklist(task, workbook, db, user.id)


@user_router.get("/{task_id}/checklist/downloads/{download_id}")
@_audit_task_failures("Download validation file")
def get_my_task_download(
    task_id: int,
    download_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id)
    download = _task_download_or_404(task_id, download_id, db)
    response = _task_download_response(download)
    _record_task_activity(
        task,
        user.display_name,
        "validation_download_viewed",
        "Validation download",
        None,
        f"{download.section} / {download.title}".strip(" /"),
        db,
    )
    db.commit()
    return response


@user_router.patch("/{task_id}/checklist/{item_id}")
@_audit_task_failures("Update validation checklist")
def update_my_task_checklist_item(
    task_id: int,
    item_id: int,
    body: ChecklistProgressUpdate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    workbook = _workbook_for_task(task, db)
    if item_id < 0:
        item = db.query(DailyTaskCustomChecklistItem).filter(
            DailyTaskCustomChecklistItem.id == -item_id,
            DailyTaskCustomChecklistItem.task_id == task.id,
        ).first()
        if not item:
            raise HTTPException(status_code=404, detail="Checklist item not found for this task")
        old_values = {
            "result": item.result,
            "remarks": item.remarks,
            "process": item.process,
        }
        item.is_done = body.result == "Completed"
        item.result = body.result
        item.remarks = body.remarks.strip() if body.remarks and body.remarks.strip() else None
        if "process" in body.model_fields_set:
            item.process = body.process.strip() if body.process and body.process.strip() else None
        for field, label in (
            ("result", "Result"),
            ("remarks", "Remarks"),
            ("process", "Process"),
        ):
            _record_task_activity(
                task,
                user.display_name,
                "checklist_updated",
                f"{item.test_item} · {label}",
                old_values[field],
                getattr(item, field),
                db,
            )
        db.commit()
        db.refresh(item)
        db.refresh(task)
        return {
            "item": _serialize_custom_checklist_item(
                item,
                db.query(DailyTaskChecklistDocument).filter(
                    DailyTaskChecklistDocument.task_id == task.id,
                    DailyTaskChecklistDocument.checklist_item_id == item_id,
                ).order_by(DailyTaskChecklistDocument.uploaded_at, DailyTaskChecklistDocument.id).all(),
            ),
            "task": _serialize_task(task, db, user.id),
        }
    item = db.query(DailyTaskChecklistItem).filter(
        DailyTaskChecklistItem.id == item_id,
        DailyTaskChecklistItem.workbook_id == workbook.id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Checklist item not found for this task")

    progress = db.query(DailyTaskChecklistProgress).filter(
        DailyTaskChecklistProgress.task_id == task.id,
        DailyTaskChecklistProgress.checklist_item_id == item.id,
    ).first()
    old_values = {
        "result": progress.result if progress else "Pending",
        "remarks": progress.remarks if progress else None,
        "process": progress.process if progress else None,
    }
    if not progress:
        progress = DailyTaskChecklistProgress(task_id=task.id, checklist_item_id=item.id)
        db.add(progress)
    progress.is_done = body.result == "Completed"
    progress.result = body.result
    progress.remarks = body.remarks.strip() if body.remarks and body.remarks.strip() else None
    if "process" in body.model_fields_set:
        progress.process = body.process.strip() if body.process and body.process.strip() else None
    for field, label in (
        ("result", "Result"),
        ("remarks", "Remarks"),
        ("process", "Process"),
    ):
        _record_task_activity(
            task,
            user.display_name,
            "checklist_updated",
            f"{item.test_item} · {label}",
            old_values[field],
            getattr(progress, field),
            db,
        )
    db.flush()
    db.commit()
    db.refresh(task)
    db.refresh(progress)
    return {
        "item": _serialize_checklist_item(
            item,
            progress,
            db.query(DailyTaskChecklistDocument).filter(
                DailyTaskChecklistDocument.task_id == task.id,
                DailyTaskChecklistDocument.checklist_item_id == item_id,
            ).order_by(DailyTaskChecklistDocument.uploaded_at, DailyTaskChecklistDocument.id).all(),
        ),
        "task": _serialize_task(task, db, user.id),
    }


@user_router.post("/{task_id}/checklist/{item_id}/documents", status_code=201)
@_audit_task_failures("Upload validation document")
async def upload_my_checklist_document(
    task_id: int,
    item_id: int,
    file: UploadFile = File(...),
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    _validate_checklist_item(task, item_id, db)
    return await _save_checklist_document(task, item_id, file, user.display_name, db)


@user_router.get("/{task_id}/checklist/{item_id}/documents/{document_id}")
@_audit_task_failures("Review validation document")
def get_my_checklist_document(
    task_id: int,
    item_id: int,
    document_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id)
    document = _get_checklist_document(task_id, item_id, document_id, db)
    response = _checklist_document_response(document)
    _record_task_activity(
        task,
        user.display_name,
        "checklist_document_viewed",
        "Validation document",
        None,
        document.filename,
        db,
    )
    db.commit()
    return response


@user_router.delete("/{task_id}/checklist/{item_id}/documents/{document_id}")
@_audit_task_failures("Delete validation document")
def delete_my_checklist_document(
    task_id: int,
    item_id: int,
    document_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    document = _get_checklist_document(task_id, item_id, document_id, db)
    path = CHECKLIST_DOCUMENT_DIR / document.stored_filename
    _record_task_activity(
        task, user.display_name, "checklist_document_deleted", "Validation document", document.filename, None, db
    )
    db.delete(document)
    db.commit()
    try:
        path.unlink(missing_ok=True)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Document record was deleted but its file could not be removed") from error
    return {"id": document_id}


@user_router.post("/{task_id}/checklist/sheets", status_code=201)
@_audit_task_failures("Add checklist worksheet")
def add_my_task_checklist_sheet(
    task_id: int,
    body: ChecklistSheetCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _task_for_user(db, task_id, user.id, editable=True)
    raise HTTPException(status_code=409, detail="Only Master Checklist and Downloads tabs are available")


@user_router.post("/{task_id}/checklist/items", status_code=201)
@_audit_task_failures("Add validation checklist item")
def add_my_task_checklist_item(
    task_id: int,
    body: ChecklistItemCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _task_for_user(db, task_id, user.id, editable=True)
    _workbook_for_task(task, db)
    if body.sheet_name.casefold() != "master checklist":
        raise HTTPException(status_code=404, detail="Checklist column not found for this task")
    sheet_name = "Master Checklist"
    item = DailyTaskCustomChecklistItem(
        task_id=task.id,
        sheet_name=sheet_name,
        category=body.category,
        subcategory=body.subcategory,
        test_item=body.test_item,
        description=body.description,
        sort_order=db.query(DailyTaskCustomChecklistItem).filter(
            DailyTaskCustomChecklistItem.task_id == task.id,
            DailyTaskCustomChecklistItem.sheet_name == sheet_name,
        ).count() + 1,
    )
    db.add(item)
    _record_task_activity(
        task,
        user.display_name,
        "checklist_item_added",
        "Validation checklist item",
        None,
        item.test_item,
        db,
    )
    db.commit()
    db.refresh(item)
    return {"item": _serialize_custom_checklist_item(item)}


@admin_router.get("")
def list_daily_tasks_for_admin(db: Session = Depends(get_db)):
    task_owners = db.query(DailyTask, TicketingUser).join(
        TicketingUser, DailyTask.user_id == TicketingUser.id
    ).order_by(
        DailyTask.task_date.desc(), DailyTask.id.desc()
    ).all()
    users = db.query(TicketingUser).filter(
        TicketingUser.is_active.is_(True),
        TicketingUser.role == "engineer",
    ).order_by(TicketingUser.display_name).all()
    return {
        "tasks": [_serialize_task(task, db) for task, _user in task_owners],
        "users": [
            {"id": user.id, "display_name": user.display_name, "email": user.email}
            for user in users
        ],
        "validation_checks": [
            _serialize_validation_check(check)
            for check in db.query(ValidationCheck).order_by(ValidationCheck.id).all()
        ],
        "workbook": _serialize_workbook(_active_workbook(db), db),
    }


@admin_router.get("/tasks/{task_id}/attachments/{attachment_id}")
@_audit_task_failures("Admin review task attachment")
def get_task_attachment_for_admin(
    task_id: int,
    attachment_id: int,
    db: Session = Depends(get_db),
):
    task = db.get(DailyTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    attachment = _task_attachment_or_404(task_id, attachment_id, db)
    response = _task_attachment_response(attachment)
    _record_task_activity(
        task, "Admin", "attachment_viewed", "Task attachment", None, attachment.filename, db
    )
    db.commit()
    return response


@admin_router.post("/tasks/{task_id}/attachments", status_code=201)
@_audit_task_failures("Admin upload task attachment")
async def upload_task_attachment_for_admin(
    task_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    return await _save_task_attachment(task, file, "Admin", db)


def _serialize_workbook(workbook: DailyTaskWorkbook | None, db: Session) -> dict[str, object] | None:
    if not workbook:
        return None
    return {
        "id": workbook.id,
        "filename": workbook.filename,
        "uploaded_at": workbook.uploaded_at.isoformat(),
        "item_count": db.query(DailyTaskChecklistItem).filter(
            DailyTaskChecklistItem.workbook_id == workbook.id
        ).count(),
    }


@admin_router.post("/checklist-workbook")
@_audit_task_failures("Upload validation report")
async def upload_shared_daily_task_checklist(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Upload an .xlsx workbook")
    contents = await file.read(MAX_WORKBOOK_BYTES + 1)
    if len(contents) > MAX_WORKBOOK_BYTES:
        raise HTTPException(status_code=413, detail="Workbook must be smaller than 10 MB")
    items = _parse_shared_workbook(contents)
    validation_checks = _workbook_checks(contents)
    try:
        _sync_validation_checks(validation_checks, db)
        current = _active_workbook(db)
        old_filename = current.filename if current else None
        if current:
            current.is_active = False
        workbook = DailyTaskWorkbook(filename=_read_upload_filename(file.filename), is_active=True)
        db.add(workbook)
        db.flush()
        db.add_all(DailyTaskChecklistItem(workbook_id=workbook.id, **item) for item in items)
        sheet_names = list(dict.fromkeys(item["sheet_name"] for item in items))
        db.add_all(DailyTaskChecklistSheet(workbook_id=workbook.id, sheet_name=name) for name in sheet_names)
        for task in db.query(DailyTask).all():
            _record_task_activity(
                task,
                "Admin",
                "validation_report_updated",
                "Validation report",
                old_filename,
                f"{workbook.filename} ({len(items)} checklist rows)",
                db,
            )
        db.commit()
        db.refresh(workbook)
    except Exception:
        db.rollback()
        raise
    return _serialize_workbook(workbook, db)


@admin_router.post("/tasks/{task_id}/checklist/sheets", status_code=201)
@_audit_task_failures("Admin add checklist worksheet")
def add_shared_task_checklist_sheet(task_id: int, body: ChecklistSheetCreate, db: Session = Depends(get_db)):
    if not db.query(DailyTask).filter(DailyTask.id == task_id).first():
        raise HTTPException(status_code=404, detail="Daily task not found")
    raise HTTPException(status_code=409, detail="Only Master Checklist and Downloads tabs are available")


@admin_router.post("/tasks/{task_id}/checklist/items", status_code=201)
@_audit_task_failures("Admin add validation checklist item")
def add_shared_task_checklist_item(task_id: int, body: ChecklistItemCreate, db: Session = Depends(get_db)):
    task, workbook = _task_with_workbook(task_id, db)
    if body.sheet_name.casefold() != "master checklist":
        raise HTTPException(status_code=404, detail="Checklist column not found")
    sheet_name = "Master Checklist"
    private_sheet = db.query(DailyTaskCustomChecklistSheet).filter(
        DailyTaskCustomChecklistSheet.task_id == task.id,
        DailyTaskCustomChecklistSheet.sheet_name == sheet_name,
    ).first()
    if private_sheet:
        custom_item = DailyTaskCustomChecklistItem(
            task_id=task.id,
            sheet_name=sheet_name,
            category=body.category,
            subcategory=body.subcategory,
            test_item=body.test_item,
            description=body.description,
            sort_order=db.query(DailyTaskCustomChecklistItem).filter(
                DailyTaskCustomChecklistItem.task_id == task.id,
                DailyTaskCustomChecklistItem.sheet_name == sheet_name,
            ).count() + 1,
        )
        db.add(custom_item)
        _record_task_activity(
            task,
            "Admin",
            "checklist_item_added",
            "Validation checklist item",
            None,
            custom_item.test_item,
            db,
        )
        db.commit()
        db.refresh(custom_item)
        return {"item": _serialize_custom_checklist_item(custom_item)}
    sheet_names = db.query(DailyTaskChecklistSheet.sheet_name).filter(
        DailyTaskChecklistSheet.workbook_id == workbook.id
    ).all()
    item_sheet_names = db.query(DailyTaskChecklistItem.sheet_name).filter(
        DailyTaskChecklistItem.workbook_id == workbook.id
    ).distinct().all()
    if not any(name[0].casefold() == sheet_name.casefold() for name in sheet_names + item_sheet_names):
        raise HTTPException(status_code=404, detail="Checklist column not found")
    item = DailyTaskChecklistItem(
        workbook_id=workbook.id,
        sheet_name=sheet_name,
        category=body.category,
        subcategory=body.subcategory,
        test_item=body.test_item,
        description=body.description,
        sort_order=db.query(DailyTaskChecklistItem).filter(
            DailyTaskChecklistItem.workbook_id == workbook.id,
            DailyTaskChecklistItem.sheet_name == sheet_name,
        ).count() + 1,
    )
    db.add(item)
    _record_task_activity(
        task,
        "Admin",
        "checklist_item_added",
        "Validation checklist item",
        None,
        item.test_item,
        db,
    )
    db.commit()
    db.refresh(item)
    return {"item": _serialize_checklist_item(item, None)}


@admin_router.get("/tasks/{task_id}/checklist")
@_audit_task_failures("Admin open validation report")
def get_task_checklist_for_admin(task_id: int, db: Session = Depends(get_db)):
    task, workbook = _task_with_workbook(task_id, db)
    if not db.get(TicketingUser, task.user_id):
        raise HTTPException(status_code=404, detail="Task owner not found")
    _record_task_activity(
        task,
        "Admin",
        "validation_report_viewed",
        "Validation report",
        None,
        workbook.filename,
        db,
    )
    db.commit()
    return _task_checklist(task, workbook, db)


@admin_router.get("/{task_id}/logbook")
def get_admin_task_status_logbook(task_id: int, db: Session = Depends(get_db)):
    return _task_status_logbook(task_id, db)


@admin_router.get("/{task_id}/work-logbook")
def get_admin_task_work_logbook(task_id: int, db: Session = Depends(get_db)):
    if not db.get(DailyTask, task_id):
        raise HTTPException(status_code=404, detail="Daily task not found")
    return _task_work_logbook(task_id, db)


@admin_router.get("/{task_id}/work-logbook/{work_log_id}/attachments/{attachment_id}")
@_audit_task_failures("Admin open work log attachment")
def get_admin_task_work_log_attachment(
    task_id: int,
    work_log_id: int,
    attachment_id: int,
    db: Session = Depends(get_db),
):
    attachment = _task_work_log_attachment_or_404(task_id, work_log_id, attachment_id, db)
    return _task_work_log_attachment_response(attachment)


@admin_router.get("/tasks/{task_id}/checklist/{item_id}/documents/{document_id}")
@_audit_task_failures("Admin review validation document")
def get_checklist_document_for_admin(
    task_id: int,
    item_id: int,
    document_id: int,
    db: Session = Depends(get_db),
):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    document = _get_checklist_document(task_id, item_id, document_id, db)
    response = _checklist_document_response(document)
    _record_task_activity(
        task, "Admin", "checklist_document_viewed", "Validation document", None, document.filename, db
    )
    db.commit()
    return response


@admin_router.get("/tasks/{task_id}/downloads/{download_id}/file")
@_audit_task_failures("Admin download validation file")
def get_task_download_for_admin(
    task_id: int,
    download_id: int,
    db: Session = Depends(get_db),
):
    if not db.query(DailyTask).filter(DailyTask.id == task_id).first():
        raise HTTPException(status_code=404, detail="Daily task not found")
    task_download = _task_download_or_404(task_id, download_id, db)
    response = _task_download_response(task_download)
    task = db.get(DailyTask, task_id)
    if task:
        _record_task_activity(
            task,
            "Admin",
            "validation_download_viewed",
            "Validation download",
            None,
            f"{task_download.section} / {task_download.title}".strip(" /"),
            db,
        )
        db.commit()
    return response


@admin_router.post("/tasks/{task_id}/downloads", status_code=201)
@_audit_task_failures("Add validation download")
def create_task_download(
    task_id: int,
    body: TaskDownloadCreate,
    db: Session = Depends(get_db),
):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    download = DailyTaskDownload(task_id=task_id, **body.model_dump())
    db.add(download)
    _record_task_activity(
        task,
        "Admin",
        "validation_download_added",
        "Validation download",
        None,
        f"{download.section} / {download.title}".strip(" /"),
        db,
    )
    db.commit()
    db.refresh(download)
    return {"download": _serialize_task_download(download)}


@admin_router.patch("/tasks/{task_id}/downloads/{download_id}")
@_audit_task_failures("Update validation download")
def update_task_download(
    task_id: int,
    download_id: int,
    body: TaskDownloadUpdate,
    db: Session = Depends(get_db),
):
    download = _task_download_or_404(task_id, download_id, db)
    old_values = {
        field: getattr(download, field)
        for field in ("section", "title", "description", "version")
    }
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(download, field, value.strip() if isinstance(value, str) else value)
    task = db.get(DailyTask, task_id)
    if task:
        for field, label in (
            ("section", "Download section"),
            ("title", "Download title"),
            ("description", "Download description"),
            ("version", "Download version"),
        ):
            _record_task_activity(
                task,
                "Admin",
                "validation_download_updated",
                label,
                old_values[field],
                getattr(download, field),
                db,
            )
    db.commit()
    db.refresh(download)
    return {"download": _serialize_task_download(download)}


@admin_router.post("/tasks/{task_id}/downloads/{download_id}/file")
@_audit_task_failures("Upload validation download file")
async def upload_task_download(
    task_id: int,
    download_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    download = _task_download_or_404(task_id, download_id, db)
    return {"download": await _save_task_download_file(download, file, db)}


@admin_router.delete("/tasks/{task_id}/downloads/{download_id}")
@_audit_task_failures("Delete validation download")
def delete_task_download(
    task_id: int,
    download_id: int,
    db: Session = Depends(get_db),
):
    download = _task_download_or_404(task_id, download_id, db)
    path = TASK_DOWNLOAD_DIR / download.stored_filename if download.stored_filename else None
    task = db.get(DailyTask, task_id)
    if task:
        _record_task_activity(
            task,
            "Admin",
            "validation_download_deleted",
            "Validation download",
            f"{download.section} / {download.title}".strip(" /"),
            None,
            db,
        )
    db.delete(download)
    db.commit()
    if path:
        try:
            path.unlink(missing_ok=True)
        except OSError as error:
            raise HTTPException(status_code=500, detail="Download was deleted but its file could not be removed") from error
    return {"id": download_id}


@admin_router.get("/export")
def export_daily_tasks(
    status: Literal["all", "not_started", "in_progress", "blocked", "closed"] = "all",
    priority: Literal["all", "low", "medium", "high", "urgent"] = "all",
    search: str = "",
    db: Session = Depends(get_db),
):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    query = search.strip().casefold()
    data = list_daily_tasks_for_admin(db)
    tasks = [
        task for task in data["tasks"]
        if (status == "all" or task["status"] == status)
        and (priority == "all" or task["priority"] == priority)
        and (
            not query
            or query in " ".join(str(value or "") for value in (
                task["task"], task["sr_id"], task["client_details"], task["mail_subject"], task["work_description"], task["remarks"],
                task["user_name"], task["user_email"], task["task_date"],
                task["validation_check_id"],
                task["validation_check"]["test_item"] if task["validation_check"] else "",
            )).casefold()
        )
    ]

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Daily Tasks"
    worksheet.append([
        "Task ID", "Task Name", "SR-ID", "Validation ID", "Validation Sheet",
        "Category", "Subcategory", "Validation Test Item", "Validation Details",
        "Assigned Users", "Emails", "Mail Subject", "Work Description", "Remarks", "Status", "Priority", "Escalated",
        "Critical Incident", "Task Date",
        "Task Type", "Checklist Progress", "Attachments", "Created At", "Updated At",
    ])
    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="078F78")
        cell.alignment = Alignment(vertical="center")

    def safe_cell(value: object) -> object:
        if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
            return f"'{value}"
        return value

    for task in tasks:
        validation = task["validation_check"] or {}
        worksheet.append([safe_cell(value) for value in [
            task["id"], task["task"], task["sr_id"],
            validation.get("validation_id") or task["sr_id"],
            validation.get("sheet_name"), validation.get("category"), validation.get("subcategory"),
            validation.get("test_item"), validation.get("description"),
            task["user_name"], task["user_email"], task["mail_subject"] or task["client_details"], task["work_description"], task["remarks"],
            {
                "closed": "Completed",
                "in_progress": "WIP",
                "blocked": "Blocker",
                "not_started": "Not Started",
            }.get(task["status"], task["status"]),
            task["priority"].title(), "Yes" if task["is_escalated"] else "No",
            "Yes" if task["is_critical_incident"] else "No",
            task["task_date"], "Allotted" if task["is_allotted"] else "Daily Task",
            f'{task["completed_checklist_items"]}/{task["total_checklist_items"]}',
            ", ".join(attachment["filename"] for attachment in task["attachments"]),
            task["created_at"], task["updated_at"],
        ]])
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = worksheet.dimensions
    for column_cells in worksheet.columns:
        letter = column_cells[0].column_letter
        worksheet.column_dimensions[letter].width = min(
            max(max(len(str(cell.value or "")) for cell in column_cells) + 2, 12),
            48,
        )
    output = BytesIO()
    workbook.save(output)
    workbook.close()
    return Response(
        content=output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="daily-tasks.xlsx"'},
    )


@admin_router.post("", status_code=201)
def admin_create_daily_task(body: AdminDailyTaskCreate, db: Session = Depends(get_db)):
    assignee_ids = body.assignee_ids or ([body.user_id] if body.user_id is not None else [])
    if not assignee_ids:
        raise HTTPException(status_code=422, detail="Assign the task to at least one engineer")
    users = [
        _task_user(db, user_id)
        for user_id in dict.fromkeys(assignee_ids)
    ]
    _validate_task_validation_id(body.validation_check_id, db)
    workbook = _active_workbook(db)
    values = body.model_dump(exclude={"user_id", "assignee_ids"})
    _normalize_task_reference(values, db)
    task = DailyTask(
        user_id=users[0].id,
        checklist_workbook_id=workbook.id if workbook else None,
        is_allotted=True,
        **values,
    )
    db.add(task)
    db.flush()
    _set_task_assignees(task, [user.id for user in users], db)
    _record_task_activity(task, "Admin", "task_created", "Task name", None, task.task, db)
    _record_task_activity(task, "Admin", "task_created", "Remarks", None, task.remarks, db)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, db)


@admin_router.patch("/{task_id}")
@_audit_task_failures("Admin update task")
def admin_update_daily_task(task_id: int, body: AdminDailyTaskUpdate, db: Session = Depends(get_db)):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    values = body.model_dump(exclude_unset=True, exclude={"user_id", "assignee_ids"})
    _validate_task_validation_id(values.get("validation_check_id"), db)
    _normalize_task_reference(values, db, task)
    _validate_task_detail_update(task, values)
    old_values = {
        field: getattr(task, field)
        for field in (
            "task", "sr_id", "validation_check_id", "client_details", "mail_subject",
            "work_description", "remarks", "priority", "is_critical_incident", "task_date",
        )
    }
    old_assignees = [
        row[0]
        for row in db.query(TicketingUser.display_name)
        .join(DailyTaskAssignee, DailyTaskAssignee.user_id == TicketingUser.id)
        .filter(DailyTaskAssignee.task_id == task.id)
        .order_by(TicketingUser.display_name)
        .all()
    ]
    if body.assignee_ids is not None:
        users = _set_task_assignees(task, body.assignee_ids, db)
    elif body.user_id is not None:
        user = _task_user(db, body.user_id)
        users = _set_task_assignees(task, [user.id], db)
    else:
        owner = db.get(TicketingUser, task.user_id)
        if not owner:
            raise HTTPException(status_code=404, detail="Task owner not found")
        users = [owner]
    new_assignees = [user.display_name for user in users]
    is_escalation = (
        body.assignee_ids is not None
        and set(old_assignees) < set(new_assignees)
    )
    old_status = task.status
    _apply_updates(task, values)
    _record_task_field_updates(task, old_values, "Admin", db)
    if body.assignee_ids is not None or body.user_id is not None:
        _record_task_activity(
            task,
            "Admin",
            "task_escalated" if is_escalation else "task_updated",
            "Escalated to" if is_escalation else "Assigned users",
            ", ".join(old_assignees),
            ", ".join(new_assignees),
            db,
        )
    _record_task_status_change(task, old_status, None, db)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, db)


@admin_router.delete("/{task_id}")
@_audit_task_failures("Delete task")
def admin_delete_daily_task(task_id: int, db: Session = Depends(get_db)):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    documents = db.query(DailyTaskChecklistDocument).filter(
        DailyTaskChecklistDocument.task_id == task_id
    ).all()
    document_paths = [CHECKLIST_DOCUMENT_DIR / document.stored_filename for document in documents]
    downloads = db.query(DailyTaskDownload).filter(DailyTaskDownload.task_id == task_id).all()
    download_paths = [
        TASK_DOWNLOAD_DIR / download.stored_filename
        for download in downloads
        if download.stored_filename
    ]
    attachments = db.query(DailyTaskAttachment).filter(
        DailyTaskAttachment.task_id == task_id
    ).all()
    attachment_paths = [TASK_ATTACHMENT_DIR / attachment.stored_filename for attachment in attachments]
    work_log_attachments = db.query(DailyTaskWorkLogAttachment).join(
        DailyTaskWorkLog,
        DailyTaskWorkLog.id == DailyTaskWorkLogAttachment.work_log_id,
    ).filter(DailyTaskWorkLog.task_id == task_id).all()
    work_log_attachment_paths = [
        TASK_WORK_LOG_DIR / attachment.stored_filename
        for attachment in work_log_attachments
    ]
    for status_log in db.query(DailyTaskStatusLog).filter(
        DailyTaskStatusLog.task_id == task_id
    ).all():
        _record_task_activity(
            task,
            status_log.actor_name,
            "status_changed",
            "Status",
            status_log.from_status,
            status_log.to_status,
            db,
        )
    _record_task_activity(
        task, "Admin", "task_deleted", "Task name", task.task, None, db
    )
    db.delete(task)
    db.commit()
    for path in document_paths + download_paths + attachment_paths + work_log_attachment_paths:
        try:
            path.unlink(missing_ok=True)
        except OSError as error:
            raise HTTPException(
                status_code=500,
                detail="Task was deleted but one or more attached files could not be removed",
            ) from error
    return {"message": "Daily task deleted"}
