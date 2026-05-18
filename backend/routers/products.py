"""
routers/products.py — REST endpoints for the Products page.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload

from database import get_db
from models import Product
from schemas import ProductListItem

router = APIRouter(prefix="/products", tags=["Products"])


@router.get("/", response_model=list[ProductListItem])
def list_products(
    category: str | None = Query(None, description="Filter by category name (case-insensitive substring)"),
    featured: bool | None = Query(None, description="Filter to only featured products"),
    badge: str | None = Query(None, description="Filter by badge (NEW, AI READY, BESTSELLER)"),
    db: Session = Depends(get_db),
):
    """
    Return all products, optionally filtered.
    Each product includes its spec chips (the cards on the frontend).
    """
    q = db.query(Product).options(selectinload(Product.specs))

    if category and category.lower() != "all":
        q = q.filter(Product.category.ilike(f"%{category}%"))
    if featured is not None:
        q = q.filter(Product.featured == featured)
    if badge:
        q = q.filter(Product.badge.ilike(f"%{badge}%"))

    products = q.order_by(Product.id).all()
    return products


@router.get("/{product_id}", response_model=ProductListItem)
def get_product(product_id: int, db: Session = Depends(get_db)):
    """Return a single product with its spec chips."""
    product = (
        db.query(Product)
        .options(selectinload(Product.specs))
        .filter(Product.id == product_id)
        .first()
    )
    if not product:
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found")
    return product
