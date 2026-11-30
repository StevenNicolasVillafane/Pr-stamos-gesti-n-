-- El administrador de la plataforma puede entrar al sistema de un prestamista.
-- Se guarda en su sesión a qué negocio entró.
ALTER TABLE sessions ADD COLUMN acting_tenant_id INTEGER REFERENCES tenants(id) ON DELETE SET NULL;
