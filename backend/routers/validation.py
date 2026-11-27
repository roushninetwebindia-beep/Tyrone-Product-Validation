from __future__ import annotations

from datetime import date, datetime
from io import BytesIO
import re
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from openpyxl import load_workbook
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from auth import require_admin_auth, require_ticketing_auth
from database import get_db
from models import TicketingUser, TicketingWorkspace, ValidationCheck, ValidationResult
from validation_matching import check_matches_product

router = APIRouter(prefix="/validation", tags=["Validation"], dependencies=[Depends(require_ticketing_auth)])
admin_router = APIRouter(
    prefix="/admin/validation",
    tags=["Validation Admin"],
    dependencies=[Depends(require_admin_auth)],
)

RESULTS = {"Pass", "Fail", "Pending"}
MAX_WORKBOOK_BYTES = 10 * 1024 * 1024


class ValidationUpdate(BaseModel):
    is_done: bool | None = None
    result: Literal["Pass", "Fail", "Pending"] | None = None
    validation_date: str | None = Field(default=None, max_length=50)
    platform_model: str | None = Field(default=None, max_length=200)
    remarks: str | None = None


class ValidationCreate(BaseModel):
    validation_id: str | None = Field(default=None, max_length=150)
    sheet_name: str = Field(min_length=1, max_length=100)
    category: str = Field(default="", max_length=150)
    subcategory: str = Field(default="", max_length=150)
    test_item: str = Field(min_length=1, max_length=250)
    description: str = ""
    is_done: bool = False
    result: Literal["Pass", "Fail", "Pending"] = "Pending"
    engineer: str | None = Field(default=None, max_length=150)
    validation_date: str | None = Field(default=None, max_length=50)
    platform_model: str | None = Field(default=None, max_length=200)
    remarks: str | None = None
    sort_order: int = 0


class ValidationAdminUpdate(ValidationCreate):
    sheet_name: str | None = Field(default=None, max_length=100)
    test_item: str | None = Field(default=None, max_length=250)


def _serialize(check: ValidationCheck) -> dict[str, object]:
    return {
        "id": check.id,
        "validation_id": check.validation_id,
        "sheet_name": check.sheet_name,
        "category": check.category,
        "subcategory": check.subcategory,
        "test_item": check.test_item,
        "description": check.description,
        "is_done": check.is_done,
        "result": check.result,
        "engineer": check.engineer,
        "validation_date": check.validation_date,
        "platform_model": check.platform_model,
        "remarks": check.remarks,
        "sort_order": check.sort_order,
    }


def _checks(db: Session) -> list[ValidationCheck]:
    return db.query(ValidationCheck).order_by(ValidationCheck.id).all()


def _parse_date(value: object) -> str | None:
    if value is None or value == "":
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value).strip() or None


def _parse_validation_id(value: object, number_format: str = "") -> str | None:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) and float(value).is_integer():
        number = str(int(value))
        zero_format = number_format.split(";")[0]
        return number.zfill(len(zero_format)) if re.fullmatch(r"0+", zero_format) else number
    return str(value).strip() or None


def _parse_done(value: object) -> bool:
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in {"1", "true", "yes", "done", "x", "✓"}


def _parse_result(value: object) -> str:
    text = str(value or "Pending").strip().title()
    return text if text in RESULTS else "Pending"


