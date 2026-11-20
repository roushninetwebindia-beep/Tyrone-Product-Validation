from __future__ import annotations

from datetime import date
from io import BytesIO
from pathlib import Path
from typing import Literal
from uuid import uuid4
from zipfile import BadZipFile

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from auth import require_admin_auth, require_ticketing_auth
from database import get_db
from models import (
    DailyTask,
    DailyTaskChecklistDocument,
    DailyTaskChecklistSheet,
    DailyTaskChecklistItem,
    DailyTaskCustomChecklistItem,
    DailyTaskCustomChecklistSheet,
    DailyTaskChecklistProgress,
    DailyTaskDownload,
    DailyTaskWorkbook,
    TicketingUser,
)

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

TaskStatus = Literal["not_started", "in_progress", "closed"]
ChecklistResult = Literal["Pending", "Completed", "Work in Progress", "Escalated"]
CHECKLIST_RESULTS = {"Pending", "Completed", "Work in Progress", "Escalated"}
MAX_WORKBOOK_BYTES = 10 * 1024 * 1024
MAX_CHECKLIST_DOCUMENT_BYTES = 10 * 1024 * 1024
CHECKLIST_DOCUMENT_DIR = Path(__file__).resolve().parent.parent / "private_uploads" / "daily-task-checklist-documents"
TASK_DOWNLOAD_DIR = Path(__file__).resolve().parent.parent / "private_uploads" / "daily-task-downloads"
MAX_TASK_DOWNLOAD_BYTES = 50 * 1024 * 1024
CHECKLIST_DOCUMENT_DIR.mkdir(parents=True, exist_ok=True)
TASK_DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)


