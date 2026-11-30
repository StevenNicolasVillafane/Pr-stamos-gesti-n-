-- Color de acento elegido por cada prestamista (verde, azul, petroleo, dorado o grafito).
ALTER TABLE tenants ADD COLUMN accent TEXT NOT NULL DEFAULT 'verde';
