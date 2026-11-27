"""
models.py — SQLAlchemy ORM models that mirror the mock data from the frontend.

Tables
------
products            — product card data (Products page)
product_specs       — key spec chips shown on the card (many per product)
specification_tabs  — the four tabs on the Specifications page
spec_sections       — spec category sections within a tab (e.g. "Processor", "Memory")
spec_rows           — individual label/value rows within a section
parts               — parts list for a product
downloads           — firmware / document downloads for a product
"""

from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


# ---------------------------------------------------------------------------
# Admin users
# ---------------------------------------------------------------------------

class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class TicketingUser(Base):
    __tablename__ = "ticketing_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    display_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(30), nullable=False, default="engineer")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )
    workspaces: Mapped[list[TicketingWorkspace]] = relationship(
        "TicketingWorkspace", back_populates="user", cascade="all, delete-orphan"
    )


class TicketingPasswordReset(Base):
    __tablename__ = "ticketing_password_resets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("ticketing_users.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class CommandReferenceColumn(Base):
    __tablename__ = "command_reference_columns"
    __table_args__ = (UniqueConstraint("name", name="uq_command_reference_column_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class CommandReferenceRow(Base):
    __tablename__ = "command_reference_rows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    values: Mapped[dict[str, str]] = mapped_column(JSON, nullable=False, default=dict)


class DailyTaskWorkbook(Base):
    __tablename__ = "daily_task_workbooks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskChecklistItem(Base):
    __tablename__ = "daily_task_checklist_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workbook_id: Mapped[int] = mapped_column(
        ForeignKey("daily_task_workbooks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sheet_name: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    subcategory: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    test_item: Mapped[str] = mapped_column(String(250), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class DailyTaskChecklistSheet(Base):
    __tablename__ = "daily_task_checklist_sheets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workbook_id: Mapped[int] = mapped_column(
        ForeignKey("daily_task_workbooks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sheet_name: Mapped[str] = mapped_column(String(100), nullable=False)


class DailyTaskCustomChecklistSheet(Base):
    __tablename__ = "daily_task_custom_checklist_sheets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    sheet_name: Mapped[str] = mapped_column(String(100), nullable=False)


class DailyTaskCustomChecklistItem(Base):
    __tablename__ = "daily_task_custom_checklist_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    sheet_name: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    subcategory: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    test_item: Mapped[str] = mapped_column(String(250), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    result: Mapped[str] = mapped_column(String(20), nullable=False, default="Pending")
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    process: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        onupdate=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )


class DailyTask(Base):
    __tablename__ = "daily_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("ticketing_users.id", ondelete="CASCADE"), nullable=False, index=True)
    task: Mapped[str] = mapped_column(Text, nullable=False)
    sr_id: Mapped[str | None] = mapped_column(String(150), nullable=True)
    validation_check_id: Mapped[int | None] = mapped_column(
        ForeignKey("validation_checks.id", ondelete="SET NULL"), nullable=True, index=True
    )
    client_details: Mapped[str | None] = mapped_column(Text, nullable=True)
    mail_subject: Mapped[str | None] = mapped_column(Text, nullable=True)
    work_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    remarks: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="in_progress")
    priority: Mapped[str] = mapped_column(String(20), nullable=False, default="medium")
    is_escalated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_critical_incident: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_allotted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    task_date: Mapped[str] = mapped_column(String(50), nullable=False)
    checklist_workbook_id: Mapped[int | None] = mapped_column(
        ForeignKey("daily_task_workbooks.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        onupdate=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )


class DailyTaskStatusLog(Base):
    __tablename__ = "daily_task_status_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("ticketing_users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_name: Mapped[str] = mapped_column(String(150), nullable=False)
    from_status: Mapped[str] = mapped_column(String(20), nullable=False)
    to_status: Mapped[str] = mapped_column(String(20), nullable=False)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskActivityLog(Base):
    __tablename__ = "daily_task_activity_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    actor_name: Mapped[str] = mapped_column(String(150), nullable=False)
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    field_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskWorkLog(Base):
    __tablename__ = "daily_task_work_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("ticketing_users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_name: Mapped[str] = mapped_column(String(150), nullable=False)
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    note: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskWorkLogAttachment(Base):
    __tablename__ = "daily_task_work_log_attachments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    work_log_id: Mapped[int] = mapped_column(
        ForeignKey("daily_task_work_logs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskAssignee(Base):
    __tablename__ = "daily_task_assignees"
    __table_args__ = (
        UniqueConstraint("task_id", "user_id", name="uq_daily_task_assignee"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("ticketing_users.id", ondelete="CASCADE"), nullable=False, index=True)


class DailyTaskAttachment(Base):
    __tablename__ = "daily_task_attachments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskChecklistProgress(Base):
    __tablename__ = "daily_task_checklist_progress"
    __table_args__ = (
        UniqueConstraint("task_id", "checklist_item_id", name="uq_daily_task_checklist_progress"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    checklist_item_id: Mapped[int] = mapped_column(
        ForeignKey("daily_task_checklist_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    is_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    result: Mapped[str] = mapped_column(String(20), nullable=False, default="Pending")
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    process: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        onupdate=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )


class DailyTaskChecklistDocument(Base):
    __tablename__ = "daily_task_checklist_documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    checklist_item_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class DailyTaskDownload(Base):
    __tablename__ = "daily_task_downloads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    section: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    release_date: Mapped[str | None] = mapped_column(String(50), nullable=True)
    size: Mapped[str | None] = mapped_column(String(50), nullable=True)
    filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    stored_filename: Mapped[str | None] = mapped_column(String(100), unique=True, nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )


class ValidationCheck(Base):
    __tablename__ = "validation_checks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    validation_id: Mapped[str | None] = mapped_column(String(150), nullable=True)
    sheet_name: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    subcategory: Mapped[str] = mapped_column(String(150), nullable=False, default="")
    test_item: Mapped[str] = mapped_column(String(250), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    result: Mapped[str] = mapped_column(String(20), nullable=False, default="Pending")
    engineer: Mapped[str | None] = mapped_column(String(150), nullable=True)
    validation_date: Mapped[str | None] = mapped_column(String(50), nullable=True)
    platform_model: Mapped[str | None] = mapped_column(String(200), nullable=True)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class TicketingWorkspace(Base):
    __tablename__ = "ticketing_workspaces"
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_ticketing_workspace_user_product"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("ticketing_users.id", ondelete="CASCADE"), nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None), nullable=False
    )

    user: Mapped[TicketingUser] = relationship("TicketingUser", back_populates="workspaces")
    product: Mapped[Product] = relationship("Product", back_populates="ticketing_workspaces")
    results: Mapped[list[ValidationResult]] = relationship(
        "ValidationResult", back_populates="workspace", cascade="all, delete-orphan"
    )


class ValidationResult(Base):
    __tablename__ = "validation_results"
    __table_args__ = (UniqueConstraint("workspace_id", "check_id", name="uq_validation_result_workspace_check"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workspace_id: Mapped[int] = mapped_column(
        ForeignKey("ticketing_workspaces.id", ondelete="CASCADE"), nullable=False
    )
    check_id: Mapped[int] = mapped_column(ForeignKey("validation_checks.id", ondelete="CASCADE"), nullable=False)
    is_done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    result: Mapped[str] = mapped_column(String(20), nullable=False, default="Pending")
    validation_date: Mapped[str | None] = mapped_column(String(50), nullable=True)
    platform_model: Mapped[str | None] = mapped_column(String(200), nullable=True)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(String(150), nullable=True)

    workspace: Mapped[TicketingWorkspace] = relationship("TicketingWorkspace", back_populates="results")
    check: Mapped[ValidationCheck] = relationship("ValidationCheck")


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    model: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    side_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    top_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    internal_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    io_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    badge: Mapped[str | None] = mapped_column(String(50), nullable=True)
    featured: Mapped[bool] = mapped_column(Boolean, default=False)
    show_overview: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # product-card spec chips
    specs: Mapped[list[ProductSpec]] = relationship(
        "ProductSpec", back_populates="product", cascade="all, delete-orphan"
    )

    # specification page data
    eyebrow: Mapped[str | None] = mapped_column(String(200), nullable=True)
    subtitle: Mapped[str | None] = mapped_column(String(500), nullable=True)
    sku: Mapped[str | None] = mapped_column(String(100), nullable=True)
    mpn: Mapped[str | None] = mapped_column(String(100), nullable=True)
    ean: Mapped[str | None] = mapped_column(String(100), nullable=True)

    spec_sections: Mapped[list[SpecSection]] = relationship(
        "SpecSection", back_populates="product", cascade="all, delete-orphan"
    )
    parts: Mapped[list[Part]] = relationship(
        "Part", back_populates="product", cascade="all, delete-orphan"
    )
    downloads: Mapped[list[Download]] = relationship(
        "Download", back_populates="product", cascade="all, delete-orphan"
    )
    ticketing_workspaces: Mapped[list[TicketingWorkspace]] = relationship(
        "TicketingWorkspace", back_populates="product", cascade="all, delete-orphan"
    )


class ProductSpec(Base):
    """A single spec chip shown on a product card (e.g. 'Dual LGA4677')."""
    __tablename__ = "product_specs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)
    label: Mapped[str] = mapped_column(String(100), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    product: Mapped[Product] = relationship("Product", back_populates="specs")


# ---------------------------------------------------------------------------
# Specification page
# ---------------------------------------------------------------------------

class SpecSection(Base):
    """
    A named group of spec rows on the Specifications tab.
    tab_name: 'overview' | 'specs' | 'resources' | 'parts'
    """
    __tablename__ = "spec_sections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)
    tab_name: Mapped[str] = mapped_column(String(50), nullable=False)
    section_name: Mapped[str] = mapped_column(String(100), nullable=False)
    color_accent: Mapped[str | None] = mapped_column(String(20), nullable=True)  # 'red' | 'blue' | None
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    product: Mapped[Product] = relationship("Product", back_populates="spec_sections")
    rows: Mapped[list[SpecRow]] = relationship(
        "SpecRow", back_populates="section", cascade="all, delete-orphan"
    )


class SpecRow(Base):
    """One label/value row inside a SpecSection table."""
    __tablename__ = "spec_rows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    section_id: Mapped[int] = mapped_column(ForeignKey("spec_sections.id"), nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    section: Mapped[SpecSection] = relationship("SpecSection", back_populates="rows")


# ---------------------------------------------------------------------------
# Parts list
# ---------------------------------------------------------------------------

class Part(Base):
    __tablename__ = "parts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)
    part_number: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    included: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    product: Mapped[Product] = relationship("Product", back_populates="parts")


# ---------------------------------------------------------------------------
# Downloads (firmware, drivers, documentation)
# ---------------------------------------------------------------------------

class Download(Base):
    __tablename__ = "downloads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)
    section: Mapped[str] = mapped_column(String(100), nullable=False)  # e.g. "Firmware Downloads"
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    release_date: Mapped[str | None] = mapped_column(String(50), nullable=True)
    size: Mapped[str | None] = mapped_column(String(50), nullable=True)
    icon_type: Mapped[str | None] = mapped_column(String(20), nullable=True)   # 'red'|'blue'|'navy'
    download_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    product: Mapped[Product] = relationship("Product", back_populates="downloads")
