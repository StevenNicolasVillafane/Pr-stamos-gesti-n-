-- El sistema propio del administrador (para sus propios préstamos).
ALTER TABLE users ADD COLUMN home_tenant_id INTEGER REFERENCES tenants(id) ON DELETE SET NULL;
