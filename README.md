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
- ticketing user accounts, sign-in, and password recovery
- admin-managed engineer roles and daily task tracking
- shared Excel checklist templates and per-task user progress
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

The bootstrap administrator credentials are read from
`ADMIN_BOOTSTRAP_USERNAME` and `ADMIN_BOOTSTRAP_PASSWORD` in `backend/.env`.
If unset, the development defaults shown below are used. Restart the backend
after changing these values so its administrator account is initialized with
the configured credentials.

Ticketing user password recovery sends one-time reset links by email. Configure
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`,
`SMTP_USE_SSL`, `SMTP_STARTTLS`, and `FRONTEND_BASE_URL` in `backend/.env`.
`SMTP_FROM` must be an address permitted by the configured mail server. Password
reset links expire after 30 minutes and can only be used once.

Ticketing users are managed in the admin panel. Managers continue to send
service-request tickets to engineers by email. After signing in at `/ticketing`,
an engineer records the emailed ticket as a daily task with its description,
optional SR-ID and client details, required remarks, status, and date. The
engineer can select **View** on a task to open the shared Excel checklist,
update the result, completion checkbox, remarks, and Process note for each row,
then save that progress. Engineers can also attach PDF or image references
beside any row's remarks (up to 10 MB per file); attachments are saved
immediately, are private to the task, and are visible to admins. Checklist edits
do not change the task status. Engineers use the existing Close/Reopen controls
to mark task status and can edit task details.

The admin `Validation` page is the daily Tasks Dashboard: it lists tasks from
all users, provides status/search filters and XLSX export, and lets admins add
tasks assigned to an active engineer, edit task details/status, or delete tasks.
User-entered and admin-assigned tasks appear in the same dashboard. Admins can
upload one shared `.xlsx` checklist (up to 10 MB); every worksheet with a header
named `Test Item` in column C is imported as a checklist tab, with checklist
items below it. Overview, Lists, Coverage, and Dashboard worksheets are ignored.
Task cards are linked to the shared workbook version in use when the task is
created or first opened. The dashboard shows checklist completion counts and
lets admins view each task's saved row results and remarks. The admin does not
send the original service-request email from this application. In either
checklist view, the **+** beside the IO-PCI tab creates a worksheet tab, and
the **+** at the bottom of the selected tab adds a test item to that tab.
Admin-created columns and rows are shared across tasks using the same
workbook; rows and columns added by an engineer are private to that task and
remain visible to the admin in its checklist view.

## Default Admin Login

Seeded admin credentials:

- Username: `admin`
- Password: `Netweb@123`

## Notes

- Uploaded files are stored under `backend/uploads/`
- Generated caches like `__pycache__/` and `*.tsbuildinfo` are ignored by Git
- The frontend dev server defaults to port `6801`
- The backend API defaults to port `9801`