def _workbook_checks(contents: bytes) -> list[dict[str, object]]:
    try:
        workbook = load_workbook(BytesIO(contents), data_only=True, read_only=True)
    except Exception as error:
        raise HTTPException(status_code=400, detail="The uploaded file is not a readable Excel workbook") from error

    checks: list[dict[str, object]] = []
    ignored_sheets = {"Lists", "Overview", "Coverage", "Dashboard"}
    try:
        for sheet in workbook.worksheets:
            if sheet.title in ignored_sheets:
                continue

            header_row = next(
                (
                    row_number
                    for row_number, row in enumerate(sheet.iter_rows(min_col=1, max_col=3, values_only=True), 1)
                    if len(row) > 2 and str(row[2] or "").strip().lower() == "test item"
                ),
                None,
            )
            if header_row is None:
                continue

            header_width = max(10, min(sheet.max_column, 30))
            headers = next(sheet.iter_rows(
                min_row=header_row,
                max_row=header_row,
                min_col=1,
                max_col=header_width,
                values_only=True,
            ))
            normalized_headers = [
                "".join(character for character in str(value or "").lower() if character.isalnum())
                for value in headers
            ]
            validation_id_column = next(
                (index for index, value in enumerate(normalized_headers) if value == "srid"),
                None,
            )
            if validation_id_column is None:
                validation_id_column = next(
                    (index for index, value in enumerate(normalized_headers) if value == "validationid"),
                    None,
                )
            if validation_id_column is None:
                validation_id_column = next(
                    (index for index, value in enumerate(normalized_headers) if value in {"sridvalidationid", "validationidsrid"}),
                    None,
                )

            for row_number, row in enumerate(
                sheet.iter_rows(min_row=header_row + 1, min_col=1, max_col=header_width),
                header_row + 1,
            ):
                cells = [cell.value for cell in row] + [None] * (header_width - len(row))
                test_item = str(cells[2] or "").strip()
                if not test_item:
                    continue

                checks.append({
                    "validation_id": _parse_validation_id(
                        cells[validation_id_column],
                        row[validation_id_column].number_format,
                    ) if validation_id_column is not None else None,
                    "sheet_name": sheet.title,
                    "category": str(cells[0] or "").strip(),
                    "subcategory": str(cells[1] or "").strip(),
                    "test_item": test_item,
                    "description": str(cells[3] or "").strip(),
                    "is_done": _parse_done(cells[4]),
                    "result": _parse_result(cells[5]),
                    "engineer": str(cells[6]).strip() if cells[6] is not None else None,
                    "validation_date": _parse_date(cells[7]),
                    "platform_model": str(cells[8]).strip() if cells[8] is not None else None,
                    "remarks": str(cells[9]).strip() if cells[9] is not None else None,
                    "sort_order": row_number,
                })
    finally:
        workbook.close()

    if not checks:
        raise HTTPException(status_code=400, detail="No validation checklist rows were found in the workbook")
    return checks


def _ticketing_user(user_id: int, db: Session) -> TicketingUser:
    user = db.query(TicketingUser).filter(TicketingUser.id == user_id, TicketingUser.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=401, detail="Active ticketing account required")
    return user


def _workspace_for_user(workspace_id: int, user: TicketingUser, db: Session) -> TicketingWorkspace:
    query = db.query(TicketingWorkspace).filter(TicketingWorkspace.id == workspace_id)
    if user.role != "ticket_admin":
        query = query.filter(TicketingWorkspace.user_id == user.id)
    workspace = query.first()
    if not workspace:
        raise HTTPException(status_code=404, detail="Validation workspace not found")
    return workspace


