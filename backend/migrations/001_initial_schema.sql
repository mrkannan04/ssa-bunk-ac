-- SSA BUNK ACCOUNTS - Initial PostgreSQL Schema
-- Safe numeric types (NUMERIC) are used for all quantities, rates, and monetary amounts.

CREATE TABLE IF NOT EXISTS schema_migrations (
    filename VARCHAR(255) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    bunk_name VARCHAR(160) NOT NULL DEFAULT 'SSA BUNK ACCOUNTS',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    category_type VARCHAR(20) NOT NULL CHECK (category_type IN ('income', 'expense')),
    calculation_type VARCHAR(20) NOT NULL CHECK (calculation_type IN ('quantity_rate', 'direct_amount')),
    parent_category_id BIGINT NULL REFERENCES categories(id) ON DELETE CASCADE,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_user_type
    ON categories (user_id, category_type, is_active, display_order);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_type_parent_name
    ON categories (user_id, category_type, COALESCE(parent_category_id, 0), LOWER(TRIM(name)));

CREATE TABLE IF NOT EXISTS daily_accounts (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_date DATE NOT NULL,
    income_total NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    expense_total NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    final_cash NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    bank_cash NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_daily_accounts_user_date UNIQUE (user_id, account_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_accounts_user_date_desc
    ON daily_accounts (user_id, account_date DESC);

CREATE TABLE IF NOT EXISTS daily_entries (
    id BIGSERIAL PRIMARY KEY,
    daily_account_id BIGINT NOT NULL REFERENCES daily_accounts(id) ON DELETE CASCADE,
    category_id BIGINT NULL REFERENCES categories(id) ON DELETE SET NULL,
    category_name_snapshot VARCHAR(120) NOT NULL,
    parent_category_id BIGINT NULL REFERENCES categories(id) ON DELETE SET NULL,
    parent_name_snapshot VARCHAR(120) NULL,
    calculation_type_snapshot VARCHAR(20) NOT NULL CHECK (calculation_type_snapshot IN ('quantity_rate', 'direct_amount')),
    entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('income', 'expense')),
    quantity NUMERIC(14, 4) NULL,
    rate NUMERIC(14, 4) NULL,
    amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_entries_account
    ON daily_entries (daily_account_id, entry_type, display_order);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    daily_account_id BIGINT NULL REFERENCES daily_accounts(id) ON DELETE SET NULL,
    account_date DATE NULL,
    action VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created
    ON audit_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_account
    ON audit_logs (daily_account_id);
