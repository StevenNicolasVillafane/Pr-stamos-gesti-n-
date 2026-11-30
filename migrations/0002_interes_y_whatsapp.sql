-- Interés configurable por prestamista y por préstamo, recargo por mora y WhatsApp.

-- Valores por defecto de cada prestamista (se pueden cambiar en cada préstamo).
ALTER TABLE tenants ADD COLUMN default_interest_mode TEXT NOT NULL DEFAULT 'total';  -- 'total' o 'per_period'
ALTER TABLE tenants ADD COLUMN default_interest_rate REAL NOT NULL DEFAULT 20;
ALTER TABLE tenants ADD COLUMN default_late_rate REAL NOT NULL DEFAULT 0;            -- % por día sobre lo vencido
ALTER TABLE tenants ADD COLUMN whatsapp_on_payment INTEGER NOT NULL DEFAULT 1;       -- abrir WhatsApp al cobrar

ALTER TABLE clients ADD COLUMN whatsapp TEXT;

-- 'total': el % se aplica una vez sobre todo el préstamo.
-- 'per_period': el % se aplica por cada día, semana o mes (según la frecuencia).
ALTER TABLE loans ADD COLUMN interest_mode TEXT NOT NULL DEFAULT 'total';
ALTER TABLE loans ADD COLUMN late_rate REAL NOT NULL DEFAULT 0;

-- 'installment': paga cuotas. 'late_fee': paga recargo por mora (no descuenta cuotas).
ALTER TABLE payments ADD COLUMN kind TEXT NOT NULL DEFAULT 'installment';