@router.get("/workspaces")
def list_validation_workspaces(
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _ticketing_user(user_id, db)
    query = db.query(TicketingWorkspace).join(TicketingWorkspace.product)
    if user.role != "ticket_admin":
        query = query.filter(TicketingWorkspace.user_id == user.id)
    workspaces = query.order_by(TicketingWorkspace.id).all()
    return {
        "workspaces": [
            {
                "id": workspace.product_id,
                "workspace_id": workspace.id,
                "title": workspace.product.title,
                "model": workspace.product.model.strip(),
                "category": workspace.product.category,
                "engineer": workspace.user.display_name,
                "description": workspace.description or "",
                "checklist_count": sum(
                    check_matches_product(check, workspace.product)
                    for check in _checks(db)
                ),
            }
            for workspace in workspaces
        ]
    }


@router.get("/workspaces/{workspace_id}/checks")
def list_workspace_checks(
    workspace_id: int,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _ticketing_user(user_id, db)
    workspace = _workspace_for_user(workspace_id, user, db)
    results = {
        result.check_id: result
        for result in db.query(ValidationResult).filter(ValidationResult.workspace_id == workspace.id).all()
    }
    checks = []
    for check in _checks(db):
        if not check_matches_product(check, workspace.product):
            continue
        result = results.get(check.id)
        checks.append({
            **_serialize(check),
            "is_done": result.is_done if result else False,
            "result": result.result if result else "Pending",
            "engineer": result.updated_by if result else workspace.user.display_name,
            "validation_date": result.validation_date if result else None,
            "platform_model": result.platform_model if result else workspace.product.model,
            "remarks": result.remarks if result else None,
        })
    return {"checks": checks}


@router.patch("/workspaces/{workspace_id}/checks/{check_id}")
def update_validation_result(
    workspace_id: int,
    check_id: int,
    body: ValidationUpdate,
    user_id: int = Depends(require_ticketing_auth),
    db: Session = Depends(get_db),
):
    user = _ticketing_user(user_id, db)
    workspace = _workspace_for_user(workspace_id, user, db)
    check = db.query(ValidationCheck).filter(ValidationCheck.id == check_id).first()
    if not check:
        raise HTTPException(status_code=404, detail="Validation check not found")

    result = db.query(ValidationResult).filter(
        ValidationResult.workspace_id == workspace.id,
        ValidationResult.check_id == check.id,
    ).first()
    if not result:
        result = ValidationResult(
            workspace_id=workspace.id,
            check_id=check.id,
            updated_by=user.display_name,
            platform_model=workspace.product.model,
        )
        db.add(result)

    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(result, field, value)
    result.updated_by = user.display_name
    result.platform_model = workspace.product.model
    db.commit()
    db.refresh(check)
    db.refresh(result)
    return {
        **_serialize(check),
        "is_done": result.is_done,
        "result": result.result,
        "engineer": result.updated_by,
        "validation_date": result.validation_date,
        "platform_model": result.platform_model,
        "remarks": result.remarks,
    }


@admin_router.get("")
def admin_list_validation_checks(db: Session = Depends(get_db)):
    results_by_workspace_check: dict[tuple[int, int], ValidationResult] = {}
    results = (
        db.query(ValidationResult)
        .join(TicketingWorkspace, ValidationResult.workspace_id == TicketingWorkspace.id)
        .all()
    )
    for result in results:
        results_by_workspace_check[(result.workspace_id, result.check_id)] = result

    workspaces = db.query(TicketingWorkspace).order_by(TicketingWorkspace.created_at.desc()).all()
    checks = _checks(db)
    results_by_check: dict[int, list[dict[str, object]]] = {}
    for workspace in workspaces:
        for check in checks:
            if not check_matches_product(check, workspace.product):
                continue
            result = results_by_workspace_check.get((workspace.id, check.id))
            results_by_check.setdefault(check.id, []).append({
                "id": result.id if result else None,
                "workspace_id": workspace.id,
                "engineer": (result.updated_by if result else None) or workspace.user.display_name,
                "email": workspace.user.email,
                "model": (result.platform_model if result else None) or workspace.product.model,
                "product_title": workspace.product.title,
                "category": workspace.product.category,
                "result": result.result if result else "Pending",
                "is_done": result.is_done if result else False,
                "is_submitted": result is not None,
                "validation_date": result.validation_date if result else None,
                "remarks": result.remarks if result else None,
            })

    return {
        "checks": [
            {
                **_serialize(check),
                "workspace_results": results_by_check.get(check.id, []),
            }
            for check in _checks(db)
        ]
    }


@admin_router.get("/activities/export")
def admin_export_validation_activities(
    status: Literal["all", "in_progress", "closed", "not_started"] = "all",
    sheet_name: str | None = None,
    search: str = "",
    db: Session = Depends(get_db),
):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    query = search.strip().casefold()
    rows: list[tuple[dict[str, object], dict[str, object], str]] = []
    for check_data in admin_list_validation_checks(db)["checks"]:
        if sheet_name and check_data["sheet_name"] != sheet_name:
            continue
        for submission in check_data["workspace_results"]:
            row_status = (
                "closed" if submission["is_done"]
                else "in_progress" if submission["is_submitted"]
                else "not_started"
            )
            if status != "all" and status != row_status:
                continue
            searchable = " ".join(str(value or "") for value in (
                check_data["sheet_name"], check_data["category"], check_data["test_item"],
                check_data["description"],
                submission["engineer"], submission["email"], submission["model"],
                submission["workspace_id"],
                submission["product_title"], submission["category"], submission["result"],
                submission["validation_date"], submission["remarks"],
            )).casefold()
            if query and query not in searchable:
                continue
            rows.append((check_data, submission, row_status))

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Validation Activities"
    headers = [
        "Task", "Worksheet", "Category", "Description", "Ticket ID", "User",
        "Email", "Product", "Product category", "Status", "Result", "Date", "Remarks",
    ]
    worksheet.append(headers)
    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="078F78")
        cell.alignment = Alignment(vertical="center")

    labels = {"closed": "Closed", "in_progress": "In progress", "not_started": "Not started"}

    def safe_cell(value: object) -> object:
        if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
            return f"'{value}"
        return value

    for check, submission, row_status in rows:
        worksheet.append([safe_cell(value) for value in [
            check["test_item"],
            check["sheet_name"],
            check["category"],
            check["description"],
            f"#{submission['workspace_id']}",
            submission["engineer"],
            submission["email"],
            submission["product_title"],
            submission["category"],
            labels[row_status],
            submission["result"],
            submission["validation_date"],
            submission["remarks"],
        ]])
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = worksheet.dimensions
    for column_cells in worksheet.columns:
        column_letter = column_cells[0].column_letter
        worksheet.column_dimensions[column_letter].width = min(
            max(max(len(str(cell.value or "")) for cell in column_cells) + 2, 12),
            48,
        )
    output = BytesIO()
    workbook.save(output)
    workbook.close()
    return Response(
        content=output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="validation-activities.xlsx"'},
    )


def _serialize_activity(result: ValidationResult) -> dict[str, object]:
    workspace = result.workspace
    check = result.check
    product = workspace.product
    return {
        "id": result.id,
        "workspace_id": workspace.id,
        "ticket_id": workspace.id,
        "user_id": workspace.user_id,
        "engineer": result.updated_by or workspace.user.display_name,
        "email": workspace.user.email,
        "product_title": product.title,
        "model": result.platform_model or product.model.strip(),
        "category": product.category,
        "check_id": check.id,
        "sheet_name": check.sheet_name,
        "test_item": check.test_item,
        "description": check.description,
        "is_done": result.is_done,
        "is_submitted": True,
        "result": result.result,
        "validation_date": result.validation_date,
        "platform_model": result.platform_model or product.model,
        "remarks": result.remarks,
    }


class AdminActivityCreate(BaseModel):
    workspace_id: int
    check_id: int
    is_done: bool = False
    result: Literal["Pass", "Fail", "Pending"] = "Pending"
    validation_date: str | None = Field(default=None, max_length=50)
    platform_model: str | None = Field(default=None, max_length=200)
    remarks: str | None = None


@admin_router.post("/activities")
def admin_create_validation_activity(body: AdminActivityCreate, db: Session = Depends(get_db)):
    workspace = db.query(TicketingWorkspace).filter(TicketingWorkspace.id == body.workspace_id).first()
    if not workspace:
        raise HTTPException(status_code=404, detail="Validation workspace not found")
    check = db.query(ValidationCheck).filter(ValidationCheck.id == body.check_id).first()
    if not check or not check_matches_product(check, workspace.product):
        raise HTTPException(status_code=404, detail="Checklist item not found for this motherboard")

    result = db.query(ValidationResult).filter(
        ValidationResult.workspace_id == workspace.id,
        ValidationResult.check_id == check.id,
    ).first()
    if not result:
        result = ValidationResult(
            workspace_id=workspace.id,
            check_id=check.id,
            updated_by=workspace.user.display_name,
            platform_model=workspace.product.model,
        )
        db.add(result)

    for field, value in body.model_dump(exclude={"workspace_id", "check_id"}, exclude_unset=True).items():
        setattr(result, field, value)
    db.commit()
    db.refresh(result)
    return _serialize_activity(result)


@admin_router.patch("/activities/{activity_id}")
def admin_update_validation_activity(
    activity_id: int,
    body: ValidationUpdate,
    db: Session = Depends(get_db),
):
    activity = db.query(ValidationResult).filter(ValidationResult.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="User activity not found")

    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(activity, field, value)
    db.commit()
    db.refresh(activity)
    return _serialize_activity(activity)


@admin_router.delete("/activities/{activity_id}")
def admin_delete_validation_activity(activity_id: int, db: Session = Depends(get_db)):
    activity = db.query(ValidationResult).filter(ValidationResult.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="User activity not found")
    db.delete(activity)
    db.commit()
    return {"message": "User activity deleted"}


@admin_router.post("/import")
async def import_validation_workbook(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="Upload an .xlsx workbook")

    contents = await file.read(MAX_WORKBOOK_BYTES + 1)
    if len(contents) > MAX_WORKBOOK_BYTES:
        raise HTTPException(status_code=413, detail="Workbook must be smaller than 10 MB")

    imported_checks = _workbook_checks(contents)
    try:
        db.query(ValidationResult).delete(synchronize_session=False)
        db.query(ValidationCheck).delete(synchronize_session=False)
        db.add_all(ValidationCheck(**check) for check in imported_checks)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "imported": len(imported_checks),
        "sheets": sorted({str(check["sheet_name"]) for check in imported_checks}),
    }


@admin_router.post("", status_code=201)
def admin_create_validation_check(body: ValidationCreate, db: Session = Depends(get_db)):
    check = ValidationCheck(**body.model_dump())
    db.add(check)
    db.commit()
    db.refresh(check)
    return _serialize(check)


@admin_router.patch("/{check_id}")
def admin_update_validation_check(
    check_id: int,
    body: ValidationAdminUpdate,
    db: Session = Depends(get_db),
):
    check = db.query(ValidationCheck).filter(ValidationCheck.id == check_id).first()
    if not check:
        raise HTTPException(status_code=404, detail="Validation check not found")

    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(check, field, value)
    db.commit()
    db.refresh(check)
    return _serialize(check)


@admin_router.delete("/{check_id}")
def admin_delete_validation_check(
    check_id: int,
    db: Session = Depends(get_db),
):
    check = db.query(ValidationCheck).filter(ValidationCheck.id == check_id).first()
    if not check:
        raise HTTPException(status_code=404, detail="Validation check not found")
    db.query(ValidationResult).filter(ValidationResult.check_id == check.id).delete(synchronize_session=False)
    db.delete(check)
    db.commit()
    return {"message": "Validation check deleted"}