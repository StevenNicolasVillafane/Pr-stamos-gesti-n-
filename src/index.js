// Punto de entrada del Worker: recibe cada pedido a /api/... y responde.
// Todo lo demás (pantallas, estilos) lo sirve Cloudflare desde la carpeta /public.
import { HttpError, json, readJson, money, text, requiredText, image, isoDate, today, round2, monthStart } from './util.js';
import { login, logout, logoutAllOf, currentUser, sessionCookie, hashPassword, validatePassword, validateUsername } from './auth.js';
import { buildPlan, reallocate, loanSummarySQL, decorateLoan } from './loans.js';
import { seedDemo } from './demo.js';
import { ensureSchema } from './migrate.js';

const routes = [];
const route = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '(\\d+)')) + '$');
  routes.push({ method, re, keys, handler, ...opts });
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      await ensureSchema(env.DB);
      for (const r of routes) {
        if (r.method !== request.method) continue;
        const m = url.pathname.match(r.re);
        if (!m) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
        let user = null;
        if (!r.public) {
          user = await currentUser(env, request);
          if (!user) throw new HttpError(401, 'Tenés que iniciar sesión');
          if (r.role === 'super' && !user.is_super) throw new HttpError(403, 'No tenés permiso');
          if (r.role !== 'super' && user.role === 'super' && !r.any) throw new HttpError(403, 'Esta sección es para prestamistas');
          if (r.role === 'owner' && user.role !== 'owner') throw new HttpError(403, 'Solo el dueño de la cuenta puede hacer esto');
        }
        const ctx = { request, env, url, params, user, db: env.DB, tid: user?.tenant_id, today: today(user?.timezone || undefined) };
        return await r.handler(ctx);
      }
      throw new HttpError(404, 'No encontrado');
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Ocurrió un error inesperado. Probá de nuevo.' }, 500);
    }
  },
};

const mustFind = (row, what = 'el registro') => {
  if (!row) throw new HttpError(404, `No se encontró ${what}`);
  return row;
};

/* ───────────── Configuración inicial y acceso ───────────── */

route('GET', '/api/setup', async ({ db, env }) => {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'super'").first();
  return json({ needed: row.n === 0, keyConfigured: Boolean(env.SETUP_KEY) });
}, { public: true });

route('POST', '/api/setup', async ({ db, env, request }) => {
  const body = await readJson(request);
  const row = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'super'").first();
  if (row.n > 0) throw new HttpError(409, 'La plataforma ya fue configurada');
  if (!env.SETUP_KEY || body.setup_key !== env.SETUP_KEY) throw new HttpError(403, 'La clave de instalación no es correcta');
  const username = validateUsername(body.username);
  const { hash, salt } = await hashPassword(validatePassword(body.password));
  await db.prepare("INSERT INTO users (tenant_id, username, name, pass_hash, pass_salt, role) VALUES (NULL, ?, ?, ?, ?, 'super')")
    .bind(username, requiredText(body.name, 'nombre', 100), hash, salt).run();
  return json({ ok: true });
}, { public: true });

route('POST', '/api/login', async ({ env, request }) => {
  const body = await readJson(request);
  const token = await login(env, body.username, body.password);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token, request) });
}, { public: true });

route('POST', '/api/logout', async ({ env, request, user }) => {
  await logout(env, user.token);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(null, request) });
}, { any: true });

route('GET', '/api/me', async ({ db, user }) => {
  const tenant = user.tenant_id
    ? await db.prepare('SELECT id, name, logo, currency, timezone, default_interest_mode, default_interest_rate, default_late_rate, whatsapp_on_payment, accent FROM tenants WHERE id = ?').bind(user.tenant_id).first()
    : null;
  return json({ user: { id: user.id, username: user.username, name: user.name, role: user.role, admin: user.is_super, own: !!user.is_super && user.tenant_id === user.home_tenant_id }, tenant });
}, { any: true });

route('POST', '/api/me/password', async ({ db, request, user, env }) => {
  const body = await readJson(request);
  const row = await db.prepare('SELECT pass_hash, pass_salt FROM users WHERE id = ?').bind(user.id).first();
  const { hash } = await hashPassword(String(body.current || ''), row.pass_salt);
  if (hash !== row.pass_hash) throw new HttpError(400, 'La contraseña actual no es correcta');
  const next = await hashPassword(validatePassword(body.password));
  await db.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(next.hash, next.salt, user.id).run();
  await logoutAllOf(env, user.id);
  return json({ ok: true });
}, { any: true });

