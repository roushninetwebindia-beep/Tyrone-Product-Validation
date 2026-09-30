"""
schemas.py — Pydantic v2 schemas for request/response serialization.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


# ---------------------------------------------------------------------------
# Shared config: use ORM mode on all response schemas
# ---------------------------------------------------------------------------
class _ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# ProductSpec (chip)
# ---------------------------------------------------------------------------
class ProductSpecOut(_ORM):
    id: int
    label: str
    sort_order: int


# ---------------------------------------------------------------------------
# Product (list + detail)
# ---------------------------------------------------------------------------
class ProductListItem(_ORM):
    id: int
    title: str
    model: str
    category: str
    description: str
    image_url: str | None
    side_image_url: str | None
    top_image_url: str | None
    internal_image_url: str | None
    io_image_url: str | None
    badge: str | None
    featured: bool
    show_overview: bool
    specs: list[ProductSpecOut]


class ProductDetail(ProductListItem):
    eyebrow: str | None
    subtitle: str | None
    sku: str | None
    mpn: str | None
    ean: str | None


# ---------------------------------------------------------------------------
# Spec sections / rows
# ---------------------------------------------------------------------------
class SpecRowOut(_ORM):
    id: int
    label: str
    value: str
    sort_order: int


class SpecSectionOut(_ORM):
    id: int
    tab_name: str
    section_name: str
    color_accent: str | None
    sort_order: int
    rows: list[SpecRowOut]


# ---------------------------------------------------------------------------
# Parts
# ---------------------------------------------------------------------------
class PartOut(_ORM):
    id: int
    part_number: str
    description: str
    included: bool
    sort_order: int


# ---------------------------------------------------------------------------
# Downloads
# ---------------------------------------------------------------------------
class DownloadOut(_ORM):
    id: int
    section: str
    title: str
    description: str
    version: str | None
    is_visible: bool
    release_date: str | None
    size: str | None
    icon_type: str | None
    download_url: str | None
    sort_order: int


# ---------------------------------------------------------------------------
# Full Specifications page payload
# ---------------------------------------------------------------------------
class SpecificationsOut(_ORM):
    product: ProductDetail
    spec_sections: list[SpecSectionOut]
    parts: list[PartOut]
    downloads: list[DownloadOut]
