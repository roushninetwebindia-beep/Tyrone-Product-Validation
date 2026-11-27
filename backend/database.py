"""
database.py — SQLAlchemy engine, session factory, and Base for all models.
Connects to MySQL database for production use.
"""
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from db_config import build_sqlalchemy_database_url

DATABASE_URL = build_sqlalchemy_database_url()

engine = create_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,  # Verify connections before using them
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


# Dependency injected into every route that needs a DB session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_product_image_url_column():
    """Add optional products image columns for existing MySQL databases."""
    from sqlalchemy import text
    
    if engine.dialect.name != "mysql":
        return

    with engine.begin() as conn:
        # Get existing columns
        result = conn.exec_driver_sql(
            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='products' AND TABLE_SCHEMA=DATABASE()"
        ).fetchall()
        column_names = {row[0] for row in result}
        
        # Add missing image columns
        for column_name in ["image_url", "side_image_url", "top_image_url", "internal_image_url", "io_image_url"]:
            if column_name not in column_names:
                conn.exec_driver_sql(f"ALTER TABLE products ADD COLUMN {column_name} VARCHAR(500)")


def ensure_download_visibility_column():
    """Add download visibility flag for existing MySQL databases."""
    if engine.dialect.name != "mysql":
        return

    with engine.begin() as conn:
        result = conn.exec_driver_sql(
            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='downloads' AND TABLE_SCHEMA=DATABASE()"
        ).fetchall()
        column_names = {row[0] for row in result}

        if "is_visible" not in column_names:
            conn.exec_driver_sql("ALTER TABLE downloads ADD COLUMN is_visible BOOLEAN NOT NULL DEFAULT TRUE")


def ensure_product_overview_visibility_column():
    """Add the overview visibility flag without hiding existing overview content."""
    column_names = {column["name"] for column in inspect(engine).get_columns("products")}
    if "show_overview" in column_names:
        return

    with engine.begin() as conn:
        conn.exec_driver_sql(
            "ALTER TABLE products ADD COLUMN show_overview BOOLEAN NOT NULL DEFAULT TRUE"
        )


def ensure_ticketing_user_role_column():
    """Add the role field to ticketing accounts created by earlier versions."""
    if "ticketing_users" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("ticketing_users")}
    if "role" in column_names:
        return

    with engine.begin() as conn:
        conn.exec_driver_sql(
            "ALTER TABLE ticketing_users ADD COLUMN role VARCHAR(30) NOT NULL DEFAULT 'engineer'"
        )


def ensure_ticketing_workspace_ticket_columns():
    """Add ticket details to workspaces created before admin ticket management."""
    if "ticketing_workspaces" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("ticketing_workspaces")}
    with engine.begin() as conn:
        if "description" not in column_names:
            conn.exec_driver_sql("ALTER TABLE ticketing_workspaces ADD COLUMN description TEXT NULL")
        if "created_at" not in column_names:
            conn.exec_driver_sql(
                "ALTER TABLE ticketing_workspaces ADD COLUMN created_at DATETIME NULL"
            )
            conn.exec_driver_sql(
                "UPDATE ticketing_workspaces SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"
            )


def ensure_daily_task_checklist_column():
    """Attach existing daily tasks to the currently shared workbook when one exists."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    if "checklist_workbook_id" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql("ALTER TABLE daily_tasks ADD COLUMN checklist_workbook_id INTEGER NULL")


def ensure_daily_task_allotted_column():
    """Mark tasks assigned by admins separately from daily tasks entered by users."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    if "is_allotted" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "ALTER TABLE daily_tasks ADD COLUMN is_allotted BOOLEAN NOT NULL DEFAULT FALSE"
            )


def ensure_daily_task_validation_check_column():
    """Add the optional validation checklist reference to existing daily tasks."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    if "validation_check_id" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "ALTER TABLE daily_tasks ADD COLUMN validation_check_id INTEGER NULL"
            )


def ensure_daily_task_priority_column():
    """Add a default priority to existing daily tasks."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    if "priority" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "ALTER TABLE daily_tasks ADD COLUMN priority VARCHAR(20) NOT NULL DEFAULT 'medium'"
            )


def ensure_daily_task_escalated_column():
    """Track whether a task has been escalated by an assignee."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    if "is_escalated" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "ALTER TABLE daily_tasks ADD COLUMN is_escalated BOOLEAN NOT NULL DEFAULT FALSE"
            )


def ensure_daily_task_mail_subject_and_work_description_columns():
    """Add mail subject and work-description fields to existing task tables."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    with engine.begin() as conn:
        if "mail_subject" not in column_names:
            conn.exec_driver_sql("ALTER TABLE daily_tasks ADD COLUMN mail_subject TEXT NULL")
            conn.exec_driver_sql(
                "UPDATE daily_tasks SET mail_subject = client_details WHERE mail_subject IS NULL"
            )
        if "work_description" not in column_names:
            conn.exec_driver_sql("ALTER TABLE daily_tasks ADD COLUMN work_description TEXT NULL")


def ensure_validation_check_external_id_column():
    """Store the Validation ID imported from the validation workbook."""
    if "validation_checks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("validation_checks")}
    if "validation_id" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql("ALTER TABLE validation_checks ADD COLUMN validation_id VARCHAR(150) NULL")


def ensure_daily_task_critical_incident_column():
    """Mark existing daily tasks as non-critical by default."""
    if "daily_tasks" not in inspect(engine).get_table_names():
        return

    column_names = {column["name"] for column in inspect(engine).get_columns("daily_tasks")}
    if "is_critical_incident" not in column_names:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "ALTER TABLE daily_tasks ADD COLUMN is_critical_incident BOOLEAN NOT NULL DEFAULT FALSE"
            )


def ensure_daily_task_checklist_process_columns():
    """Add process notes to existing shared and task-private checklist progress."""
    tables = set(inspect(engine).get_table_names())
    for table_name in ("daily_task_checklist_progress", "daily_task_custom_checklist_items"):
        if table_name not in tables:
            continue
        column_names = {column["name"] for column in inspect(engine).get_columns(table_name)}
        if "process" not in column_names:
            with engine.begin() as conn:
                conn.exec_driver_sql(f"ALTER TABLE {table_name} ADD COLUMN process TEXT NULL")


def ensure_daily_task_activity_log_retention():
    """Keep task activity entries when a task is deleted."""
    table_name = "daily_task_activity_logs"
    if engine.dialect.name != "mysql" or table_name not in inspect(engine).get_table_names():
        return

    activity_foreign_keys = [
        foreign_key
        for foreign_key in inspect(engine).get_foreign_keys(table_name)
        if foreign_key.get("referred_table") == "daily_tasks"
        and foreign_key.get("constrained_columns") == ["task_id"]
    ]
    if not activity_foreign_keys:
        return

    with engine.begin() as conn:
        for foreign_key in activity_foreign_keys:
            name = foreign_key.get("name")
            if name:
                escaped_name = name.replace("`", "``")
                conn.exec_driver_sql(
                    f"ALTER TABLE {table_name} DROP FOREIGN KEY `{escaped_name}`"
                )
