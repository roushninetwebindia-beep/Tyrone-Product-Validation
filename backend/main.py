"""
main.py — FastAPI application entry point.

Run dev server:
    uvicorn main:app --reload --port 8000

Interactive docs:
    http://localhost:8000/docs
    http://localhost:8000/redoc
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from auth import ensure_admin_user
from database import engine, ensure_download_visibility_column, ensure_product_image_url_column
from models import Base
from routers import products, specifications, admin, auth
from sqlalchemy.orm import Session

# Auto-create tables on startup (idempotent)
Base.metadata.create_all(bind=engine)
ensure_product_image_url_column()
ensure_download_visibility_column()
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

# Allow requests from localhost and any IP on the local network
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "http://127.0.0.1:5173",
    ],
    allow_origin_regex=r"http://[\d.]+:(3000|3001|5173)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(products.router)
app.include_router(specifications.router)
app.include_router(auth.router)
app.include_router(admin.router)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")


@app.get("/", tags=["Health"])
def root():
    return {"status": "ok", "message": "Tyrone Products API is running"}


@app.get("/health", tags=["Health"])
def health():
    return {"status": "healthy"}
