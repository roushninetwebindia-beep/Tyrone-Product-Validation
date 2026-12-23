"""
main.py — FastAPI application entry point.

Run dev server:
    uvicorn main:app --reload --port 9801

Interactive docs:
    http://localhost:9801/docs
    http://localhost:9801/redoc
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app_config import get_frontend_origin_regex, get_frontend_origins
from auth import ensure_admin_user
from database import (
    engine,
    ensure_download_visibility_column,
    ensure_daily_task_checklist_column,
    ensure_daily_task_allotted_column,
    ensure_daily_task_validation_check_column,
    ensure_daily_task_priority_column,
    ensure_daily_task_escalated_column,
    ensure_daily_task_mail_subject_and_work_description_columns,
    ensure_validation_check_external_id_column,
    ensure_daily_task_critical_incident_column,
    ensure_daily_task_checklist_process_columns,
    ensure_daily_task_activity_log_retention,
    ensure_product_image_url_column,
    ensure_product_overview_visibility_column,
    ensure_ticketing_user_role_column,
    ensure_ticketing_workspace_ticket_columns,
)
from models import Base
from routers import products, specifications, admin, auth, daily_tasks, ticketing, command_reference
from sqlalchemy.orm import Session

# Auto-create tables on startup (idempotent)
Base.metadata.create_all(bind=engine)
ensure_product_image_url_column()
ensure_download_visibility_column()
ensure_product_overview_visibility_column()
ensure_ticketing_user_role_column()
ensure_ticketing_workspace_ticket_columns()
ensure_daily_task_checklist_column()
ensure_daily_task_allotted_column()
ensure_daily_task_validation_check_column()
ensure_daily_task_priority_column()
ensure_daily_task_escalated_column()
ensure_daily_task_mail_subject_and_work_description_columns()
ensure_validation_check_external_id_column()
ensure_daily_task_critical_incident_column()
ensure_daily_task_checklist_process_columns()
ensure_daily_task_activity_log_retention()
with Session(engine) as db:
    ensure_admin_user(db)

app = FastAPI(
    title="Tyrone Server Products API",
    description=(
        "REST API for the Tyrone server products catalogue. "
        "Serves data for the Products listing page and the Specifications detail page."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_frontend_origins(),
    allow_origin_regex=get_frontend_origin_regex(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(products.router)
app.include_router(specifications.router)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(ticketing.admin_router)
app.include_router(ticketing.auth_router)
app.include_router(command_reference.user_router)
app.include_router(command_reference.admin_router)
app.include_router(daily_tasks.user_router)
app.include_router(daily_tasks.admin_router)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


@app.get("/", tags=["Health"])
def root():
    return {"status": "ok", "message": "Tyrone Products API is running"}


@app.get("/health", tags=["Health"])
def health():
    return {"status": "healthy"}
