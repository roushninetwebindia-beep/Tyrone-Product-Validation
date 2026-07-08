# Tyrone Product Validation

A full-stack product catalog and admin panel for managing Tyrone server products, specifications, parts, and downloadable resources.

## Project Structure

- `frontend/`
  React + TypeScript + Vite application for the public product site and admin UI.

- `backend/`
  FastAPI + SQLAlchemy backend for products, specifications, admin auth, uploads, and download management.

## Frontend

The frontend provides:

- public product browsing
- product specifications pages
- resources and downloads pages
- admin panel for managing catalog data

### Frontend Commands

Run from `frontend/`:

```bash
npm install
npm run dev
```

Frontend env defaults live in `frontend/.env`:

```env
VITE_PORT=6801
VITE_API_PORT=9801
```

Build for production:

```bash
npm run build
```

## Backend

The backend provides:

- product listing APIs
- specifications APIs
- admin authentication
- admin CRUD for products, specs, parts, and downloads
- file upload handling for product images and downloads

### Backend Setup

Run from `backend/`:

```bash
pip install -r requirements.txt
python setup_db.py
uvicorn main:app --reload --port 9801
```

The backend is configured to use the MySQL database:

`tyrone_product_validation`

## Default Admin Login

Seeded admin credentials:

- Username: `admin`
- Password: `Netweb@123`

## Notes

- Uploaded files are stored under `backend/uploads/`
- Generated caches like `__pycache__/` and `*.tsbuildinfo` are ignored by Git
- The frontend dev server defaults to port `6801`
- The backend API defaults to port `9801`