class DailyTaskCreate(BaseModel):
    task: str = Field(min_length=1, max_length=5000)
    sr_id: str | None = Field(default=None, max_length=150)
    client_details: str | None = Field(default=None, max_length=5000)
    remarks: str = Field(min_length=1, max_length=10000)
    status: TaskStatus = "in_progress"
    task_date: str = Field(default_factory=lambda: date.today().isoformat(), max_length=50)

    @field_validator("task", "remarks")
    @classmethod
    def require_nonblank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field is required")
        return value

    @field_validator("sr_id", "client_details")
    @classmethod
    def trim_optional_fields(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None


class AdminDailyTaskCreate(DailyTaskCreate):
    user_id: int
    status: TaskStatus = "not_started"


class DailyTaskUpdate(BaseModel):
    task: str | None = Field(default=None, min_length=1, max_length=5000)
    sr_id: str | None = Field(default=None, max_length=150)
    client_details: str | None = Field(default=None, max_length=5000)
    remarks: str | None = Field(default=None, min_length=1, max_length=10000)
    status: TaskStatus | None = None
    task_date: str | None = Field(default=None, max_length=50)


class AdminDailyTaskUpdate(DailyTaskUpdate):
    user_id: int | None = None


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


def _serialize_task(task: DailyTask, user: TicketingUser, db: Session) -> dict[str, object]:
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
    return {
        "id": task.id,
        "user_id": user.id,
        "user_name": user.display_name,
        "user_email": user.email,
        "task": task.task,
        "sr_id": task.sr_id,
        "client_details": task.client_details,
        "remarks": task.remarks,
        "status": task.status,
        "task_date": task.task_date,
        "is_allotted": task.is_allotted,
        "checklist_workbook_id": workbook_id,
        "completed_checklist_items": completed_items,
        "total_checklist_items": total_items,
        "created_at": task.created_at.isoformat(),
        "updated_at": task.updated_at.isoformat(),
    }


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


def _owned_task(db: Session, task_id: int, user_id: int) -> DailyTask:
    task = db.query(DailyTask).filter(DailyTask.id == task_id, DailyTask.user_id == user_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    return task


def _apply_updates(task: DailyTask, values: dict[str, object]) -> None:
    for field, value in values.items():
        if value is None and field in {"task", "remarks", "status", "task_date"}:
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


def _task_checklist(task: DailyTask, workbook: DailyTaskWorkbook, db: Session) -> dict[str, object]:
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
    documents_by_item: dict[int, list[DailyTaskChecklistDocument]] = {}
    for document in db.query(DailyTaskChecklistDocument).filter(
        DailyTaskChecklistDocument.task_id == task.id
    ).order_by(DailyTaskChecklistDocument.uploaded_at, DailyTaskChecklistDocument.id).all():
        documents_by_item.setdefault(document.checklist_item_id, []).append(document)
    master_items = [item for item in items if item.sheet_name.casefold() == "master checklist"]
    master_custom_items = [item for item in custom_items if item.sheet_name.casefold() == "master checklist"]
    return {
        "workbook": {"id": workbook.id, "filename": workbook.filename, "uploaded_at": workbook.uploaded_at.isoformat()},
        "task": {
            "id": task.id,
            "task": task.task,
            "sr_id": task.sr_id,
            "status": task.status,
            "user_id": task.user_id,
        },
        "sheets": ["Master Checklist", "Downloads"],
        "items": (
            [
                _serialize_checklist_item(item, progress.get(item.id), documents_by_item.get(item.id))
                for item in master_items
            ]
            + [
                _serialize_custom_checklist_item(item, documents_by_item.get(-item.id))
                for item in master_custom_items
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
        raise HTTPException(status_code=400, detail="Upload a valid PDF or image (PNG, JPG, GIF, WEBP, or BMP)")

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

    old_path = TASK_DOWNLOAD_DIR / download.stored_filename if download.stored_filename else None
    download.filename = filename
    download.stored_filename = stored_filename
    download.content_type = file.content_type or "application/octet-stream"
    download.file_size = len(contents)
    download.size = f"{len(contents) / (1024 * 1024):.1f} MB" if len(contents) >= 1024 * 1024 else f"{len(contents) / 1024:.1f} KB"
    download.release_date = date.today().isoformat()
    try:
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


def _read_upload_filename(filename: str | None) -> str:
    return (filename or "daily-task-checklist.xlsx").replace("\\", "/").split("/")[-1][:255]


@user_router.get("")
def list_my_daily_tasks(
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    tasks = db.query(DailyTask).filter(DailyTask.user_id == user.id).order_by(
        DailyTask.task_date.desc(), DailyTask.id.desc()
    ).all()
    return {"tasks": [_serialize_task(task, user, db) for task in tasks]}


@user_router.post("", status_code=201)
def create_my_daily_task(
    body: DailyTaskCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    workbook = _active_workbook(db)
    task = DailyTask(
        user_id=user.id,
        checklist_workbook_id=workbook.id if workbook else None,
        **body.model_dump(),
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, user, db)


@user_router.patch("/{task_id}")
def update_my_daily_task(
    task_id: int,
    body: DailyTaskUpdate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _owned_task(db, task_id, user.id)
    _apply_updates(task, body.model_dump(exclude_unset=True))
    db.commit()
    db.refresh(task)
    return _serialize_task(task, user, db)


@user_router.get("/{task_id}/checklist")
def get_my_task_checklist(
    task_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _owned_task(db, task_id, user.id)
    workbook = _workbook_for_task(task, db)
    return _task_checklist(task, workbook, db)


@user_router.get("/{task_id}/checklist/downloads/{download_id}")
def get_my_task_download(
    task_id: int,
    download_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _owned_task(db, task_id, user.id)
    return _task_download_response(_task_download_or_404(task_id, download_id, db))


@user_router.patch("/{task_id}/checklist/{item_id}")
def update_my_task_checklist_item(
    task_id: int,
    item_id: int,
    body: ChecklistProgressUpdate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _owned_task(db, task_id, user.id)
    workbook = _workbook_for_task(task, db)
    if item_id < 0:
        item = db.query(DailyTaskCustomChecklistItem).filter(
            DailyTaskCustomChecklistItem.id == -item_id,
            DailyTaskCustomChecklistItem.task_id == task.id,
        ).first()
        if not item:
            raise HTTPException(status_code=404, detail="Checklist item not found for this task")
        item.is_done = body.result == "Completed"
        item.result = body.result
        item.remarks = body.remarks.strip() if body.remarks and body.remarks.strip() else None
        if "process" in body.model_fields_set:
            item.process = body.process.strip() if body.process and body.process.strip() else None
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
            "task": _serialize_task(task, user, db),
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
    if not progress:
        progress = DailyTaskChecklistProgress(task_id=task.id, checklist_item_id=item.id)
        db.add(progress)
    progress.is_done = body.result == "Completed"
    progress.result = body.result
    progress.remarks = body.remarks.strip() if body.remarks and body.remarks.strip() else None
    if "process" in body.model_fields_set:
        progress.process = body.process.strip() if body.process and body.process.strip() else None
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
        "task": _serialize_task(task, user, db),
    }


@user_router.post("/{task_id}/checklist/{item_id}/documents", status_code=201)
async def upload_my_checklist_document(
    task_id: int,
    item_id: int,
    file: UploadFile = File(...),
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _owned_task(db, task_id, user.id)
    _validate_checklist_item(task, item_id, db)
    return await _save_checklist_document(task, item_id, file, db)


@user_router.get("/{task_id}/checklist/{item_id}/documents/{document_id}")
def get_my_checklist_document(
    task_id: int,
    item_id: int,
    document_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _owned_task(db, task_id, user.id)
    document = _get_checklist_document(task_id, item_id, document_id, db)
    return _checklist_document_response(document)


@user_router.delete("/{task_id}/checklist/{item_id}/documents/{document_id}")
def delete_my_checklist_document(
    task_id: int,
    item_id: int,
    document_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _owned_task(db, task_id, user.id)
    document = _get_checklist_document(task_id, item_id, document_id, db)
    path = CHECKLIST_DOCUMENT_DIR / document.stored_filename
    db.delete(document)
    db.commit()
    try:
        path.unlink(missing_ok=True)
    except OSError as error:
        raise HTTPException(status_code=500, detail="Document record was deleted but its file could not be removed") from error
    return {"id": document_id}


@user_router.post("/{task_id}/checklist/sheets", status_code=201)
def add_my_task_checklist_sheet(
    task_id: int,
    body: ChecklistSheetCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    _owned_task(db, task_id, user.id)
    raise HTTPException(status_code=409, detail="Only Master Checklist and Downloads tabs are available")


@user_router.post("/{task_id}/checklist/items", status_code=201)
def add_my_task_checklist_item(
    task_id: int,
    body: ChecklistItemCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _task_user(db, user_id, engineer_only=False)
    task = _owned_task(db, task_id, user.id)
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
        "tasks": [_serialize_task(task, user, db) for task, user in task_owners],
        "users": [
            {"id": user.id, "display_name": user.display_name, "email": user.email}
            for user in users
        ],
        "workbook": _serialize_workbook(_active_workbook(db), db),
    }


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
    try:
        current = _active_workbook(db)
        if current:
            current.is_active = False
        workbook = DailyTaskWorkbook(filename=_read_upload_filename(file.filename), is_active=True)
        db.add(workbook)
        db.flush()
        db.add_all(DailyTaskChecklistItem(workbook_id=workbook.id, **item) for item in items)
        sheet_names = list(dict.fromkeys(item["sheet_name"] for item in items))
        db.add_all(DailyTaskChecklistSheet(workbook_id=workbook.id, sheet_name=name) for name in sheet_names)
        db.commit()
        db.refresh(workbook)
    except Exception:
        db.rollback()
        raise
    return _serialize_workbook(workbook, db)


@admin_router.post("/tasks/{task_id}/checklist/sheets", status_code=201)
def add_shared_task_checklist_sheet(task_id: int, body: ChecklistSheetCreate, db: Session = Depends(get_db)):
    if not db.query(DailyTask).filter(DailyTask.id == task_id).first():
        raise HTTPException(status_code=404, detail="Daily task not found")
    raise HTTPException(status_code=409, detail="Only Master Checklist and Downloads tabs are available")


@admin_router.post("/tasks/{task_id}/checklist/items", status_code=201)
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
    db.commit()
    db.refresh(item)
    return {"item": _serialize_checklist_item(item, None)}


@admin_router.get("/tasks/{task_id}/checklist")
def get_task_checklist_for_admin(task_id: int, db: Session = Depends(get_db)):
    task, workbook = _task_with_workbook(task_id, db)
    if not db.get(TicketingUser, task.user_id):
        raise HTTPException(status_code=404, detail="Task owner not found")
    return _task_checklist(task, workbook, db)


@admin_router.get("/tasks/{task_id}/checklist/{item_id}/documents/{document_id}")
def get_checklist_document_for_admin(
    task_id: int,
    item_id: int,
    document_id: int,
    db: Session = Depends(get_db),
):
    if not db.query(DailyTask).filter(DailyTask.id == task_id).first():
        raise HTTPException(status_code=404, detail="Daily task not found")
    document = _get_checklist_document(task_id, item_id, document_id, db)
    return _checklist_document_response(document)


@admin_router.get("/tasks/{task_id}/downloads/{download_id}/file")
def get_task_download_for_admin(
    task_id: int,
    download_id: int,
    db: Session = Depends(get_db),
):
    if not db.query(DailyTask).filter(DailyTask.id == task_id).first():
        raise HTTPException(status_code=404, detail="Daily task not found")
    return _task_download_response(_task_download_or_404(task_id, download_id, db))


@admin_router.post("/tasks/{task_id}/downloads", status_code=201)
def create_task_download(
    task_id: int,
    body: TaskDownloadCreate,
    db: Session = Depends(get_db),
):
    if not db.query(DailyTask).filter(DailyTask.id == task_id).first():
        raise HTTPException(status_code=404, detail="Daily task not found")
    download = DailyTaskDownload(task_id=task_id, **body.model_dump())
    db.add(download)
    db.commit()
    db.refresh(download)
    return {"download": _serialize_task_download(download)}


@admin_router.patch("/tasks/{task_id}/downloads/{download_id}")
def update_task_download(
    task_id: int,
    download_id: int,
    body: TaskDownloadUpdate,
    db: Session = Depends(get_db),
):
    download = _task_download_or_404(task_id, download_id, db)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(download, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(download)
    return {"download": _serialize_task_download(download)}


@admin_router.post("/tasks/{task_id}/downloads/{download_id}/file")
async def upload_task_download(
    task_id: int,
    download_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    download = _task_download_or_404(task_id, download_id, db)
    return {"download": await _save_task_download_file(download, file, db)}


@admin_router.delete("/tasks/{task_id}/downloads/{download_id}")
def delete_task_download(
    task_id: int,
    download_id: int,
    db: Session = Depends(get_db),
):
    download = _task_download_or_404(task_id, download_id, db)
    path = TASK_DOWNLOAD_DIR / download.stored_filename if download.stored_filename else None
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
    status: Literal["all", "not_started", "in_progress", "closed"] = "all",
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
        and (
            not query
            or query in " ".join(str(value or "") for value in (
                task["task"], task["sr_id"], task["client_details"], task["remarks"],
                task["user_name"], task["user_email"], task["task_date"],
            )).casefold()
        )
    ]

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Daily Tasks"
    worksheet.append(["Task Name", "Validation ID", "User", "Email", "Client Details", "Remarks", "Status", "Assigned Date"])
    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="078F78")
        cell.alignment = Alignment(vertical="center")

    def safe_cell(value: object) -> object:
        if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
            return f"'{value}"
        return value

    for task in tasks:
        worksheet.append([safe_cell(value) for value in [
            task["task"], task["sr_id"], task["user_name"], task["user_email"],
            task["client_details"], task["remarks"],
            {
                "closed": "Completed",
                "in_progress": "WIP",
                "not_started": "Not Started",
            }.get(task["status"], task["status"]),
            task["task_date"],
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
    user = _task_user(db, body.user_id)
    workbook = _active_workbook(db)
    task = DailyTask(
        user_id=user.id,
        checklist_workbook_id=workbook.id if workbook else None,
        is_allotted=True,
        **body.model_dump(exclude={"user_id"}),
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return _serialize_task(task, user, db)


@admin_router.patch("/{task_id}")
def admin_update_daily_task(task_id: int, body: AdminDailyTaskUpdate, db: Session = Depends(get_db)):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    user = _task_user(db, body.user_id) if body.user_id is not None else db.get(TicketingUser, task.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Task owner not found")
    task.user_id = user.id
    _apply_updates(task, body.model_dump(exclude_unset=True, exclude={"user_id"}))
    db.commit()
    db.refresh(task)
    return _serialize_task(task, user, db)


@admin_router.delete("/{task_id}")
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
    db.delete(task)
    db.commit()
    for path in document_paths + download_paths:
        try:
            path.unlink(missing_ok=True)
        except OSError as error:
            raise HTTPException(
                status_code=500,
                detail="Task was deleted but one or more checklist files could not be removed",
            ) from error
    return {"message": "Daily task deleted"}
