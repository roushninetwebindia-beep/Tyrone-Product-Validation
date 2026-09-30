"""
routers/admin.py — Admin CRUD endpoints.
All PUT endpoints accept only the fields you want to change (partial update).
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from uuid import uuid4
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload

from auth import require_admin_auth
from database import get_db
from models import Download, Part, Product, ProductSpec, SpecRow, SpecSection
from schemas import DownloadOut, PartOut, ProductDetail, SpecSectionOut, SpecificationsOut

router = APIRouter(prefix="/admin", tags=["Admin"], dependencies=[Depends(require_admin_auth)])
UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Pydantic request bodies
# ---------------------------------------------------------------------------

class ProductCreate(BaseModel):
    title: str
    model: str
    category: str
    description: str
    image_url: str | None = None
    side_image_url: str | None = None
    top_image_url: str | None = None
    internal_image_url: str | None = None
    io_image_url: str | None = None
    badge: str | None = None
    featured: bool = False
    show_overview: bool = True
    eyebrow: str | None = None
    subtitle: str | None = None
    sku: str | None = None
    mpn: str | None = None
    ean: str | None = None


class ProductUpdate(BaseModel):
    title: str | None = None
    model: str | None = None
    category: str | None = None
    description: str | None = None
    image_url: str | None = None
    side_image_url: str | None = None
    top_image_url: str | None = None
    internal_image_url: str | None = None
    io_image_url: str | None = None
    badge: str | None = None
    featured: bool | None = None
    show_overview: bool | None = None
    eyebrow: str | None = None
    subtitle: str | None = None
    sku: str | None = None
    mpn: str | None = None
    ean: str | None = None


class SpecCreate(BaseModel):
    label: str
    sort_order: int = 0


class SpecUpdate(BaseModel):
    label: str | None = None
    sort_order: int | None = None


class SectionCreate(BaseModel):
    tab_name: str
    section_name: str
    color_accent: str | None = None
    sort_order: int = 0


class SectionUpdate(BaseModel):
    tab_name: str | None = None
    section_name: str | None = None
    color_accent: str | None = None
    sort_order: int | None = None


class RowCreate(BaseModel):
    label: str
    value: str
    sort_order: int = 0


class RowUpdate(BaseModel):
    label: str | None = None
    value: str | None = None
    sort_order: int | None = None


class PartCreate(BaseModel):
    part_number: str
    description: str
    included: bool = True
    sort_order: int = 0


class PartUpdate(BaseModel):
    part_number: str | None = None
    description: str | None = None
    included: bool | None = None
    sort_order: int | None = None


class DownloadCreate(BaseModel):
    section: str
    title: str
    description: str
    version: str | None = None
    is_visible: bool = True
    release_date: str | None = None
    size: str | None = None
    icon_type: str | None = None
    download_url: str | None = None
    sort_order: int = 0


class DownloadUpdate(BaseModel):
    section: str | None = None
    title: str | None = None
    description: str | None = None
    version: str | None = None
    is_visible: bool | None = None
    release_date: str | None = None
    size: str | None = None
    icon_type: str | None = None
    download_url: str | None = None
    sort_order: int | None = None


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _apply_partial(obj: Any, data: BaseModel) -> None:
    """Apply only the non-None fields from a Pydantic model to an ORM object."""
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(obj, field, value)


def _get_product_or_404(product_id: int, db: Session) -> Product:
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise HTTPException(status_code=404, detail=f"Product {product_id} not found")
    return p


@router.get("/products/{product_id}/full", response_model=SpecificationsOut)
def get_admin_product_full(product_id: int, db: Session = Depends(get_db)):
    """Return the full editor payload, including hidden downloads."""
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
        .filter(Download.product_id == product_id)
        .order_by(Download.sort_order)
        .all()
    )

    return SpecificationsOut(
        product=ProductDetail.model_validate(product),
        spec_sections=[SpecSectionOut.model_validate(s) for s in sections],
        parts=[PartOut.model_validate(p) for p in parts],
        downloads=[DownloadOut.model_validate(d) for d in downloads],
    )


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

@router.post("/products", status_code=201)
def create_product(body: ProductCreate, db: Session = Depends(get_db)):
    product = Product(**body.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return {"id": product.id, "message": "Product created"}


@router.post("/products/{product_id}/image")
async def upload_product_image(product_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    return await upload_product_image_slot(product_id, "front", file, db)


@router.post("/products/{product_id}/image/{slot}")
async def upload_product_image_slot(product_id: int, slot: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    product = _get_product_or_404(product_id, db)

    slot_map = {
        "front": "image_url",
        "side": "side_image_url",
        "top": "top_image_url",
        "internal": "internal_image_url",
        "io": "io_image_url",
    }
    field_name = slot_map.get(slot)
    if not field_name:
        raise HTTPException(status_code=400, detail="Invalid image slot")

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload an image file")

    suffix = Path(file.filename or "").suffix or ".png"
    safe_name = f"product-{product_id}-{slot}-{uuid4().hex}{suffix}"
    file_path = UPLOAD_DIR / safe_name

    contents = await file.read()
    file_path.write_bytes(contents)

    setattr(product, field_name, f"/uploads/{safe_name}")
    db.commit()
    db.refresh(product)

    return {"image_url": getattr(product, field_name), "slot": slot, "message": "Image uploaded"}


@router.put("/products/{product_id}")
def update_product(product_id: int, body: ProductUpdate, db: Session = Depends(get_db)):
    product = _get_product_or_404(product_id, db)
    
    # Handle file deletion for image fields being set to null
    image_fields = ['image_url', 'side_image_url', 'top_image_url', 'internal_image_url', 'io_image_url']
    for field_name in image_fields:
        if hasattr(body, field_name) and body.model_dump().get(field_name) is None:
            # Get current image URL
            current_url = getattr(product, field_name, None)
            if current_url and current_url.startswith('/uploads/'):
                # Extract filename and delete the file
                filename = current_url.split('/uploads/')[-1]
                file_path = UPLOAD_DIR / filename
                try:
                    if file_path.exists():
                        file_path.unlink()  # Delete the file
                except Exception as e:
                    print(f"Warning: Could not delete file {file_path}: {e}")
    
    _apply_partial(product, body)
    db.commit()
    return {"message": "Product updated"}


@router.delete("/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = _get_product_or_404(product_id, db)
    db.delete(product)
    db.commit()
    return {"message": "Product deleted"}


# ---------------------------------------------------------------------------
# Spec chips
# ---------------------------------------------------------------------------

@router.post("/products/{product_id}/specs", status_code=201)
def add_spec(product_id: int, body: SpecCreate, db: Session = Depends(get_db)):
    _get_product_or_404(product_id, db)
    spec = ProductSpec(product_id=product_id, **body.model_dump())
    db.add(spec)
    db.commit()
    db.refresh(spec)
    return {"id": spec.id, "message": "Spec added"}


@router.put("/specs/{spec_id}")
def update_spec(spec_id: int, body: SpecUpdate, db: Session = Depends(get_db)):
    spec = db.query(ProductSpec).filter(ProductSpec.id == spec_id).first()
    if not spec:
        raise HTTPException(status_code=404, detail="Spec not found")
    _apply_partial(spec, body)
    db.commit()
    return {"message": "Spec updated"}


@router.delete("/specs/{spec_id}")
def delete_spec(spec_id: int, db: Session = Depends(get_db)):
    spec = db.query(ProductSpec).filter(ProductSpec.id == spec_id).first()
    if not spec:
        raise HTTPException(status_code=404, detail="Spec not found")
    db.delete(spec)
    db.commit()
    return {"message": "Spec deleted"}


# ---------------------------------------------------------------------------
# Spec sections
# ---------------------------------------------------------------------------

@router.post("/products/{product_id}/spec-sections", status_code=201)
def add_spec_section(product_id: int, body: SectionCreate, db: Session = Depends(get_db)):
    _get_product_or_404(product_id, db)
    section = SpecSection(product_id=product_id, **body.model_dump())
    db.add(section)
    db.commit()
    db.refresh(section)
    return {"id": section.id, "message": "Section added"}


@router.put("/spec-sections/{section_id}")
def update_spec_section(section_id: int, body: SectionUpdate, db: Session = Depends(get_db)):
    section = db.query(SpecSection).filter(SpecSection.id == section_id).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    _apply_partial(section, body)
    db.commit()
    return {"message": "Section updated"}


@router.delete("/spec-sections/{section_id}")
def delete_spec_section(section_id: int, db: Session = Depends(get_db)):
    section = db.query(SpecSection).filter(SpecSection.id == section_id).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    db.delete(section)
    db.commit()
    return {"message": "Section deleted"}


# ---------------------------------------------------------------------------
# Spec rows
# ---------------------------------------------------------------------------

@router.post("/spec-sections/{section_id}/rows", status_code=201)
def add_spec_row(section_id: int, body: RowCreate, db: Session = Depends(get_db)):
    section = db.query(SpecSection).filter(SpecSection.id == section_id).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    row = SpecRow(section_id=section_id, **body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "message": "Row added"}


@router.put("/spec-rows/{row_id}")
def update_spec_row(row_id: int, body: RowUpdate, db: Session = Depends(get_db)):
    row = db.query(SpecRow).filter(SpecRow.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Row not found")
    _apply_partial(row, body)
    db.commit()
    return {"message": "Row updated"}


@router.delete("/spec-rows/{row_id}")
def delete_spec_row(row_id: int, db: Session = Depends(get_db)):
    row = db.query(SpecRow).filter(SpecRow.id == row_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Row not found")
    db.delete(row)
    db.commit()
    return {"message": "Row deleted"}


# ---------------------------------------------------------------------------
# Parts
# ---------------------------------------------------------------------------

@router.post("/products/{product_id}/parts", status_code=201)
def add_part(product_id: int, body: PartCreate, db: Session = Depends(get_db)):
    _get_product_or_404(product_id, db)
    part = Part(product_id=product_id, **body.model_dump())
    db.add(part)
    db.commit()
    db.refresh(part)
    return {"id": part.id, "message": "Part added"}


@router.put("/parts/{part_id}")
def update_part(part_id: int, body: PartUpdate, db: Session = Depends(get_db)):
    part = db.query(Part).filter(Part.id == part_id).first()
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    _apply_partial(part, body)
    db.commit()
    return {"message": "Part updated"}


@router.delete("/parts/{part_id}")
def delete_part(part_id: int, db: Session = Depends(get_db)):
    part = db.query(Part).filter(Part.id == part_id).first()
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    db.delete(part)
    db.commit()
    return {"message": "Part deleted"}


# ---------------------------------------------------------------------------
# Downloads
# ---------------------------------------------------------------------------

@router.post("/products/{product_id}/downloads", status_code=201)
def add_download(product_id: int, body: DownloadCreate, db: Session = Depends(get_db)):
    _get_product_or_404(product_id, db)
    dl = Download(product_id=product_id, **body.model_dump())
    db.add(dl)
    db.commit()
    db.refresh(dl)
    return {"id": dl.id, "message": "Download added"}


@router.post("/downloads/{dl_id}/upload")
async def upload_download_file(dl_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload a file for a specific download entry"""
    dl = db.query(Download).filter(Download.id == dl_id).first()
    if not dl:
        raise HTTPException(status_code=404, detail="Download not found")
    
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")
    
    # Save the file
    suffix = Path(file.filename).suffix or ""
    safe_name = f"download-{dl_id}-{uuid4().hex}{suffix}"
    file_path = UPLOAD_DIR / safe_name
    
    contents = await file.read()
    file_path.write_bytes(contents)
    
    # Get file size
    file_size = len(contents)
    size_str = f"{file_size / (1024*1024):.1f}MB" if file_size > 1024*1024 else f"{file_size / 1024:.1f}KB"
    
    # Update download record with auto-filled date and size
    dl.download_url = f"/uploads/{safe_name}"
    dl.size = size_str
    dl.release_date = datetime.now().strftime("%Y-%m-%d")
    db.commit()
    db.refresh(dl)
    
    return {
        "id": dl.id,
        "download_url": dl.download_url,
        "size": dl.size,
        "release_date": dl.release_date,
        "message": "File uploaded successfully"
    }


@router.put("/downloads/{dl_id}")
def update_download(dl_id: int, body: DownloadUpdate, db: Session = Depends(get_db)):
    dl = db.query(Download).filter(Download.id == dl_id).first()
    if not dl:
        raise HTTPException(status_code=404, detail="Download not found")
    _apply_partial(dl, body)
    db.commit()
    return {"message": "Download updated"}


@router.delete("/downloads/{dl_id}")
def delete_download(dl_id: int, db: Session = Depends(get_db)):
    dl = db.query(Download).filter(Download.id == dl_id).first()
    if not dl:
        raise HTTPException(status_code=404, detail="Download not found")
    db.delete(dl)
    db.commit()
    return {"message": "Download deleted"}
