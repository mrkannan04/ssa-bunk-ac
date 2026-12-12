# SSA BUNK ACCOUNTS

A full-stack daily petrol bunk accounting web application built to replace Excel-based daily bunk accounting with a fast, responsive, database-backed system.

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Lucide React
- **Exports & Sharing:** `jspdf` + `jspdf-autotable` (A4 PDF), `html-to-image` (High-res PNG), `exceljs` (`.xlsx` with Excel formulas), Web Share API + WhatsApp fallback
- **Backend:** Python, FastAPI, Pydantic v2, PyJWT, `psycopg` v3 (PgBouncer-safe pooling)
- **Database:** Neon Serverless PostgreSQL (`NUMERIC(14,2)` / `NUMERIC(14,4)` decimal-safe storage)
- **Deployment:** Vercel (Static Vite frontend + Python serverless functions via `api/index.py` & `vercel.json`)

---

## Project Structure

```text
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI application & health check (Vercel backend entrypoint)
│   │   ├── config.py                # Environment configuration
│   │   ├── database.py              # Neon PgBouncer-safe connection pool
│   │   ├── security.py              # PBKDF2-SHA256 hashing & JWT auth
│   │   ├── calculations.py          # Decimal-safe server-side recalculation
│   │   ├── schemas.py               # Pydantic validation schemas
│   │   ├── seed.py                  # Default Income/Expense/Digital Pay seeding
│   │   └── routers/
│   │       ├── auth.py              # Login, Profile, Change Password
│   │       ├── categories.py        # Category & Subcategory CRUD + reordering
│   │       ├── daily_accounts.py    # Daily Account CRUD, date search, audit logs
│   │       └── export_backup.py     # Full JSON database backup export
│   ├── migrations/
│   │   ├── 001_initial_schema.sql   # PostgreSQL schema
│   │   ├── 002_username_login.sql   # Case-insensitive username support
│   │   └── run_migrations.py        # Idempotent migration runner
│   ├── requirements.txt             # Python dependencies for Vercel backend service
│   └── tests/
│       └── test_api.py              # Unit & Neon PostgreSQL integration tests
├── frontend/
│   ├── src/
│   │   ├── api/client.ts            # Typed REST API client
│   │   ├── components/              # Layout, ReportSheet, ShareModal, ConfirmDialog, Toast
│   │   ├── context/AuthContext.tsx  # Auth state
│   │   ├── pages/                   # Dashboard, DailyEntry, Report, Records, Categories, Settings, Auth
│   │   └── utils/                   # IST date formatting, Decimal math, PDF/Image/Excel/WhatsApp
│   ├── vercel.json                  # SPA fallback rewrite for client-side routes
│   └── vite.config.ts               # Vite proxy `/api` -> `http://127.0.0.1:8000`
├── .env.example
├── package.json
├── requirements.txt
└── vercel.json                      # Vercel multi-service config (backend + frontend)
```

---

## Local Setup & Database Migrations

### 1. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your Neon connection strings and JWT secret:

```env
DATABASE_URL=postgresql://...-pooler.../neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://.../neondb?sslmode=require
JWT_SECRET=your-long-random-secret
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

- Use the **pooled** (`-pooler`) URL for `DATABASE_URL` (application traffic).
- Use the **direct / unpooled** URL for `DATABASE_URL_UNPOOLED` (SQL migrations).

### 2. Run Database Migrations

```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

python backend/migrations/run_migrations.py
```

### 3. Run Both Backend & Frontend with a Single Command

From the project root (`c:\Users\ADMIN\SSA`):

```powershell
npm run dev
```

This starts both the FastAPI backend (`http://127.0.0.1:8000`) and the Vite frontend (`http://localhost:5173`) together. Open `http://localhost:5173` in your browser.

*(Optional: to run them separately, use `npm run dev:backend` and `npm run dev:frontend`.)*

---

## Running Tests

```bash
pytest backend/tests/test_api.py -v
```

---

## Deploying to Vercel + Neon

1. Claim or connect your Neon Serverless PostgreSQL project and ensure `001_initial_schema.sql` has been applied via `DATABASE_URL_UNPOOLED`.
2. Push this repository to GitHub/GitLab/Bitbucket and import it into Vercel (or run `vercel --prod`).
3. Set the following **Environment Variables** in Vercel Project Settings:
   - `DATABASE_URL` (Neon **pooled** connection string)
   - `DATABASE_URL_UNPOOLED` (Neon **direct** connection string)
   - `JWT_SECRET` (strong random 32+ character string)
   - `ALLOWED_ORIGINS` (your Vercel deployment URL, e.g. `https://ssa-bunk-accounts.vercel.app`)
4. [vercel.json](vercel.json) configures Vercel Services (`backend` at `backend/` with `app.main:app` on `/api/*`, and `frontend` at `frontend/` on `/*` with SPA fallback in `frontend/vercel.json`).