/* ───────────── Administración de la plataforma (vos) ───────────── */

route('GET', '/api/admin/tenants', async ({ db }) => {
  const { results } = await db.prepare(`
    SELECT t.id, t.name, t.active, t.created_at, t.logo,
      (SELECT username FROM users u WHERE u.tenant_id = t.id AND u.role = 'owner' ORDER BY id LIMIT 1) AS owner_username,
      (SELECT COUNT(*) FROM clients c WHERE c.tenant_id = t.id) AS clients,
      (SELECT COUNT(*) FROM loans l WHERE l.tenant_id = t.id AND l.status = 'active') AS active_loans
    FROM tenants t
    WHERE t.id NOT IN (SELECT home_tenant_id FROM users WHERE home_tenant_id IS NOT NULL)
    ORDER BY t.created_at DESC`).all();
  return json({ tenants: results });
}, { role: 'super' });

route('POST', '/api/admin/tenants', async ({ db, request }) => {
  const body = await readJson(request);
  const name = requiredText(body.name, 'nombre del negocio', 100);
  const username = validateUsername(body.username);
  const exists = await db.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first();
  if (exists) throw new HttpError(409, 'Ese nombre de usuario ya existe');
  const { hash, salt } = await hashPassword(validatePassword(body.password));
  const t = await db.prepare('INSERT INTO tenants (name, logo) VALUES (?, ?) RETURNING id').bind(name, image(body.logo) ?? null).first();
  await db.prepare("INSERT INTO users (tenant_id, username, name, pass_hash, pass_salt, role) VALUES (?, ?, ?, ?, ?, 'owner')")
    .bind(t.id, username, requiredText(body.owner_name, 'nombre del dueño', 100), hash, salt).run();
  return json({ id: t.id }, 201);
}, { role: 'super' });

route('PUT', '/api/admin/tenants/:id', async ({ db, request, params }) => {
  const body = await readJson(request);
  mustFind(await db.prepare('SELECT id FROM tenants WHERE id = ?').bind(params.id).first(), 'el prestamista');
  if (body.active !== undefined) {
    await db.prepare('UPDATE tenants SET active = ? WHERE id = ?').bind(body.active ? 1 : 0, params.id).run();
    if (!body.active) {
      await db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE tenant_id = ?)').bind(params.id).run();
    }
  }
  if (body.name !== undefined) {
    await db.prepare('UPDATE tenants SET name = ? WHERE id = ?').bind(requiredText(body.name, 'nombre', 100), params.id).run();
  }
  return json({ ok: true });
}, { role: 'super' });

// Eliminar un prestamista con todos sus datos. No se puede deshacer:
// hay que escribir el nombre exacto del negocio para confirmar.
route('DELETE', '/api/admin/tenants/:id', async ({ db, request, params }) => {
  const body = await readJson(request);
  const t = mustFind(await db.prepare('SELECT id, name FROM tenants WHERE id = ?').bind(params.id).first(), 'el prestamista');
  if (String(body.confirm || '').trim().toLowerCase() !== t.name.trim().toLowerCase()) {
    throw new HttpError(400, 'Escribí el nombre del negocio exactamente igual para confirmar');
  }
  const home = await db.prepare('SELECT 1 FROM users WHERE home_tenant_id = ?').bind(t.id).first();
  if (home) throw new HttpError(400, 'Este es tu propio sistema y no se puede eliminar desde acá');
  const id = t.id;
  await db.batch([
    db.prepare('UPDATE sessions SET acting_tenant_id = NULL WHERE acting_tenant_id = ?').bind(id),
    db.prepare('DELETE FROM payments WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM installments WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM collaterals WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM loans WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM capital_movements WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM clients WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE tenant_id = ?)').bind(id),
    db.prepare('UPDATE payments SET user_id = NULL WHERE user_id IN (SELECT id FROM users WHERE tenant_id = ?)').bind(id),
    db.prepare('DELETE FROM users WHERE tenant_id = ?').bind(id),
    db.prepare('DELETE FROM tenants WHERE id = ?').bind(id),
  ]);
  return json({ ok: true });
}, { role: 'super' });

// Entrar al sistema de un prestamista (y volver a la administración).
route('POST', '/api/admin/tenants/:id/enter', async ({ db, params, user }) => {
  const t = mustFind(await db.prepare('SELECT id, active FROM tenants WHERE id = ?').bind(params.id).first(), 'el prestamista');
  if (!t.active) throw new HttpError(400, 'La cuenta está suspendida. Reactivala para entrar.');
  await db.prepare('UPDATE sessions SET acting_tenant_id = ? WHERE token_hash = ?').bind(t.id, user.tokenHash).run();
  return json({ ok: true });
}, { role: 'super' });

