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

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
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
