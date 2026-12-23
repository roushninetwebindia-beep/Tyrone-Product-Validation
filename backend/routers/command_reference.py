from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from auth import require_admin_auth, require_ticketing_auth, revoke_ticketing_tokens
from database import get_db
from models import CommandReferenceColumn, CommandReferenceRow, TicketingUser

user_router = APIRouter(
    prefix="/command-reference",
    tags=["Command Reference"],
    dependencies=[Depends(require_ticketing_auth)],
)
admin_router = APIRouter(
    prefix="/admin/command-reference",
    tags=["Command Reference Admin"],
    dependencies=[Depends(require_admin_auth)],
)

BASE_COLUMN_KEYS = {
    "commandId",
    "area",
    "validationPurpose",
    "tool",
    "method",
    "command",
    "expectedResult",
    "riskLevel",
    "safetyNotes",
}
BASE_COLUMN_LABELS = {
    "command id",
    "area",
    "validation purpose",
    "tool",
    "method",
    "command / endpoint",
    "expected result",
    "risk level",
    "preconditions / safety notes",
}


class CommandReferenceColumnCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def require_nonblank_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Column name is required")
        return value


class CommandReferenceRowCreate(BaseModel):
    values: dict[str, Annotated[str, Field(max_length=10000)]] = Field(default_factory=dict)

    @field_validator("values")
    @classmethod
    def trim_values(cls, value: dict[str, str]) -> dict[str, str]:
        return {key.strip(): cell.strip() for key, cell in value.items() if key.strip()}


def _require_active_user(user_id: int, db: Session) -> None:
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id).first()
    if not user or not user.is_active:
        revoke_ticketing_tokens(user_id)
        raise HTTPException(status_code=401, detail="Invalid or expired session")


def _serialize_reference(db: Session) -> dict[str, object]:
    columns = db.query(CommandReferenceColumn).order_by(
        CommandReferenceColumn.sort_order,
        CommandReferenceColumn.id,
    ).all()
    rows = db.query(CommandReferenceRow).order_by(CommandReferenceRow.id).all()
    return {
        "columns": [{"id": column.id, "name": column.name} for column in columns],
        "rows": [{"id": row.id, "values": row.values} for row in rows],
    }


def _add_column(body: CommandReferenceColumnCreate, db: Session) -> dict[str, object]:
    existing_columns = db.query(CommandReferenceColumn).all()
    if body.name.casefold() in BASE_COLUMN_KEYS | BASE_COLUMN_LABELS or any(
        column.name.casefold() == body.name.casefold() for column in existing_columns
    ):
        raise HTTPException(status_code=409, detail="A command-reference column with this name already exists")

    column = CommandReferenceColumn(name=body.name, sort_order=len(existing_columns))
    db.add(column)
    db.commit()
    db.refresh(column)
    return {"id": column.id, "name": column.name}


def _add_row(body: CommandReferenceRowCreate, db: Session) -> dict[str, object]:
    known_columns = BASE_COLUMN_KEYS | {
        column.name for column in db.query(CommandReferenceColumn).all()
    }
    unknown_columns = set(body.values) - known_columns
    if unknown_columns:
        raise HTTPException(
            status_code=422,
            detail=f"Unknown command-reference column: {sorted(unknown_columns)[0]}",
        )

    row = CommandReferenceRow(values=body.values)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "values": row.values}


def _update_row(row_id: int, body: CommandReferenceRowCreate, db: Session) -> dict[str, object]:
    row = db.query(CommandReferenceRow).filter(CommandReferenceRow.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Command-reference row not found")

    known_columns = BASE_COLUMN_KEYS | {
        column.name for column in db.query(CommandReferenceColumn).all()
    }
    unknown_columns = set(body.values) - known_columns
    if unknown_columns:
        raise HTTPException(
            status_code=422,
            detail=f"Unknown command-reference column: {sorted(unknown_columns)[0]}",
        )

    row.values = {**row.values, **body.values}
    db.commit()
    db.refresh(row)
    return {"id": row.id, "values": row.values}


@user_router.get("")
def get_user_command_reference(
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    _require_active_user(user_id, db)
    return _serialize_reference(db)


@user_router.post("/columns", status_code=201)
def add_user_command_reference_column(
    body: CommandReferenceColumnCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    _require_active_user(user_id, db)
    return _add_column(body, db)


@user_router.post("/rows", status_code=201)
def add_user_command_reference_row(
    body: CommandReferenceRowCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    _require_active_user(user_id, db)
    return _add_row(body, db)


@user_router.patch("/rows/{row_id}")
def update_user_command_reference_row(
    row_id: int,
    body: CommandReferenceRowCreate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    _require_active_user(user_id, db)
    return _update_row(row_id, body, db)


@admin_router.get("")
def get_admin_command_reference(db: Session = Depends(get_db)):
    return _serialize_reference(db)


@admin_router.post("/columns", status_code=201)
def add_admin_command_reference_column(
    body: CommandReferenceColumnCreate,
    db: Session = Depends(get_db),
):
    return _add_column(body, db)


@admin_router.post("/rows", status_code=201)
def add_admin_command_reference_row(
    body: CommandReferenceRowCreate,
    db: Session = Depends(get_db),
):
    return _add_row(body, db)


@admin_router.patch("/rows/{row_id}")
def update_admin_command_reference_row(
    row_id: int,
    body: CommandReferenceRowCreate,
    db: Session = Depends(get_db),
):
    return _update_row(row_id, body, db)