// "Ver sistema": el administrador entra a su propio sistema (se crea la primera vez).
route('POST', '/api/admin/my-system', async ({ db, user }) => {
  let id = user.home_tenant_id;
  const t = id ? await db.prepare('SELECT id FROM tenants WHERE id = ?').bind(id).first() : null;
  if (!t) {
    const created = await db.prepare("INSERT INTO tenants (name) VALUES ('Mi sistema') RETURNING id").first();
    id = created.id;
    await db.prepare('UPDATE users SET home_tenant_id = ? WHERE id = ?').bind(id, user.id).run();
  }
  await db.batch([
    db.prepare('UPDATE tenants SET active = 1 WHERE id = ?').bind(id),
    db.prepare('UPDATE sessions SET acting_tenant_id = ? WHERE token_hash = ?').bind(id, user.tokenHash),
  ]);
  return json({ ok: true });
}, { role: 'super' });

route('POST', '/api/admin/exit', async ({ db, user }) => {
  if (!user.is_super) throw new HttpError(403, 'No tenés permiso');
  await db.prepare('UPDATE sessions SET acting_tenant_id = NULL WHERE token_hash = ?').bind(user.tokenHash).run();
  return json({ ok: true });
}, { any: true });

route('POST', '/api/admin/tenants/:id/reset-password', async ({ db, request, params, env }) => {
  const body = await readJson(request);
  const owner = mustFind(
    await db.prepare("SELECT id FROM users WHERE tenant_id = ? AND role = 'owner' ORDER BY id LIMIT 1").bind(params.id).first(),
    'el dueño',
  );
  const { hash, salt } = await hashPassword(validatePassword(body.password));
  await db.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(hash, salt, owner.id).run();
  await logoutAllOf(env, owner.id);
  return json({ ok: true });
}, { role: 'super' });

/* ───────────── Mi negocio: nombre, logo y usuarios ───────────── */

route('PUT', '/api/tenant', async ({ db, request, tid }) => {
  const body = await readJson(request);
  const name = requiredText(body.name, 'nombre del negocio', 100);
  const logo = image(body.logo);
  const cur = await db.prepare('SELECT * FROM tenants WHERE id = ?').bind(tid).first();
  const mode = body.default_interest_mode === undefined ? cur.default_interest_mode : interestMode(body.default_interest_mode);
  const rate = body.default_interest_rate === undefined ? cur.default_interest_rate : percent(body.default_interest_rate, 'interés');
  const late = body.default_late_rate === undefined ? cur.default_late_rate : percent(body.default_late_rate, 'recargo por mora', 100);
  const wa = body.whatsapp_on_payment === undefined ? cur.whatsapp_on_payment : body.whatsapp_on_payment ? 1 : 0;
  const accent = body.accent === undefined ? cur.accent : ACCENTS.includes(body.accent) ? body.accent : null;
  if (!accent) throw new HttpError(400, 'Color no válido');
  await db.prepare(`UPDATE tenants SET name = ?, logo = ?, default_interest_mode = ?, default_interest_rate = ?, default_late_rate = ?, whatsapp_on_payment = ?, accent = ? WHERE id = ?`)
    .bind(name, logo === undefined ? cur.logo : logo, mode, rate, late, wa, accent, tid).run();
  return json({ ok: true });
}, { role: 'owner' });

route('GET', '/api/users', async ({ db, tid }) => {
  const { results } = await db.prepare('SELECT id, username, name, role, active, created_at FROM users WHERE tenant_id = ? ORDER BY id').bind(tid).all();
  return json({ users: results });
}, { role: 'owner' });

