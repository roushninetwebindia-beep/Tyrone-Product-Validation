from __future__ import annotations

from datetime import date
from io import BytesIO
from typing import Literal
from zipfile import BadZipFile

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from auth import require_admin_auth, require_ticketing_auth
from database import get_db
from models import (
    DailyTask,
    DailyTaskChecklistItem,
    DailyTaskChecklistProgress,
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

TaskStatus = Literal["in_progress", "closed"]
MAX_WORKBOOK_BYTES = 10 * 1024 * 1024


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
    is_done: bool
    result: Literal["Pass", "Fail", "Pending"]
    remarks: str | None = Field(default=None, max_length=10000)


def _serialize_task(task: DailyTask, user: TicketingUser, db: Session) -> dict[str, object]:
    workbook_id = task.checklist_workbook_id
    if workbook_id is None:
        workbook = db.query(DailyTaskWorkbook).filter(DailyTaskWorkbook.is_active.is_(True)).first()
        workbook_id = workbook.id if workbook else None
    total_items = db.query(DailyTaskChecklistItem).filter(
        DailyTaskChecklistItem.workbook_id == workbook_id
    ).count() if workbook_id else 0
    completed_items = db.query(DailyTaskChecklistProgress).join(
        DailyTaskChecklistItem,
        DailyTaskChecklistProgress.checklist_item_id == DailyTaskChecklistItem.id,
    ).filter(
        DailyTaskChecklistProgress.task_id == task.id,
        DailyTaskChecklistItem.workbook_id == workbook_id,
        DailyTaskChecklistProgress.is_done.is_(True),
    ).count() if workbook_id else 0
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
        "result": progress.result if progress else "Pending",
        "remarks": progress.remarks if progress else "",
        "updated_at": progress.updated_at.isoformat() if progress else None,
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
    return {
        "workbook": {"id": workbook.id, "filename": workbook.filename, "uploaded_at": workbook.uploaded_at.isoformat()},
        "task": {
            "id": task.id,
            "task": task.task,
            "sr_id": task.sr_id,
            "status": task.status,
            "user_id": task.user_id,
        },
        "items": [_serialize_checklist_item(item, progress.get(item.id)) for item in items],
    }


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
    progress.is_done = body.is_done
    progress.result = body.result
    progress.remarks = body.remarks.strip() if body.remarks and body.remarks.strip() else None
    db.flush()
    db.commit()
    db.refresh(task)
    db.refresh(progress)
    return {
        "item": _serialize_checklist_item(item, progress),
        "task": _serialize_task(task, user, db),
    }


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
        db.commit()
        db.refresh(workbook)
    except Exception:
        db.rollback()
        raise
    return _serialize_workbook(workbook, db)


@admin_router.get("/tasks/{task_id}/checklist")
def get_task_checklist_for_admin(task_id: int, db: Session = Depends(get_db)):
    task = db.query(DailyTask).filter(DailyTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Daily task not found")
    user = db.get(TicketingUser, task.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Task owner not found")
    workbook = _workbook_for_task(task, db)
    return _task_checklist(task, workbook, db)


@admin_router.get("/export")
def export_daily_tasks(
    status: Literal["all", "in_progress", "closed"] = "all",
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
    worksheet.append(["Task", "SR-ID", "User", "Email", "Client Details", "Remarks", "Status", "Date"])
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
            "Closed" if task["status"] == "closed" else "In Progress", task["task_date"],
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
    db.delete(task)
    db.commit()
    return {"message": "Daily task deleted"}
