"""
routers/specifications.py — REST endpoints for the Specifications page.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload

from database import get_db
from models import Product, SpecSection, Part, Download
from schemas import SpecificationsOut, ProductDetail, SpecSectionOut, PartOut, DownloadOut

router = APIRouter(prefix="/specifications", tags=["Specifications"])


@router.get("/{product_id}", response_model=SpecificationsOut)
def get_specifications(product_id: int, db: Session = Depends(get_db)):
    """
    Returns the complete Specifications page payload for a product:
      - product detail (eyebrow, title, sku, mpn, ean …)
      - all spec sections grouped by tab_name (overview / specs / resources / parts)
      - parts list
      - downloads list
    """
    product = (
        db.query(Product)
        .options(selectinload(Product.specs))
        .filter(Product.id == product_id)
        .first()
    )
    if not product:
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found")

    sections = (
        db.query(SpecSection)
        .options(selectinload(SpecSection.rows))
        .filter(SpecSection.product_id == product_id)
        .order_by(SpecSection.sort_order)
        .all()
    )

    parts = (
        db.query(Part)
        .filter(Part.product_id == product_id)
        .order_by(Part.sort_order)
        .all()
    )

    downloads = (
        db.query(Download)
        .filter(Download.product_id == product_id, Download.is_visible == True)
        .order_by(Download.sort_order)
        .all()
    )

    return SpecificationsOut(
        product=ProductDetail.model_validate(product),
        spec_sections=[SpecSectionOut.model_validate(s) for s in sections],
        parts=[PartOut.model_validate(p) for p in parts],
        downloads=[DownloadOut.model_validate(d) for d in downloads],
    )


@router.get("/{product_id}/tab/{tab_name}", response_model=list[SpecSectionOut])
def get_tab_sections(product_id: int, tab_name: str, db: Session = Depends(get_db)):
    """
    Returns only the spec sections for a specific tab
    (overview | specs | resources | parts).
    """
    # Validate product exists
    if not db.query(Product).filter(Product.id == product_id).first():
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found")

    sections = (
        db.query(SpecSection)
        .options(selectinload(SpecSection.rows))
        .filter(SpecSection.product_id == product_id, SpecSection.tab_name == tab_name)
        .order_by(SpecSection.sort_order)
        .all()
    )
    return [SpecSectionOut.model_validate(s) for s in sections]


@router.get("/{product_id}/parts", response_model=list[PartOut])
def get_parts(product_id: int, db: Session = Depends(get_db)):
    """Returns the parts list for a product."""
    if not db.query(Product).filter(Product.id == product_id).first():
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found")

    parts = (
        db.query(Part)
        .filter(Part.product_id == product_id)
        .order_by(Part.sort_order)
        .all()
    )
    return [PartOut.model_validate(p) for p in parts]


@router.get("/{product_id}/downloads", response_model=list[DownloadOut])
def get_downloads(product_id: int, db: Session = Depends(get_db)):
    """Returns all downloads / firmware for a product."""
    if not db.query(Product).filter(Product.id == product_id).first():
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found")

    downloads = (
        db.query(Download)
        .filter(Download.product_id == product_id, Download.is_visible == True)
        .order_by(Download.sort_order)
        .all()
    )
    return [DownloadOut.model_validate(d) for d in downloads]