route('POST', '/api/users', async ({ db, request, tid }) => {
  const body = await readJson(request);
  const username = validateUsername(body.username);
  if (await db.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first()) throw new HttpError(409, 'Ese nombre de usuario ya existe');
  const { hash, salt } = await hashPassword(validatePassword(body.password));
  const role = body.role === 'owner' ? 'owner' : 'staff';
  await db.prepare('INSERT INTO users (tenant_id, username, name, pass_hash, pass_salt, role) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(tid, username, requiredText(body.name, 'nombre', 100), hash, salt, role).run();
  return json({ ok: true }, 201);
}, { role: 'owner' });

route('PUT', '/api/users/:id', async ({ db, request, tid, params, user, env }) => {
  const body = await readJson(request);
  mustFind(await db.prepare('SELECT id FROM users WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el usuario');
  if (params.id === user.id && body.active === false) throw new HttpError(400, 'No podés desactivar tu propio usuario');
  if (body.active !== undefined) {
    await db.prepare('UPDATE users SET active = ? WHERE id = ?').bind(body.active ? 1 : 0, params.id).run();
    if (!body.active) await logoutAllOf(env, params.id);
  }
  if (body.password) {
    const { hash, salt } = await hashPassword(validatePassword(body.password));
    await db.prepare('UPDATE users SET pass_hash = ?, pass_salt = ? WHERE id = ?').bind(hash, salt, params.id).run();
    await logoutAllOf(env, params.id);
  }
  return json({ ok: true });
}, { role: 'owner' });

route('POST', '/api/tenant/demo', async ({ db, tid, today: t }) => {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM clients WHERE tenant_id = ?').bind(tid).first();
  if (row.n > 0) throw new HttpError(409, 'Los datos de ejemplo solo se pueden cargar en una cuenta vacía');
  await seedDemo({ db, tid, today: t, buildPlan, reallocate });
  return json({ ok: true });
}, { role: 'owner' });

/* ───────────── Panel ───────────── */

route('GET', '/api/dashboard', async ({ db, tid, today: t }) => {
  const ms = monthStart(t);
  const [cap, lent, pays, loansRes, dueToday, paidToday, month] = await Promise.all([
    db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN type='deposit' THEN amount END),0) AS deposits,
        COALESCE(SUM(CASE WHEN type='withdraw' THEN amount END),0) AS withdrawals
      FROM capital_movements WHERE tenant_id = ?`).bind(tid).first(),
    db.prepare("SELECT COALESCE(SUM(principal),0) AS v FROM loans WHERE tenant_id = ? AND status != 'cancelled'").bind(tid).first(),
    db.prepare('SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE tenant_id = ?').bind(tid).first(),
    db.prepare(loanSummarySQL("l.status = 'active'")).bind(t, tid).all(),
    db.prepare(`SELECT i.id, i.loan_id, i.number, i.due_date, i.amount, i.paid_amount, c.name AS client_name, c.id AS client_id, c.phone AS client_phone, l.installments_count
        FROM installments i JOIN loans l ON l.id = i.loan_id JOIN clients c ON c.id = l.client_id
        WHERE i.tenant_id = ? AND l.status = 'active' AND i.due_date = ? AND i.paid_amount < i.amount - 0.004
        ORDER BY c.name`).bind(tid, t).all(),
    db.prepare('SELECT COALESCE(SUM(amount),0) AS v, COUNT(*) AS n FROM payments WHERE tenant_id = ? AND date = ?').bind(tid, t).first(),
    db.prepare(`SELECT COALESCE(SUM(p.amount),0) AS collected,
        COALESCE(SUM(CASE WHEN p.kind = 'late_fee' THEN p.amount ELSE p.amount * (l.total_amount - l.principal) / l.total_amount END),0) AS profit
      FROM payments p JOIN loans l ON l.id = p.loan_id WHERE p.tenant_id = ? AND p.date >= ?`).bind(tid, ms).first(),
  ]);
  const loans = loansRes.results.map((l) => decorateLoan(l, t));
  const available = round2(cap.deposits - cap.withdrawals - lent.v + pays.v);
  const onStreet = round2(loans.reduce((s, l) => s + l.principal_out, 0));
  const receivable = round2(loans.reduce((s, l) => s + l.balance, 0));
  const late = loans.filter((l) => l.state === 'en_mora');
  const overdue = round2(late.reduce((s, l) => s + l.overdue_amount, 0));
  const lateClients = new Set(late.map((l) => l.client_id)).size;
  const activeClients = new Set(loans.map((l) => l.client_id)).size;
  return json({
    today: t,
    capital: { available, on_street: onStreet, receivable, deposits: cap.deposits, withdrawals: cap.withdrawals },
    overdue: { amount: overdue, clients: lateClients, loans: late.length },
    today_stats: {
      to_collect: round2(dueToday.results.reduce((s, i) => s + i.amount - i.paid_amount, 0)),
      to_collect_count: dueToday.results.length,
      collected: round2(paidToday.v),
      collected_count: paidToday.n,
    },
    month: { collected: round2(month.collected), profit: round2(month.profit) },
    active_loans: loans.length,
    active_clients: activeClients,
    due_today: dueToday.results.map((i) => ({ ...i, pending: round2(i.amount - i.paid_amount) })),
    late: late.sort((a, b) => b.days_late - a.days_late).slice(0, 10).map(slimLoan),
  });
});

const ACCENTS = ['verde', 'azul', 'petroleo', 'dorado', 'grafito'];

function interestMode(v) {
  if (v !== 'total' && v !== 'per_period') throw new HttpError(400, 'Elegí cómo se calcula el interés');
  return v;
}
function percent(v, field, max = 1000) {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new HttpError(400, `El ${field} no es válido`);
  return round2(n);
}

const slimLoan = (l) => {
  const { client_photo, ...rest } = l;
  return rest;
};

/* ───────────── Clientes ───────────── */

function clientInput(body) {
  return {
    name: requiredText(body.name, 'nombre', 120),
    dni: text(body.dni, 20),
    phone: text(body.phone, 40),
    whatsapp: text(body.whatsapp, 40),
    address: text(body.address, 200),
    notes: text(body.notes, 2000),
    photo: image(body.photo),
  };
}

route('GET', '/api/clients', async ({ db, tid, today: t, url }) => {
  const q = (url.searchParams.get('q') || '').trim();
  const like = `%${q}%`;
  const [{ results: clients }, { results: loans }] = await Promise.all([
    db.prepare(`SELECT id, name, dni, phone, address, photo, created_at FROM clients
        WHERE tenant_id = ? AND (? = '' OR name LIKE ? OR dni LIKE ? OR phone LIKE ?) ORDER BY name COLLATE NOCASE`)
      .bind(tid, q, like, like, like).all(),
    db.prepare(loanSummarySQL("l.status = 'active'")).bind(t, tid).all(),
  ]);
  const byClient = new Map();
  for (const l of loans.map((x) => decorateLoan(x, t))) {
    const c = byClient.get(l.client_id) || { balance: 0, overdue: 0, days_late: 0, loans: 0 };
    c.balance = round2(c.balance + l.balance);
    c.overdue = round2(c.overdue + l.overdue_amount);
    c.days_late = Math.max(c.days_late, l.days_late);
    c.loans++;
    byClient.set(l.client_id, c);
  }
  return json({
    clients: clients.map((c) => {
      const s = byClient.get(c.id) || { balance: 0, overdue: 0, days_late: 0, loans: 0 };
      return { ...c, ...s, state: s.loans === 0 ? 'sin_deuda' : s.overdue > 0 ? 'en_mora' : 'al_dia' };
    }),
  });
});

route('POST', '/api/clients', async ({ db, request, tid }) => {
  const c = clientInput(await readJson(request));
  const row = await db.prepare('INSERT INTO clients (tenant_id, name, dni, phone, whatsapp, address, notes, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
    .bind(tid, c.name, c.dni, c.phone, c.whatsapp, c.address, c.notes, c.photo ?? null).first();
  return json({ id: row.id }, 201);
});

route('GET', '/api/clients/:id', async ({ db, tid, params, today: t }) => {
  const client = mustFind(await db.prepare('SELECT * FROM clients WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el cliente');
  const [{ results: loans }, { results: collaterals }, { results: payments }] = await Promise.all([
    db.prepare(loanSummarySQL('l.client_id = ?3') + ' ORDER BY l.created_at DESC').bind(t, tid, params.id).all(),
    db.prepare('SELECT id, loan_id, description, estimated_value, status, notes, created_at, photo FROM collaterals WHERE tenant_id = ? AND client_id = ? ORDER BY id DESC').bind(tid, params.id).all(),
    db.prepare('SELECT id, loan_id, amount, date, method, note, kind FROM payments WHERE tenant_id = ? AND client_id = ? ORDER BY date DESC, id DESC LIMIT 50').bind(tid, params.id).all(),
  ]);
  return json({ client, loans: loans.map((l) => slimLoan(decorateLoan(l, t))), collaterals, payments });
});

route('PUT', '/api/clients/:id', async ({ db, request, tid, params }) => {
  const c = clientInput(await readJson(request));
  mustFind(await db.prepare('SELECT id FROM clients WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el cliente');
  const setPhoto = c.photo !== undefined;
  await db.prepare(`UPDATE clients SET name = ?, dni = ?, phone = ?, whatsapp = ?, address = ?, notes = ?${setPhoto ? ', photo = ?' : ''} WHERE id = ? AND tenant_id = ?`)
    .bind(...[c.name, c.dni, c.phone, c.whatsapp, c.address, c.notes, ...(setPhoto ? [c.photo] : []), params.id, tid]).run();
  return json({ ok: true });
});

route('DELETE', '/api/clients/:id', async ({ db, tid, params }) => {
  mustFind(await db.prepare('SELECT id FROM clients WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el cliente');
  const has = await db.prepare('SELECT (SELECT COUNT(*) FROM loans WHERE client_id = ?1) + (SELECT COUNT(*) FROM collaterals WHERE client_id = ?1) AS n').bind(params.id).first();
  if (has.n > 0) throw new HttpError(409, 'No se puede borrar un cliente que tiene préstamos o empeños');
  await db.prepare('DELETE FROM clients WHERE id = ? AND tenant_id = ?').bind(params.id, tid).run();
  return json({ ok: true });
});

/* ───────────── Préstamos ───────────── */

function loanInput(body) {
  const frequency = ['daily', 'weekly', 'monthly'].includes(body.frequency) ? body.frequency : null;
  if (!frequency) throw new HttpError(400, 'Elegí si el préstamo es diario, semanal o mensual');
  const n = Number(body.installments_count);
  if (!Number.isInteger(n) || n < 1 || n > 400) throw new HttpError(400, 'La cantidad de cuotas debe ser entre 1 y 400');
  return {
    client_id: Number(body.client_id),
    principal: money(body.principal, 'monto prestado'),
    interest_rate: percent(body.interest_rate, 'interés'),
    interest_mode: interestMode(body.interest_mode ?? 'total'),
    late_rate: percent(body.late_rate, 'recargo por mora', 100),
    installments_count: n,
    frequency,
    start_date: isoDate(body.start_date, 'fecha del préstamo'),
    skip_sundays: frequency === 'daily' && body.skip_sundays ? 1 : 0,
    notes: text(body.notes, 2000),
  };
}

route('POST', '/api/loans/preview', async ({ request }) => {
  const l = loanInput({ client_id: 0, ...(await readJson(request)) });
  const plan = buildPlan(l);
  return json(plan);
});

route('GET', '/api/loans', async ({ db, tid, today: t, url }) => {
  const status = url.searchParams.get('status') || 'active';
  const where = status === 'all' ? '1=1' : status === 'paid' ? "l.status = 'paid'" : "l.status = 'active'";
  const { results } = await db.prepare(loanSummarySQL(where) + ' ORDER BY l.created_at DESC LIMIT 500').bind(t, tid).all();
  let loans = results.map((l) => slimLoan(decorateLoan(l, t)));
  if (url.searchParams.get('state') === 'en_mora') loans = loans.filter((l) => l.state === 'en_mora').sort((a, b) => b.days_late - a.days_late);
  return json({ loans });
});

route('POST', '/api/loans', async ({ db, request, tid }) => {
  const body = await readJson(request);
  const l = loanInput(body);
  mustFind(await db.prepare('SELECT id FROM clients WHERE id = ? AND tenant_id = ?').bind(l.client_id, tid).first(), 'el cliente');
  const plan = buildPlan(l);
  const row = await db.prepare(`INSERT INTO loans (tenant_id, client_id, principal, interest_rate, interest_mode, late_rate, frequency, installments_count, installment_amount, total_amount, start_date, skip_sundays, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(tid, l.client_id, l.principal, l.interest_rate, l.interest_mode, l.late_rate, l.frequency, l.installments_count, plan.installment_amount, plan.total, l.start_date, l.skip_sundays, l.notes).first();
  await db.batch(plan.items.map((i) =>
    db.prepare('INSERT INTO installments (tenant_id, loan_id, number, due_date, amount) VALUES (?, ?, ?, ?, ?)').bind(tid, row.id, i.number, i.due_date, i.amount)));
  // Empeño opcional cargado junto con el préstamo
  if (body.collateral && text(body.collateral.description)) {
    await db.prepare('INSERT INTO collaterals (tenant_id, client_id, loan_id, description, estimated_value, photo) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(tid, l.client_id, row.id, text(body.collateral.description, 300),
        body.collateral.estimated_value ? money(body.collateral.estimated_value, 'valor estimado') : null, image(body.collateral.photo) ?? null).run();
  }
  return json({ id: row.id }, 201);
});

route('GET', '/api/loans/:id', async ({ db, tid, params, today: t }) => {
  const loan = mustFind(await db.prepare(loanSummarySQL('l.id = ?3')).bind(t, tid, params.id).first(), 'el préstamo');
  const [{ results: installments }, { results: payments }, { results: collaterals }] = await Promise.all([
    db.prepare('SELECT * FROM installments WHERE loan_id = ? AND tenant_id = ? ORDER BY number').bind(params.id, tid).all(),
    db.prepare(`SELECT p.*, u.name AS user_name FROM payments p LEFT JOIN users u ON u.id = p.user_id
        WHERE p.loan_id = ? AND p.tenant_id = ? ORDER BY p.date DESC, p.id DESC`).bind(params.id, tid).all(),
    db.prepare('SELECT id, description, estimated_value, status, photo FROM collaterals WHERE loan_id = ? AND tenant_id = ?').bind(params.id, tid).all(),
  ]);
  return json({
    loan: slimLoan(decorateLoan(loan, t)),
    installments: installments.map((i) => ({
      ...i,
      state: i.paid_amount >= i.amount - 0.004 ? 'pagada' : i.due_date < t ? 'vencida' : i.due_date === t ? 'hoy' : i.paid_amount > 0 ? 'parcial' : 'pendiente',
    })),
    payments,
    collaterals,
  });
});

route('DELETE', '/api/loans/:id', async ({ db, tid, params }) => {
  mustFind(await db.prepare('SELECT id FROM loans WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el préstamo');
  const p = await db.prepare('SELECT COUNT(*) AS n FROM payments WHERE loan_id = ?').bind(params.id).first();
  if (p.n > 0) throw new HttpError(409, 'No se puede borrar un préstamo que ya tiene pagos. Borrá primero los pagos.');
  await db.batch([
    db.prepare('UPDATE collaterals SET loan_id = NULL WHERE loan_id = ? AND tenant_id = ?').bind(params.id, tid),
    db.prepare('DELETE FROM installments WHERE loan_id = ? AND tenant_id = ?').bind(params.id, tid),
    db.prepare('DELETE FROM loans WHERE id = ? AND tenant_id = ?').bind(params.id, tid),
  ]);
  return json({ ok: true });
}, { role: 'owner' });

/* ───────────── Pagos ───────────── */

route('POST', '/api/loans/:id/payments', async ({ db, request, tid, params, user, today: t, env }) => {
  const body = await readJson(request);
  const loan = decorateLoan(mustFind(await db.prepare(loanSummarySQL('l.id = ?3')).bind(t, tid, params.id).first(), 'el préstamo'), t);
  const amount = money(body.amount ?? 0, 'monto del pago', { allowZero: true });
  const lateFee = money(body.late_fee ?? 0, 'recargo', { allowZero: true });
  if (amount === 0 && lateFee === 0) throw new HttpError(400, 'Ingresá el monto que te pagó');
  if (amount > loan.balance + 0.004) throw new HttpError(400, `El pago supera lo que se debe (${loan.balance})`);
  const date = body.date ? isoDate(body.date, 'fecha del pago') : t;
  const method = ['efectivo', 'transferencia', 'otro'].includes(body.method) ? body.method : 'efectivo';
  const note = text(body.note, 300);
  const insert = (amt, kind) => db.prepare('INSERT INTO payments (tenant_id, loan_id, client_id, amount, date, method, note, user_id, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(tid, loan.id, loan.client_id, amt, date, method, note, user.id, kind);
  const stmts = [];
  if (amount > 0) stmts.push(insert(amount, 'installment'));
  if (lateFee > 0) stmts.push(insert(lateFee, 'late_fee'));
  await db.batch(stmts);
  await reallocate(env, tid, loan.id);
  // Datos para el comprobante que se manda por WhatsApp.
  const after = decorateLoan(await db.prepare(loanSummarySQL('l.id = ?3')).bind(t, tid, loan.id).first(), t);
  const client = await db.prepare('SELECT name, phone, whatsapp FROM clients WHERE id = ?').bind(loan.client_id).first();
  return json({
    ok: true,
    receipt: {
      client_name: client.name, whatsapp: client.whatsapp || client.phone, amount, late_fee: lateFee, date, method,
      balance: after.balance, paid_count: after.paid_count, installments_count: after.installments_count,
      next_due: after.next_due, status: after.status, overdue_amount: after.overdue_amount,
    },
  }, 201);
});

route('GET', '/api/payments', async ({ db, tid, url, today: t }) => {
  const from = url.searchParams.get('from') ? isoDate(url.searchParams.get('from')) : monthStart(t);
  const to = url.searchParams.get('to') ? isoDate(url.searchParams.get('to')) : t;
  const { results } = await db.prepare(`SELECT p.id, p.loan_id, p.client_id, p.amount, p.date, p.method, p.note, p.kind, c.name AS client_name, u.name AS user_name
      FROM payments p JOIN clients c ON c.id = p.client_id LEFT JOIN users u ON u.id = p.user_id
      WHERE p.tenant_id = ? AND p.date BETWEEN ? AND ? ORDER BY p.date DESC, p.id DESC LIMIT 1000`).bind(tid, from, to).all();
  return json({ from, to, total: round2(results.reduce((s, p) => s + p.amount, 0)), payments: results });
});

route('DELETE', '/api/payments/:id', async ({ db, tid, params, env }) => {
  const p = mustFind(await db.prepare('SELECT loan_id FROM payments WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el pago');
  await db.prepare('DELETE FROM payments WHERE id = ? AND tenant_id = ?').bind(params.id, tid).run();
  await reallocate(env, tid, p.loan_id);
  return json({ ok: true });
}, { role: 'owner' });

/* ───────────── Empeños ───────────── */

route('GET', '/api/collaterals', async ({ db, tid, url }) => {
  const status = url.searchParams.get('status') || 'held';
  const { results } = await db.prepare(`SELECT g.id, g.client_id, g.loan_id, g.description, g.estimated_value, g.status, g.notes, g.photo, g.created_at,
        c.name AS client_name, l.status AS loan_status
      FROM collaterals g JOIN clients c ON c.id = g.client_id LEFT JOIN loans l ON l.id = g.loan_id
      WHERE g.tenant_id = ? AND (? = 'all' OR g.status = ?) ORDER BY g.id DESC`).bind(tid, status, status).all();
  return json({ collaterals: results });
});

route('POST', '/api/collaterals', async ({ db, request, tid }) => {
  const body = await readJson(request);
  const clientId = Number(body.client_id);
  mustFind(await db.prepare('SELECT id FROM clients WHERE id = ? AND tenant_id = ?').bind(clientId, tid).first(), 'el cliente');
  let loanId = body.loan_id ? Number(body.loan_id) : null;
  if (loanId) mustFind(await db.prepare('SELECT id FROM loans WHERE id = ? AND tenant_id = ? AND client_id = ?').bind(loanId, tid, clientId).first(), 'el préstamo');
  const row = await db.prepare('INSERT INTO collaterals (tenant_id, client_id, loan_id, description, estimated_value, photo, notes) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id')
    .bind(tid, clientId, loanId, requiredText(body.description, 'qué dejó', 300),
      body.estimated_value ? money(body.estimated_value, 'valor estimado') : null, image(body.photo) ?? null, text(body.notes, 1000)).first();
  return json({ id: row.id }, 201);
});

route('PUT', '/api/collaterals/:id', async ({ db, request, tid, params }) => {
  const body = await readJson(request);
  mustFind(await db.prepare('SELECT id FROM collaterals WHERE id = ? AND tenant_id = ?').bind(params.id, tid).first(), 'el empeño');
  const status = ['held', 'returned', 'sold'].includes(body.status) ? body.status : null;
  if (!status) throw new HttpError(400, 'Estado no válido');
  await db.prepare('UPDATE collaterals SET status = ? WHERE id = ? AND tenant_id = ?').bind(status, params.id, tid).run();
  return json({ ok: true });
});

route('DELETE', '/api/collaterals/:id', async ({ db, tid, params }) => {
  await db.prepare('DELETE FROM collaterals WHERE id = ? AND tenant_id = ?').bind(params.id, tid).run();
  return json({ ok: true });
}, { role: 'owner' });

/* ───────────── Capital ───────────── */

route('GET', '/api/capital', async ({ db, tid }) => {
  const { results } = await db.prepare('SELECT id, type, amount, note, date FROM capital_movements WHERE tenant_id = ? ORDER BY date DESC, id DESC LIMIT 200').bind(tid).all();
  return json({ movements: results });
});

route('POST', '/api/capital', async ({ db, request, tid, today: t }) => {
  const body = await readJson(request);
  const type = body.type === 'withdraw' ? 'withdraw' : 'deposit';
  await db.prepare('INSERT INTO capital_movements (tenant_id, type, amount, note, date) VALUES (?, ?, ?, ?, ?)')
    .bind(tid, type, money(body.amount), text(body.note, 300), body.date ? isoDate(body.date) : t).run();
  return json({ ok: true }, 201);
}, { role: 'owner' });

route('DELETE', '/api/capital/:id', async ({ db, tid, params }) => {
  await db.prepare('DELETE FROM capital_movements WHERE id = ? AND tenant_id = ?').bind(params.id, tid).run();
  return json({ ok: true });
}, { role: 'owner' });
