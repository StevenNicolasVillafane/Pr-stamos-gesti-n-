-- Estructura inicial de la base de datos.
-- Cada tabla de negocio lleva tenant_id: así los datos de cada prestamista quedan separados.

CREATE TABLE tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  logo TEXT,                       -- imagen en formato data URL (chica, comprimida en el navegador)
  currency TEXT NOT NULL DEFAULT 'ARS',
  timezone TEXT NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER REFERENCES tenants(id),   -- NULL solo para el administrador de la plataforma
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super','owner','staff')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE,
  at INTEGER NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts(username, at);

CREATE TABLE clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  dni TEXT,
  phone TEXT,
  address TEXT,
  photo TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_clients_tenant ON clients(tenant_id, name);

-- Movimientos de capital: aportes y retiros del prestamista.
CREATE TABLE capital_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  type TEXT NOT NULL CHECK (type IN ('deposit','withdraw')),
  amount REAL NOT NULL CHECK (amount > 0),
  note TEXT,
  date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_capital_tenant ON capital_movements(tenant_id, date);

CREATE TABLE loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  client_id INTEGER NOT NULL REFERENCES clients(id),
  principal REAL NOT NULL CHECK (principal > 0),
  interest_rate REAL NOT NULL DEFAULT 0,      -- % de interés total del préstamo
  frequency TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
  installments_count INTEGER NOT NULL CHECK (installments_count > 0),
  installment_amount REAL NOT NULL,
  total_amount REAL NOT NULL,
  start_date TEXT NOT NULL,
  skip_sundays INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paid','cancelled')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_loans_tenant ON loans(tenant_id, status);
CREATE INDEX idx_loans_client ON loans(client_id);

CREATE TABLE installments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  amount REAL NOT NULL,
  paid_amount REAL NOT NULL DEFAULT 0,
  paid_at TEXT
);
CREATE INDEX idx_inst_loan ON installments(loan_id, number);
CREATE INDEX idx_inst_tenant_due ON installments(tenant_id, due_date);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  loan_id INTEGER NOT NULL REFERENCES loans(id),
  client_id INTEGER NOT NULL REFERENCES clients(id),
  amount REAL NOT NULL CHECK (amount > 0),
  date TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'efectivo',
  note TEXT,
  user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_payments_tenant ON payments(tenant_id, date);
CREATE INDEX idx_payments_loan ON payments(loan_id);

-- Empeños: lo que el cliente deja como garantía.
CREATE TABLE collaterals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  client_id INTEGER NOT NULL REFERENCES clients(id),
  loan_id INTEGER REFERENCES loans(id),
  description TEXT NOT NULL,
  estimated_value REAL,
  photo TEXT,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','returned','sold')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_collaterals_tenant ON collaterals(tenant_id, status);
