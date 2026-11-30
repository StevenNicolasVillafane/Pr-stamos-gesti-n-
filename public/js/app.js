// Aplicación: rutas, estructura de pantalla y todas las vistas.
import {
  state, api, esc, fmtMoney, fmtDate, relDays, FREQ, STATE_LABEL, COLLATERAL_LABEL, initials, avatar, pill,
  todayISO, waLink, icon, toast, sheet, confirmSheet, handleSubmit, photoPicker, photoField, parseAmount, ACCENTS, applyAccent,
} from './lib.js';

const app = document.getElementById('app');
const BRAND_KEY = 'ultimaMarca';

/* ───────────── Rutas ───────────── */
const routes = [
  ['/login', viewLogin, { public: true }],
  ['/instalar', viewSetup, { public: true }],
  ['/', viewDashboard],
  ['/clientes', viewClients],
  ['/clientes/nuevo', viewClientForm],
  ['/clientes/:id', viewClient],
  ['/clientes/:id/editar', viewClientForm],
  ['/prestamos', viewLoans],
  ['/prestamos/nuevo', viewLoanForm],
  ['/prestamos/:id', viewLoan],
  ['/cobros', viewPayments],
  ['/empenos', viewCollaterals],
  ['/capital', viewCapital],
  ['/mas', viewMore],
  ['/admin', viewAdmin, { super: true }],
];

function match(path) {
  for (const [pattern, view, opts = {}] of routes) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '(\\d+)')) + '$');
    const m = path.match(re);
    if (m) return { view, opts, params: Object.fromEntries(keys.map((k, i) => [k, Number(m[i + 1])])) };
  }
  return null;
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, query: new URLSearchParams(qs || '') };
}

export const go = (path) => { location.hash = '#' + path; };

let renderToken = 0;
async function router() {
  const token = ++renderToken;
  const { path, query } = parseHash();
  const m = match(path);
  if (!m) return go('/');

  if (!m.opts.public && !state.me) {
    try {
      const me = await api('/me');
      state.me = me.user;
      state.tenant = me.tenant;
      rememberBrand();
    } catch {
      const setup = await api('/setup').catch(() => ({ needed: false }));
      return go(setup.needed ? '/instalar' : '/login');
    }
  }
  if (state.me?.role === 'super' && !m.opts.super && !m.opts.public) return go('/admin');
  if (m.opts.super && state.me?.role !== 'super') return go('/');

  try {
    await m.view({ params: m.params, query, path, isCurrent: () => token === renderToken });
  } catch (e) {
    if (token !== renderToken) return;
    if (e.status === 401) return;
    const page = document.querySelector('.page') || app;
    page.innerHTML = `<div class="empty">${icon('alert')}${esc(e.message)}<br><br><button class="btn secondary sm" onclick="location.reload()">Reintentar</button></div>`;
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', router);
window.addEventListener('scroll', () => document.querySelector('.topbar')?.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
router();

/* ───────────── Marca del prestamista ───────────── */
function rememberBrand() {
  if (!state.tenant || state.me?.admin) return;
  try { localStorage.setItem(BRAND_KEY, JSON.stringify({ name: state.tenant.name, logo: state.tenant.logo, accent: state.tenant.accent })); } catch { /* sin almacenamiento */ }
  document.title = state.tenant.name;
  applyAccent(state.tenant.accent);
}
function lastBrand() {
  try { return JSON.parse(localStorage.getItem(BRAND_KEY) || 'null'); } catch { return null; }
}
function brandMark(name, logo) {
  return logo ? `<img src="${esc(logo)}" alt="">` : esc(initials(name));
}

/* ───────────── Estructura con menú ───────────── */
const NAV = [
  ['/', 'Inicio', 'home'],
  ['/clientes', 'Clientes', 'users'],
  ['/prestamos', 'Préstamos', 'loan'],
  ['/cobros', 'Cobros', 'cash'],
  ['/mas', 'Más', 'more'],
];
const SIDE_EXTRA = [['/empenos', 'Empeños', 'box'], ['/capital', 'Capital', 'wallet']];

function shell({ title, back, action } = {}) {
  const { path } = parseHash();
  const section = '/' + (path.split('/')[1] || '');
  const isActive = (p) => (p === '/' ? section === '/' : section === p) ? 'active' : '';
  const t = state.tenant;
  const super_ = state.me?.role === 'super';
  applyAccent(t?.accent);
  const name = super_ ? 'Administración' : t?.name || '';
  const nav = super_ ? [['/admin', 'Prestamistas', 'building']] : NAV;
  const side = super_ ? nav : [...NAV.slice(0, 4), ...SIDE_EXTRA, ['/mas', 'Configuración', 'gear']];
  app.innerHTML = `
    <div class="shell">
      <aside class="side-nav">
        <div class="brand" ${super_ ? 'data-admin-menu role="button" tabindex="0"' : ''}><div class="brand-logo">${brandMark(name, t?.logo)}</div><div class="brand-name">${esc(name)}</div>${super_ ? icon('chevron-down', 16) : ''}</div>
        ${side.map(([p, l, i]) => `<a href="#${p}" class="${isActive(p)}">${icon(i)}${l}</a>`).join('')}
        <div class="spacer"></div>
        <div class="user">${esc(state.me?.name)}<br><a href="#" data-logout style="padding:6px 0;color:inherit">${icon('logout')} Salir</a></div>
      </aside>
      <div>
        ${state.me?.admin && !super_ ? `<div class="admin-bar">${icon('building', 15)}<span>${state.me.own ? 'Tu sistema' : `Estás en <b>${esc(t?.name || '')}</b> como administrador`}</span><button data-exit>Volver a administración</button></div>` : ''}
        <header class="topbar">
          ${back ? `<button class="back-btn" data-back aria-label="Volver">${icon('back', 18)}</button>` : ''}
          <div class="brand" ${back ? 'style="visibility:visible"' : ''} ${super_ && !back ? 'data-admin-menu role="button" tabindex="0"' : ''}>
            ${back ? `<div class="brand-name">${esc(title || '')}</div>` : `<div class="brand-logo">${brandMark(name, t?.logo)}</div><div class="brand-name">${esc(name)}</div>${super_ ? icon('chevron-down', 16) : ''}`}
          </div>
          ${action || ''}
        </header>
        <main class="page"></main>
      </div>
      ${super_ ? '' : `<nav class="bottom-nav">${nav.map(([p, l, i]) => `<a href="#${p}" class="${isActive(p)}">${icon(i)}<span>${l}</span></a>`).join('')}</nav>`}
    </div>`;
  app.querySelector('[data-back]')?.addEventListener('click', () => {
    if (history.length > 1) history.back(); else go(back);
  });
  app.querySelector('[data-logout]')?.addEventListener('click', (e) => { e.preventDefault(); doLogout(); });
  app.querySelector('[data-exit]')?.addEventListener('click', exitToAdmin);
  app.querySelectorAll('[data-admin-menu]').forEach((b) => b.addEventListener('click', adminMenu));
  return app.querySelector('.page');
}

// El administrador entra al sistema de un prestamista, o vuelve a la administración.
async function enterTenant(id) {
  await api(`/admin/tenants/${id}/enter`, { method: 'POST' });
  state.me = null;
  state.tenant = null;
  if (location.hash === '#/') router(); else go('/');
}
async function openMySystem() {
  await api('/admin/my-system', { method: 'POST' });
  state.me = null;
  state.tenant = null;
  if (location.hash === '#/') router(); else go('/');
}
function adminMenu() {
  sheet('Administración', `
    <div class="list">
      <a class="row" href="#" data-my><div class="avatar" style="border-radius:10px">${icon('home', 18)}</div><div class="main"><div class="title">Ver sistema</div><div class="sub">Tu propio sistema de préstamos</div></div></a>
      <a class="row" href="#" data-out><div class="avatar" style="border-radius:10px">${icon('logout', 18)}</div><div class="main"><div class="title">Salir</div></div></a>
    </div>`, (el, close) => {
    el.querySelector('[data-my]').addEventListener('click', async (e) => { e.preventDefault(); close(); await openMySystem(); });
    el.querySelector('[data-out]').addEventListener('click', (e) => { e.preventDefault(); close(); doLogout(); });
  });
}
async function exitToAdmin() {
  await api('/admin/exit', { method: 'POST' }).catch(() => {});
  state.me = null;
  state.tenant = null;
  go('/admin');
}

async function doLogout() {
  await api('/logout', { method: 'POST' }).catch(() => {});
  state.me = null;
  state.tenant = null;
  go('/login');
}

const loading = (page) => { page.innerHTML = '<div class="boot" style="min-height:40vh"><div class="spinner"></div></div>'; };
const emptyBox = (msg, ic = 'search') => `<div class="empty">${icon(ic)}${esc(msg)}</div>`;

/* ───────────── Login e instalación ───────────── */
function authLayout(inner) {
  app.innerHTML = `
    <div class="auth">
      <div class="auth-side">
        <div class="brand"><div class="brand-logo" style="background:#fff;color:#0a0a0a">${icon('trend', 18)}</div><div class="brand-name">Cobrix</div></div>
        <div>
          <h2>Tu cartera de préstamos, ordenada y bajo control.</h2>
          <p>Clientes, cuotas, cobros, empeños y mora en un solo lugar, desde el celular o la computadora.</p>
        </div>
        <div class="mock">
          <div><span>Capital disponible</span><strong>$ 1.240.000</strong></div>
          <div><span>Cobrado hoy</span><strong>$ 86.500</strong></div>
          <div><span>Clientes al día</span><strong>92%</strong></div>
        </div>
      </div>
      <div class="auth-main">
        <div class="auth-box">${inner}</div>
        <div class="auth-foot">${icon('lock')} Cobrix · Conexión segura · Tus datos están separados y protegidos</div>
      </div>
    </div>`;
}

async function viewLogin() {
  if (state.me) return go('/');
  const b = lastBrand();
  applyAccent(b?.accent);
  authLayout(`
    <div class="auth-logo">${b ? brandMark(b.name, b.logo) : icon('trend', 26)}</div>
    <h1>${b ? esc(b.name) : 'Bienvenido'}</h1>
    <p class="lead">Ingresá con tu usuario y contraseña.</p>
    <form class="form" autocomplete="on">
      <div class="field"><label for="u">Usuario</label><input id="u" class="input" name="username" autocomplete="username" autocapitalize="none" required></div>
      <div class="field"><label for="p">Contraseña</label><input id="p" class="input" name="password" type="password" autocomplete="current-password" required></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Ingresar</button>
    </form>`);
  const form = app.querySelector('form');
  handleSubmit(form, async (d) => {
    await api('/login', { method: 'POST', body: d });
    const me = await api('/me');
    state.me = me.user;
    state.tenant = me.tenant;
    rememberBrand();
    go(me.user.role === 'super' ? '/admin' : '/');
  });
  form.querySelector('input').focus();
}

async function viewSetup() {
  const s = await api('/setup');
  if (!s.needed) return go('/login');
  authLayout(`
    <div class="auth-logo">${icon('gear', 26)}</div>
    <h1>Instalación</h1>
    <p class="lead">Creá el usuario administrador de la plataforma. Con él vas a dar de alta a cada prestamista que te compre el sistema.</p>
    <form class="form">
      ${s.keyConfigured ? '' : '<div class="error-box">Falta configurar la clave de instalación (SETUP_KEY) en Cloudflare.</div>'}
      <div class="field"><label>Clave de instalación</label><input class="input" name="setup_key" type="password" required><span class="hint">Es la clave secreta que se configuró al publicar.</span></div>
      <div class="field"><label>Tu nombre</label><input class="input" name="name" required></div>
      <div class="field"><label>Usuario</label><input class="input" name="username" autocapitalize="none" required></div>
      <div class="field"><label>Contraseña</label><input class="input" name="password" type="password" minlength="8" required><span class="hint">Mínimo 8 caracteres.</span></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Crear administrador</button>
    </form>`);
  handleSubmit(app.querySelector('form'), async (d) => {
    await api('/setup', { method: 'POST', body: d });
    toast('Listo. Ahora ingresá con tu usuario.');
    go('/login');
  });
}

/* ───────────── Panel ───────────── */
async function viewDashboard({ isCurrent }) {
  const page = shell();
  loading(page);
  const d = await api('/dashboard');
  if (!isCurrent()) return;
  const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'; })();
  const firstName = esc((state.me.name || '').split(' ')[0]);
  const isEmpty = d.active_loans === 0 && d.capital.deposits === 0;
  page.innerHTML = `
    <div class="page-head"><div><h1>${greeting}, ${firstName}</h1><p class="muted small">${esc(fmtDate(d.today, { weekday: true, year: true }))}</p></div></div>
    ${isEmpty ? `<div class="card pad" style="margin-bottom:14px">
        <h3>Empezá en 3 pasos</h3>
        <p class="muted small" style="margin:6px 0 12px">1. Cargá tu capital disponible. 2. Agregá un cliente. 3. Creale un préstamo. ${state.me.role === 'owner' ? 'O cargá datos de ejemplo para probar.' : ''}</p>
        <div class="btn-row">
          ${state.me.role === 'owner' ? '<a class="btn sm" href="#/capital">Cargar capital</a>' : ''}
          <a class="btn sm secondary" href="#/clientes/nuevo">Nuevo cliente</a>
          ${state.me.role === 'owner' ? '<button class="btn sm secondary" data-demo>Datos de ejemplo</button>' : ''}
        </div></div>` : ''}
    <div class="dash-grid">
      <div>
        <div class="hero">
          <div class="label">Capital disponible para prestar</div>
          <div class="big num">${fmtMoney(d.capital.available)}</div>
          <div class="hero-row">
            <div><div class="label">En la calle</div><div class="v num">${fmtMoney(d.capital.on_street)}</div></div>
            <div><div class="label">Por cobrar (con interés)</div><div class="v num">${fmtMoney(d.capital.receivable)}</div></div>
          </div>
        </div>
        <div class="kpis">
          <a href="#/prestamos?estado=en_mora" class="card kpi late"><div class="label">${icon('alert', 14)} En mora</div><div class="v num">${fmtMoney(d.overdue.amount)}</div><div class="sub">${d.overdue.clients} ${d.overdue.clients === 1 ? 'cliente' : 'clientes'}</div></a>
          <div class="card kpi"><div class="label">A cobrar hoy</div><div class="v num">${fmtMoney(d.today_stats.to_collect)}</div><div class="sub">${d.today_stats.to_collect_count} ${d.today_stats.to_collect_count === 1 ? 'cuota' : 'cuotas'}</div></div>
          <a href="#/cobros" class="card kpi good"><div class="label">Cobrado hoy</div><div class="v num">${fmtMoney(d.today_stats.collected)}</div><div class="sub">${d.today_stats.collected_count} ${d.today_stats.collected_count === 1 ? 'pago' : 'pagos'}</div></a>
          <div class="card kpi good"><div class="label">Ganancia del mes</div><div class="v num">${fmtMoney(d.month.profit)}</div><div class="sub">Cobrado: ${fmtMoney(d.month.collected)}</div></div>
        </div>
        <div class="card quick">
          <a href="#/prestamos/nuevo"><span class="ic">${icon('plus')}</span>Préstamo</a>
          <a href="#/clientes/nuevo"><span class="ic">${icon('users')}</span>Cliente</a>
          <a href="#/empenos"><span class="ic">${icon('box')}</span>Empeños</a>
          <a href="#/capital"><span class="ic">${icon('wallet')}</span>Capital</a>
        </div>
      </div>
      <div>
        <div class="section">
          <div class="section-head"><h2>Cobros de hoy</h2><span class="muted small">${d.due_today.length}</span></div>
          <div class="list">${d.due_today.length ? d.due_today.map((i) => `
            <div class="row" data-loan="${i.loan_id}">
              ${avatar(i.client_name)}
              <div class="main"><div class="title">${esc(i.client_name)}</div><div class="sub">Cuota ${i.number} de ${i.installments_count}</div></div>
              <div class="end"><div class="amount num">${fmtMoney(i.pending)}</div></div>
            </div>`).join('') : emptyBox('No hay cuotas que venzan hoy', 'check')}</div>
        </div>
        <div class="section">
          <div class="section-head"><h2>Clientes en mora</h2><a href="#/prestamos?estado=en_mora">Ver todos</a></div>
          <div class="list">${d.late.length ? d.late.map((l) => `
            <div class="row" data-loan="${l.id}">
              ${avatar(l.client_name)}
              <div class="main"><div class="title">${esc(l.client_name)}</div><div class="sub">${l.overdue_count} ${l.overdue_count === 1 ? 'cuota vencida' : 'cuotas vencidas'} · ${relDays(l.days_late)} de atraso</div></div>
              <div class="end"><div class="amount num" style="color:var(--late)">${fmtMoney(l.overdue_amount)}</div><div class="tiny muted">debe ${fmtMoney(l.balance)}</div></div>
            </div>`).join('') : emptyBox('Nadie está en mora. ¡Excelente!', 'check')}</div>
        </div>
      </div>
    </div>`;
  page.querySelectorAll('[data-loan]').forEach((el) => el.addEventListener('click', () => go('/prestamos/' + el.dataset.loan)));
  page.querySelector('[data-demo]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await api('/tenant/demo', { method: 'POST' }); toast('Datos de ejemplo cargados'); router(); } catch (ex) { toast(ex.message); e.target.disabled = false; }
  });
}

/* ───────────── Clientes ───────────── */
async function viewClients({ query, isCurrent }) {
  const page = shell();
  page.innerHTML = `
    <div class="page-head"><div><h1>Clientes</h1><p class="muted small" data-count></p></div></div>
    <div class="search">${icon('search')}<input class="input" type="search" placeholder="Buscar por nombre, DNI o teléfono" value="${esc(query.get('q') || '')}"></div>
    <div class="chips">
      <button class="chip active" data-f="">Todos</button><button class="chip" data-f="al_dia">Al día</button>
      <button class="chip" data-f="en_mora">En mora</button><button class="chip" data-f="sin_deuda">Sin deuda</button>
    </div>
    <div class="list" data-list><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    <button class="fab" aria-label="Nuevo cliente">${icon('plus')}</button>`;
  page.querySelector('.fab').onclick = () => go('/clientes/nuevo');
  let all = [];
  let filter = '';
  const listEl = page.querySelector('[data-list]');
  const draw = () => {
    const rows = filter ? all.filter((c) => c.state === filter) : all;
    page.querySelector('[data-count]').textContent = `${all.length} ${all.length === 1 ? 'cliente' : 'clientes'}`;
    listEl.innerHTML = rows.length ? rows.map((c) => `
      <div class="row" data-id="${c.id}">
        ${avatar(c.name, c.photo)}
        <div class="main"><div class="title">${esc(c.name)}</div><div class="sub">${esc([c.dni && 'DNI ' + c.dni, c.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto')}</div></div>
        <div class="end">${c.balance > 0 ? `<div class="amount num">${fmtMoney(c.balance)}</div>` : ''}${pill(c.state)}</div>
      </div>`).join('') : emptyBox(all.length ? 'No hay clientes con ese filtro' : 'Todavía no cargaste clientes. Tocá + para agregar el primero.', 'users');
    listEl.querySelectorAll('[data-id]').forEach((el) => el.addEventListener('click', () => go('/clientes/' + el.dataset.id)));
  };
  const load = async (q) => {
    const r = await api('/clients?q=' + encodeURIComponent(q || ''));
    if (!isCurrent()) return;
    all = r.clients;
    draw();
  };
  page.querySelectorAll('.chip').forEach((ch) => ch.addEventListener('click', () => {
    page.querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === ch));
    filter = ch.dataset.f;
    draw();
  }));
  let t;
  page.querySelector('input[type=search]').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => load(e.target.value), 250); });
  await load(query.get('q'));
}

async function viewClientForm({ params, isCurrent }) {
  const editing = Boolean(params.id);
  const page = shell({ title: editing ? 'Editar cliente' : 'Nuevo cliente', back: editing ? `/clientes/${params.id}` : '/clientes' });
  let c = {};
  if (editing) {
    loading(page);
    c = (await api('/clients/' + params.id)).client;
    if (!isCurrent()) return;
  }
  page.innerHTML = `
    <form class="form card pad" style="max-width:560px">
      ${photoField('Foto del cliente')}
      <div class="field"><label>Nombre y apellido *</label><input class="input" name="name" value="${esc(c.name)}" required autocomplete="off"></div>
      <div class="grid-2">
        <div class="field"><label>DNI</label><input class="input" name="dni" value="${esc(c.dni)}" inputmode="numeric"></div>
        <div class="field"><label>Teléfono</label><input class="input" name="phone" value="${esc(c.phone)}" type="tel"></div>
      </div>
      <div class="field"><label>WhatsApp</label><input class="input" name="whatsapp" value="${esc(c.whatsapp)}" type="tel" placeholder="Si es el mismo que el teléfono, dejalo vacío">
        <span class="hint">Con código de área, sin 0 ni 15. Ej: 11 5432-1098</span></div>
      <div class="field"><label>Dirección</label><input class="input" name="address" value="${esc(c.address)}"></div>
      <div class="field"><label>Notas</label><textarea class="input" name="notes" placeholder="Referencias, horarios de cobro, lo que quieras recordar">${esc(c.notes)}</textarea></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">${editing ? 'Guardar cambios' : 'Guardar cliente'}</button>
      ${editing ? '<button class="btn danger block" type="button" data-del>Borrar cliente</button>' : ''}
    </form>`;
  const getPhoto = photoPicker(page.querySelector('.photo-pick'), { initial: c.photo });
  handleSubmit(page.querySelector('form'), async (d) => {
    const photo = getPhoto();
    const body = { ...d, ...(photo !== undefined ? { photo } : {}) };
    if (editing) {
      await api('/clients/' + params.id, { method: 'PUT', body });
      toast('Cliente actualizado');
      go('/clientes/' + params.id);
    } else {
      const r = await api('/clients', { method: 'POST', body });
      toast('Cliente guardado');
      go('/clientes/' + r.id);
    }
  });
  page.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmSheet('Borrar cliente', `¿Seguro que querés borrar a ${c.name}? Esto no se puede deshacer.`, { okText: 'Borrar', danger: true }))) return;
    try { await api('/clients/' + params.id, { method: 'DELETE' }); toast('Cliente borrado'); go('/clientes'); } catch (e) { toast(e.message); }
  });
}

async function viewClient({ params, isCurrent }) {
  const page = shell({ title: 'Cliente', back: '/clientes', action: `<a class="back-btn" href="#/clientes/${params.id}/editar" aria-label="Editar">${icon('edit', 18)}</a>` });
  loading(page);
  const { client: c, loans, collaterals, payments } = await api('/clients/' + params.id);
  if (!isCurrent()) return;
  const active = loans.filter((l) => l.status === 'active');
  const balance = active.reduce((s, l) => s + l.balance, 0);
  const overdue = active.reduce((s, l) => s + l.overdue_amount, 0);
  const st = active.length === 0 ? 'sin_deuda' : overdue > 0 ? 'en_mora' : 'al_dia';
  const wa = waLink(c.whatsapp || c.phone, `Hola ${c.name.split(' ')[0]}, te escribo de ${state.tenant.name}.`);
  page.innerHTML = `
    <div class="card pad">
      <div class="profile">
        ${avatar(c.name, c.photo, 'lg')}
        <div style="min-width:0"><h1 style="font-size:20px">${esc(c.name)}</h1>
          <div class="muted small">${esc(c.dni ? 'DNI ' + c.dni : 'Sin DNI')}</div>
          <div style="margin-top:6px">${pill(st)}</div></div>
      </div>
      <div class="profile-actions">
        ${c.phone ? `<a href="tel:${esc(c.phone)}">${icon('phone')}Llamar</a>` : `<button disabled style="opacity:.4">${icon('phone')}Llamar</button>`}
        ${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener">${icon('chat')}WhatsApp</a>` : `<button disabled style="opacity:.4">${icon('chat')}WhatsApp</button>`}
        <a href="#/prestamos/nuevo?cliente=${c.id}">${icon('plus')}Préstamo</a>
      </div>
    </div>
    <div class="kpis">
      <div class="card kpi"><div class="label">Debe en total</div><div class="v num">${fmtMoney(balance)}</div><div class="sub">${active.length} ${active.length === 1 ? 'préstamo activo' : 'préstamos activos'}</div></div>
      <div class="card kpi ${overdue > 0 ? 'late' : ''}"><div class="label">Vencido</div><div class="v num">${fmtMoney(overdue)}</div><div class="sub">${overdue > 0 ? 'en mora' : 'al día'}</div></div>
    </div>
    <div class="section"><div class="section-head"><h2>Datos</h2></div>
      <div class="card pad kv">
        <div><span>Teléfono</span><strong>${esc(c.phone || '—')}</strong></div>
        <div><span>WhatsApp</span><strong>${esc(c.whatsapp || c.phone || '—')}</strong></div>
        <div><span>Dirección</span><strong>${esc(c.address || '—')}</strong></div>
        <div><span>Cliente desde</span><strong>${esc(fmtDate(c.created_at, { year: true }))}</strong></div>
      </div>
      ${c.notes ? `<div class="card pad" style="margin-top:10px"><div class="tiny muted" style="margin-bottom:4px">Notas</div><div class="notes">${esc(c.notes)}</div></div>` : ''}
    </div>
    <div class="section"><div class="section-head"><h2>Préstamos</h2><a href="#/prestamos/nuevo?cliente=${c.id}">+ Nuevo</a></div>
      <div class="list">${loans.length ? loans.map(loanRow).join('') : emptyBox('Sin préstamos todavía', 'loan')}</div></div>
    <div class="section"><div class="section-head"><h2>Empeños</h2><a href="#" data-add-pawn>+ Agregar</a></div>
      <div class="list">${collaterals.length ? collaterals.map((g) => collateralRow({ ...g, client_name: c.name })).join('') : emptyBox('No dejó nada en garantía', 'box')}</div></div>
    <div class="section"><div class="section-head"><h2>Últimos pagos</h2></div>
      <div class="list">${payments.length ? payments.map((p) => `
        <div class="row" data-loan="${p.loan_id}"><div class="main"><div class="title num">${fmtMoney(p.amount)}</div><div class="sub">${esc(fmtDate(p.date, { weekday: true }))} · ${kindLabel(p)}${esc(p.method)}</div></div><div class="end muted small">Préstamo #${p.loan_id}</div></div>`).join('') : emptyBox('Todavía no hay pagos', 'cash')}</div></div>`;
  bindLoanRows(page);
  page.querySelectorAll('[data-loan]').forEach((el) => el.addEventListener('click', () => go('/prestamos/' + el.dataset.loan)));
  bindCollateralRows(page, () => router());
  page.querySelector('[data-add-pawn]').addEventListener('click', (e) => { e.preventDefault(); collateralSheet({ client: c, loans: active }, () => router()); });
}

/* ───────────── Préstamos ───────────── */
function loanRow(l) {
  const pct = Math.round((l.paid / l.total_amount) * 100);
  const sub = l.state === 'en_mora'
    ? `${relDays(l.days_late)} de atraso · vencido ${fmtMoney(l.overdue_amount)}`
    : l.state === 'pagado' ? `Pagado · ${l.installments_count} cuotas` : `${FREQ[l.frequency]} · cuota ${l.paid_count + 1}/${l.installments_count}${l.next_due ? ' · vence ' + fmtDate(l.next_due) : ''}`;
  return `<div class="row" data-loan-row="${l.id}">
      ${avatar(l.client_name, l.client_photo)}
      <div class="main"><div class="title">${esc(l.client_name)}</div><div class="sub">${esc(sub)}</div>
        <div class="progress" style="margin-top:7px;max-width:220px"><div style="width:${pct}%"></div></div></div>
      <div class="end"><div class="amount num">${fmtMoney(l.balance)}</div>${pill(l.state)}</div>
    </div>`;
}
function bindLoanRows(root) {
  root.querySelectorAll('[data-loan-row]').forEach((el) => el.addEventListener('click', () => go('/prestamos/' + el.dataset.loanRow)));
}

async function viewLoans({ query, isCurrent }) {
  const page = shell();
  const tab = query.get('estado') || 'active';
  page.innerHTML = `
    <div class="page-head"><div><h1>Préstamos</h1><p class="muted small" data-sum></p></div></div>
    <div class="chips">
      ${[['active', 'Activos'], ['en_mora', 'En mora'], ['paid', 'Pagados'], ['all', 'Todos']].map(([k, l]) => `<a class="chip ${tab === k ? 'active' : ''}" href="#/prestamos?estado=${k}" style="display:inline-flex;align-items:center">${l}</a>`).join('')}
    </div>
    <div class="list" data-list><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    <button class="fab" aria-label="Nuevo préstamo">${icon('plus')}</button>`;
  page.querySelector('.fab').onclick = () => go('/prestamos/nuevo');
  const qs = tab === 'en_mora' ? 'status=active&state=en_mora' : 'status=' + tab;
  const { loans } = await api('/loans?' + qs);
  if (!isCurrent()) return;
  const total = loans.reduce((s, l) => s + l.balance, 0);
  page.querySelector('[data-sum]').textContent = `${loans.length} ${loans.length === 1 ? 'préstamo' : 'préstamos'}${total > 0 ? ' · ' + fmtMoney(total) + ' por cobrar' : ''}`;
  page.querySelector('[data-list]').innerHTML = loans.length ? loans.map(loanRow).join('') : emptyBox(tab === 'en_mora' ? 'Nadie está en mora' : 'No hay préstamos acá', 'loan');
  bindLoanRows(page);
}

async function viewLoanForm({ query, isCurrent }) {
  const page = shell({ title: 'Nuevo préstamo', back: query.get('cliente') ? '/clientes/' + query.get('cliente') : '/prestamos' });
  loading(page);
  const { clients } = await api('/clients');
  if (!isCurrent()) return;
  if (!clients.length) {
    page.innerHTML = `<div class="card pad">${emptyBox('Primero tenés que cargar un cliente.', 'users')}<a class="btn block" href="#/clientes/nuevo">Nuevo cliente</a></div>`;
    return;
  }
  const pre = Number(query.get('cliente')) || '';
  page.innerHTML = `
    <form class="form card pad" style="max-width:560px">
      <div class="field"><label>Cliente *</label>
        <select class="input" name="client_id" required><option value="">Elegí un cliente</option>
        ${clients.map((c) => `<option value="${c.id}" ${c.id === pre ? 'selected' : ''}>${esc(c.name)}${c.dni ? ' · ' + esc(c.dni) : ''}</option>`).join('')}</select></div>
      <div class="field"><label>Monto que prestás *</label><div class="input-money"><span>$</span><input class="input num" name="principal" inputmode="decimal" required placeholder="0"></div></div>
      <div class="field"><label>Frecuencia de pago</label>
        <div class="seg" data-freq><button type="button" data-v="daily" class="active">Diario</button><button type="button" data-v="weekly">Semanal</button><button type="button" data-v="monthly">Mensual</button></div>
        <input type="hidden" name="frequency" value="daily"></div>
      <div class="field"><label>¿Cómo cobrás el interés?</label>
        <div class="seg" data-mode><button type="button" data-v="total">Total del préstamo</button><button type="button" data-v="per_period" data-per>Por día</button></div>
        <input type="hidden" name="interest_mode" value="${esc(state.tenant.default_interest_mode || 'total')}">
        <span class="hint" data-mode-hint></span></div>
      <div class="grid-2">
        <div class="field"><label data-rate-label>Interés %</label><input class="input num" name="interest_rate" inputmode="decimal" value="${esc(state.tenant.default_interest_rate ?? 20)}"></div>
        <div class="field"><label>Cantidad de cuotas</label><input class="input num" name="installments_count" inputmode="numeric" value="24"></div>
      </div>
      <div class="field"><label>Recargo por mora (% por día)</label><input class="input num" name="late_rate" inputmode="decimal" value="${esc(state.tenant.default_late_rate ?? 0)}">
        <span class="hint">Se suma por cada día de atraso sobre lo vencido. Poné 0 si no cobrás recargo.</span></div>
      <div class="field"><label>Fecha del préstamo</label><input class="input" type="date" name="start_date" value="${todayISO()}" required><span class="hint">La primera cuota vence un período después de esta fecha.</span></div>
      <label class="check" data-sundays><input type="checkbox" name="skip_sundays" checked> No cobrar los domingos</label>
      <div class="preview" data-preview><span class="muted small">Completá el monto para ver el plan de pagos.</span></div>
      <details><summary style="cursor:pointer;font-weight:550;font-size:14px;padding:4px 0">Agregar empeño (opcional)</summary>
        <div class="form" style="margin-top:12px">
          <div class="field"><label>¿Qué deja como garantía?</label><input class="input" name="pawn_description" placeholder="Ej: Celular iPhone 12, moto, anillo de oro"></div>
          <div class="field"><label>Valor estimado</label><div class="input-money"><span>$</span><input class="input num" name="pawn_value" inputmode="decimal"></div></div>
          <div data-pawn-photo>${photoField('Foto del empeño')}</div>
        </div></details>
      <div class="field"><label>Notas</label><textarea class="input" name="notes" placeholder="Opcional"></textarea></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Crear préstamo</button>
    </form>`;
  const form = page.querySelector('form');
  const getPawnPhoto = photoPicker(page.querySelector('[data-pawn-photo] .photo-pick'));
  const freqInput = form.elements.frequency;
  const defaults = { daily: 24, weekly: 8, monthly: 6 };
  page.querySelectorAll('[data-freq] button').forEach((b) => b.addEventListener('click', () => {
    page.querySelectorAll('[data-freq] button').forEach((x) => x.classList.toggle('active', x === b));
    freqInput.value = b.dataset.v;
    form.elements.installments_count.value = defaults[b.dataset.v];
    syncMode();
    page.querySelector('[data-sundays]').classList.toggle('hidden', b.dataset.v !== 'daily');
    preview();
  }));
  const num = parseAmount;
  const modeInput = form.elements.interest_mode;
  const syncMode = () => {
    const word = PERIOD_WORD[freqInput.value];
    page.querySelector('[data-per]').textContent = `Por ${word}`;
    page.querySelectorAll('[data-mode] button').forEach((x) => x.classList.toggle('active', x.dataset.v === modeInput.value));
    const perPeriod = modeInput.value === 'per_period';
    page.querySelector('[data-rate-label]').textContent = perPeriod ? `Interés % por ${word}` : 'Interés % total';
    page.querySelector('[data-mode-hint]').textContent = perPeriod
      ? `Ej: 1% por ${word} en 30 cuotas = 30% de interés.`
      : 'Ej: 20% sobre $100.000 = se cobran $120.000 en total.';
  };
  page.querySelectorAll('[data-mode] button').forEach((b) => b.addEventListener('click', () => { modeInput.value = b.dataset.v; syncMode(); preview(); }));
  syncMode();
  let pt;
  const preview = () => {
    clearTimeout(pt);
    pt = setTimeout(async () => {
      const el = page.querySelector('[data-preview]');
      const principal = num(form.elements.principal.value);
      if (!principal) { el.innerHTML = '<span class="muted small">Completá el monto para ver el plan de pagos.</span>'; return; }
      try {
        const p = await api('/loans/preview', { method: 'POST', body: body() });
        const n = p.items.length;
        el.innerHTML = `
          <div class="line"><span class="muted">Prestás</span><strong class="num">${fmtMoney(principal)}</strong></div>
          <div class="line"><span class="muted">Interés (${esc(interestLabel({ interest_rate: num(form.elements.interest_rate.value || 0), interest_mode: modeInput.value, frequency: freqInput.value }))})</span><strong class="num">${fmtMoney(p.total - principal)}</strong></div>
          <div class="line"><span class="muted">${n} cuotas de</span><strong class="num">${fmtMoney(p.installment_amount)}</strong></div>
          <div class="line"><span class="muted">Primera cuota</span><span>${esc(fmtDate(p.items[0].due_date, { weekday: true }))}</span></div>
          <div class="line"><span class="muted">Última cuota</span><span>${esc(fmtDate(p.items[n - 1].due_date, { weekday: true, year: true }))}</span></div>
          <div class="line total"><span>Total a cobrar</span><span class="num">${fmtMoney(p.total)}</span></div>`;
      } catch (e) { el.innerHTML = `<span class="small" style="color:var(--late)">${esc(e.message)}</span>`; }
    }, 200);
  };
  const body = () => ({
    client_id: form.elements.client_id.value,
    principal: num(form.elements.principal.value),
    interest_rate: num(form.elements.interest_rate.value || 0),
    interest_mode: modeInput.value,
    late_rate: num(form.elements.late_rate.value || 0),
    installments_count: Number(form.elements.installments_count.value),
    frequency: freqInput.value,
    start_date: form.elements.start_date.value,
    skip_sundays: form.elements.skip_sundays.checked,
    notes: form.elements.notes.value,
  });
  form.addEventListener('input', preview);
  handleSubmit(form, async () => {
    const b = body();
    const desc = form.elements.pawn_description.value.trim();
    if (desc) b.collateral = { description: desc, estimated_value: num(form.elements.pawn_value.value) || null, photo: getPawnPhoto() ?? null };
    const r = await api('/loans', { method: 'POST', body: b });
    toast('Préstamo creado');
    go('/prestamos/' + r.id);
  });
}

const PERIOD_WORD = { daily: 'día', weekly: 'semana', monthly: 'mes' };
function interestLabel(l) {
  return l.interest_mode === 'per_period' ? `${l.interest_rate}% por ${PERIOD_WORD[l.frequency]}` : `${l.interest_rate}% total`;
}
const kindLabel = (p) => (p.kind === 'late_fee' ? 'recargo por mora · ' : '');

const INST_LABEL = { pagada: 'Pagada', vencida: 'Vencida', hoy: 'Vence hoy', parcial: 'Pago parcial', pendiente: '' };

async function viewLoan({ params, isCurrent }) {
  const page = shell({ title: `Préstamo #${params.id}`, back: '/prestamos' });
  loading(page);
  const { loan: l, installments, payments, collaterals } = await api('/loans/' + params.id);
  if (!isCurrent()) return;
  const pct = Math.round((l.paid / l.total_amount) * 100);
  const owner = state.me.role === 'owner';
  const next = installments.find((i) => i.state !== 'pagada');
  const wa = waLink(l.client_whatsapp || l.client_phone, l.state === 'en_mora'
    ? `Hola ${l.client_name.split(' ')[0]}, te recuerdo que tenés ${fmtMoney(l.overdue_amount)} vencido. Saldo total: ${fmtMoney(l.balance)}.`
    : `Hola ${l.client_name.split(' ')[0]}, te recuerdo tu próxima cuota de ${fmtMoney(next ? next.amount - next.paid_amount : 0)}.`);
  page.innerHTML = `
    <div class="hero">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
        <a href="#/clientes/${l.client_id}" style="display:flex;gap:10px;align-items:center;min-width:0">${avatar(l.client_name, l.client_photo)}<div style="min-width:0"><div style="font-weight:600">${esc(l.client_name)}</div><div class="label">${FREQ[l.frequency]} · ${l.installments_count} cuotas · ${esc(interestLabel(l))}</div></div></a>
        ${pill(l.state)}
      </div>
      <div class="label" style="margin-top:18px">Saldo pendiente</div>
      <div class="big num" style="margin-bottom:10px">${fmtMoney(l.balance)}</div>
      <div class="progress"><div style="width:${pct}%"></div></div>
      <div class="label" style="margin-top:8px;display:flex;justify-content:space-between"><span>Pagado ${fmtMoney(l.paid)} de ${fmtMoney(l.total_amount)}</span><span>${pct}%</span></div>
    </div>
    ${l.status === 'active' ? `<div class="btn-row" style="margin-top:12px">
      <button class="btn" data-pay>${icon('cash')} Registrar pago</button>
      ${wa ? `<a class="btn secondary" href="${esc(wa)}" target="_blank" rel="noopener" style="flex:0 0 auto">${icon('chat')}</a>` : ''}
    </div>` : ''}
    ${l.state === 'en_mora' ? `<div class="card pad" style="margin-top:12px;border-color:#f1d4d4;background:var(--late-bg);color:var(--late)">
      <strong>${l.overdue_count} ${l.overdue_count === 1 ? 'cuota vencida' : 'cuotas vencidas'}</strong> · ${fmtMoney(l.overdue_amount)} · ${relDays(l.days_late)} de atraso${l.late_fee_due > 0 ? `<br>Recargo por mora: ${fmtMoney(l.late_fee_due)}` : ''}</div>` : ''}
    <div class="section"><div class="section-head"><h2>Detalle</h2></div>
      <div class="card pad kv">
        <div><span>Prestado</span><strong class="num">${fmtMoney(l.principal)}</strong></div>
        <div><span>Interés</span><strong class="num">${esc(interestLabel(l))} · ${fmtMoney(l.total_amount - l.principal)}</strong></div>
        <div><span>Recargo por mora</span><strong class="num">${l.late_rate > 0 ? l.late_rate + '% por día' : 'No cobra'}${l.late_fee_due > 0 ? ' · debe ' + fmtMoney(l.late_fee_due) : ''}</strong></div>
        <div><span>Cuota</span><strong class="num">${fmtMoney(l.installment_amount)}</strong></div>
        <div><span>Fecha del préstamo</span><strong>${esc(fmtDate(l.start_date, { year: true }))}</strong></div>
        ${l.frequency === 'daily' ? `<div><span>Domingos</span><strong>${l.skip_sundays ? 'No se cobra' : 'Se cobra'}</strong></div>` : ''}
        ${l.notes ? `<div><span>Notas</span><strong style="white-space:pre-wrap">${esc(l.notes)}</strong></div>` : ''}
      </div></div>
    ${collaterals.length ? `<div class="section"><div class="section-head"><h2>Empeño</h2></div><div class="list">${collaterals.map((g) => collateralRow({ ...g, client_name: l.client_name })).join('')}</div></div>` : ''}
    <div class="section"><div class="section-head"><h2>Cuotas</h2><span class="muted small">${l.paid_count}/${l.installments_count} pagadas</span></div>
      <div class="list">${installments.map((i) => `
        <div class="inst ${i.state}">
          <div class="n">${i.state === 'pagada' ? icon('check', 14) : i.number}</div>
          <div><div>${esc(fmtDate(i.due_date, { weekday: true }))}</div>${INST_LABEL[i.state] ? `<div class="tiny ${i.state === 'vencida' ? '' : 'muted'}" style="${i.state === 'vencida' ? 'color:var(--late)' : ''}">${INST_LABEL[i.state]}${i.state === 'parcial' || (i.paid_amount > 0 && i.state !== 'pagada') ? ' · pagó ' + fmtMoney(i.paid_amount) : ''}</div>` : ''}</div>
          <div class="amt num">${fmtMoney(i.amount)}</div>
        </div>`).join('')}</div></div>
    <div class="section"><div class="section-head"><h2>Pagos</h2><span class="muted small">${payments.length}</span></div>
      <div class="list">${payments.length ? payments.map((p) => `
        <div class="row" style="cursor:default">
          <div class="main"><div class="title num">${fmtMoney(p.amount)}</div><div class="sub">${esc(fmtDate(p.date, { weekday: true, year: true }))} · ${kindLabel(p)}${esc(p.method)}${p.user_name ? ' · ' + esc(p.user_name) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div></div>
          ${owner ? `<button class="btn ghost sm" data-del-pay="${p.id}" aria-label="Borrar pago">${icon('trash')}</button>` : ''}
        </div>`).join('') : emptyBox('Todavía no hay pagos', 'cash')}</div></div>
    ${owner && payments.length === 0 ? '<button class="btn danger block" style="margin-top:24px" data-del-loan>Borrar préstamo</button>' : ''}`;
  bindCollateralRows(page, () => router());
  page.querySelector('[data-pay]')?.addEventListener('click', () => paySheet(l, next, () => router()));
  page.querySelectorAll('[data-del-pay]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmSheet('Borrar pago', 'El pago se va a quitar y las cuotas se recalculan.', { okText: 'Borrar pago', danger: true }))) return;
    try { await api('/payments/' + b.dataset.delPay, { method: 'DELETE' }); toast('Pago borrado'); router(); } catch (e) { toast(e.message); }
  }));
  page.querySelector('[data-del-loan]')?.addEventListener('click', async () => {
    if (!(await confirmSheet('Borrar préstamo', 'Se va a borrar el préstamo y todas sus cuotas.', { okText: 'Borrar', danger: true }))) return;
    try { await api('/loans/' + l.id, { method: 'DELETE' }); toast('Préstamo borrado'); go('/clientes/' + l.client_id); } catch (e) { toast(e.message); }
  });
}

function paySheet(l, next, done) {
  const suggested = next ? Math.min(l.balance, Math.max(l.overdue_amount, next.amount - next.paid_amount)) : l.balance;
  sheet('Registrar pago', `
    <form class="form">
      <div class="muted small">${esc(l.client_name)} · saldo ${fmtMoney(l.balance)}</div>
      <div class="field"><label>Monto para las cuotas</label><div class="input-money"><span>$</span><input class="input num" name="amount" inputmode="decimal" value="${Math.round(suggested * 100) / 100}" style="font-size:22px;height:56px;font-weight:600"></div>
        <div class="chips" style="margin:4px 0 0">
          ${next ? `<button type="button" class="chip" data-amt="${next.amount - next.paid_amount}">1 cuota</button>` : ''}
          ${l.overdue_amount > 0 ? `<button type="button" class="chip" data-amt="${l.overdue_amount}">Lo vencido</button>` : ''}
          <button type="button" class="chip" data-amt="${l.balance}">Todo</button>
        </div></div>
      ${l.late_rate > 0 ? `<div class="field"><label>Recargo por mora</label><div class="input-money"><span>$</span><input class="input num" name="late_fee" inputmode="decimal" value="${l.late_fee_due > 0 ? Math.round(l.late_fee_due * 100) / 100 : ''}" placeholder="0"></div>
        <span class="hint">${l.late_fee_due > 0 ? `Lleva ${fmtMoney(l.late_fee_due)} de recargo (${l.late_rate}% por día). Podés cobrarlo, cambiarlo o dejarlo en 0.` : 'No tiene recargo pendiente.'}</span></div>` : ''}
      <div class="grid-2">
        <div class="field"><label>Fecha</label><input class="input" type="date" name="date" value="${todayISO()}"></div>
        <div class="field"><label>Forma de pago</label><select class="input" name="method"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="otro">Otro</option></select></div>
      </div>
      <div class="field"><label>Nota</label><input class="input" name="note" placeholder="Opcional"></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Confirmar pago</button>
    </form>`, (el, close) => {
    const form = el.querySelector('form');
    el.querySelectorAll('[data-amt]').forEach((b) => b.addEventListener('click', () => { form.elements.amount.value = Math.round(Number(b.dataset.amt) * 100) / 100; }));
    handleSubmit(form, async (d) => {
      const r = await api(`/loans/${l.id}/payments`, { method: 'POST', body: { ...d, amount: parseAmount(d.amount), late_fee: parseAmount(d.late_fee) } });
      close();
      done();
      receiptSheet(r.receipt);
    });
  });
}

// Texto del comprobante que se manda por WhatsApp.
function receiptText(r) {
  const lines = [
    `*${state.tenant.name}*`,
    `Comprobante de pago`,
    ``,
    `Cliente: ${r.client_name}`,
    `Fecha: ${fmtDate(r.date, { year: true })}`,
  ];
  if (r.amount > 0) lines.push(`Pago de cuotas: ${fmtMoney(r.amount)}`);
  if (r.late_fee > 0) lines.push(`Recargo por mora: ${fmtMoney(r.late_fee)}`);
  if (r.amount > 0 && r.late_fee > 0) lines.push(`*Total pagado: ${fmtMoney(r.amount + r.late_fee)}*`);
  lines.push(`Forma de pago: ${r.method}`, ``);
  if (r.status === 'paid') lines.push('✅ ¡Préstamo cancelado! Gracias por cumplir.');
  else {
    lines.push(`Cuotas pagadas: ${r.paid_count} de ${r.installments_count}`, `Saldo pendiente: ${fmtMoney(r.balance)}`);
    if (r.overdue_amount > 0) lines.push(`Vencido sin pagar: ${fmtMoney(r.overdue_amount)}`);
    else if (r.next_due) lines.push(`Próxima cuota: ${fmtDate(r.next_due, { weekday: true })}`);
  }
  lines.push('', '¡Gracias!');
  return lines.join('\n');
}

function receiptSheet(r) {
  const link = waLink(r.whatsapp, receiptText(r));
  const total = r.amount + r.late_fee;
  sheet('Pago registrado', `
    <div style="text-align:center;margin:-4px 0 18px">
      <div style="width:52px;height:52px;border-radius:50%;background:var(--ink);color:#fff;display:grid;place-items:center;margin:0 auto 10px">${icon('check', 26)}</div>
      <div class="num" style="font-size:28px;font-weight:700;letter-spacing:-.02em">${fmtMoney(total)}</div>
      <div class="muted small">${esc(r.client_name)} · ${r.status === 'paid' ? 'préstamo cancelado' : 'saldo ' + fmtMoney(r.balance)}</div>
    </div>
    ${link ? `<a class="btn block" href="${esc(link)}" target="_blank" rel="noopener" data-wa>${icon('chat')} Enviar comprobante por WhatsApp</a>`
      : '<div class="card pad small muted">Este cliente no tiene WhatsApp cargado. Agregalo en su ficha para mandarle el comprobante.</div>'}
    <button class="btn secondary block" style="margin-top:10px" data-ok>Listo</button>`, (el, close) => {
    el.querySelector('[data-ok]').onclick = close;
    el.querySelector('[data-wa]')?.addEventListener('click', () => setTimeout(close, 300));
  });
  if (link && state.tenant.whatsapp_on_payment) window.open(link, '_blank', 'noopener');
}

/* ───────────── Cobros (registro de pagos) ───────────── */
async function viewPayments({ query, isCurrent }) {
  const page = shell();
  const t = todayISO();
  const range = query.get('r') || 'hoy';
  const ranges = {
    hoy: [t, t],
    semana: [shiftDate(t, -6), t],
    mes: [t.slice(0, 8) + '01', t],
    mes_ant: (() => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(0); const end = d.toISOString().slice(0, 10); return [end.slice(0, 8) + '01', end]; })(),
  };
  const [from, to] = ranges[range] || ranges.hoy;
  page.innerHTML = `
    <div class="page-head"><div><h1>Cobros</h1><p class="muted small">Registro de todos los pagos recibidos</p></div></div>
    <div class="chips">${[['hoy', 'Hoy'], ['semana', 'Últimos 7 días'], ['mes', 'Este mes'], ['mes_ant', 'Mes anterior']].map(([k, l]) => `<a class="chip ${k === range ? 'active' : ''}" href="#/cobros?r=${k}" style="display:inline-flex;align-items:center">${l}</a>`).join('')}</div>
    <div data-body><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>`;
  const r = await api(`/payments?from=${from}&to=${to}`);
  if (!isCurrent()) return;
  const byDay = new Map();
  for (const p of r.payments) { if (!byDay.has(p.date)) byDay.set(p.date, []); byDay.get(p.date).push(p); }
  page.querySelector('[data-body]').innerHTML = `
    <div class="hero" style="padding:18px"><div class="label">Total cobrado</div><div class="big num" style="margin:4px 0 0;font-size:30px">${fmtMoney(r.total)}</div><div class="label" style="margin-top:4px">${r.payments.length} pagos · ${esc(fmtDate(from))}${from !== to ? ' al ' + esc(fmtDate(to)) : ''}</div></div>
    ${r.payments.length ? [...byDay].map(([day, list]) => `
      <div class="section"><div class="section-head"><h3>${esc(fmtDate(day, { weekday: true }))}</h3><span class="muted small num">${fmtMoney(list.reduce((s, p) => s + p.amount, 0))}</span></div>
      <div class="list">${list.map((p) => `
        <div class="row" data-loan="${p.loan_id}">${avatar(p.client_name)}
          <div class="main"><div class="title">${esc(p.client_name)}</div><div class="sub">${kindLabel(p)}${esc(p.method)}${p.user_name ? ' · cobró ' + esc(p.user_name) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div></div>
          <div class="end amount num">${fmtMoney(p.amount)}</div></div>`).join('')}</div></div>`).join('') : `<div class="section">${emptyBox('No hay pagos en este período', 'cash')}</div>`}`;
  page.querySelectorAll('[data-loan]').forEach((el) => el.addEventListener('click', () => go('/prestamos/' + el.dataset.loan)));
}
function shiftDate(s, n) { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/* ───────────── Empeños ───────────── */
function collateralRow(g) {
  return `<div class="row" data-pawn='${esc(JSON.stringify({ id: g.id, status: g.status, description: g.description }))}'>
      <div class="avatar" style="border-radius:10px">${g.photo ? `<img src="${esc(g.photo)}" alt="">` : icon('box', 18)}</div>
      <div class="main"><div class="title">${esc(g.description)}</div><div class="sub">${esc(g.client_name || '')}${g.estimated_value ? ' · vale ' + fmtMoney(g.estimated_value) : ''}${g.loan_id ? ' · préstamo #' + g.loan_id : ''}</div></div>
      <div class="end">${pill(g.status === 'held' ? 'dark plain' : 'pagado', COLLATERAL_LABEL[g.status])}</div>
    </div>`;
}
function bindCollateralRows(root, done) {
  root.querySelectorAll('[data-pawn]').forEach((el) => el.addEventListener('click', () => {
    const g = JSON.parse(el.dataset.pawn);
    sheet('Empeño', `
      <p style="margin:0 0 16px;font-weight:550">${esc(g.description)}</p>
      <div class="field"><label>Estado</label>
        <div class="seg">${Object.entries(COLLATERAL_LABEL).map(([k, v]) => `<button type="button" data-st="${k}" class="${g.status === k ? 'active' : ''}">${v}</button>`).join('')}</div></div>
      ${state.me.role === 'owner' ? '<button class="btn danger block" style="margin-top:20px" data-del>Borrar empeño</button>' : ''}`, (s, close) => {
      s.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', async () => {
        try { await api('/collaterals/' + g.id, { method: 'PUT', body: { status: b.dataset.st } }); close(); toast('Empeño actualizado'); done(); } catch (e) { toast(e.message); }
      }));
      s.querySelector('[data-del]')?.addEventListener('click', async () => {
        try { await api('/collaterals/' + g.id, { method: 'DELETE' }); close(); toast('Empeño borrado'); done(); } catch (e) { toast(e.message); }
      });
    });
  }));
}

function collateralSheet({ client, loans = [], clients }, done) {
  sheet('Nuevo empeño', `
    <form class="form">
      ${client ? `<input type="hidden" name="client_id" value="${client.id}"><div class="muted small">Cliente: ${esc(client.name)}</div>`
        : `<div class="field"><label>Cliente *</label><select class="input" name="client_id" required><option value="">Elegí un cliente</option>${clients.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>`}
      ${loans.length ? `<div class="field"><label>¿Para qué préstamo?</label><select class="input" name="loan_id"><option value="">Ninguno en particular</option>${loans.map((l) => `<option value="${l.id}">#${l.id} · ${fmtMoney(l.principal)} · ${FREQ[l.frequency]}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label>¿Qué dejó? *</label><input class="input" name="description" required placeholder="Ej: Notebook Lenovo con cargador"></div>
      <div class="field"><label>Valor estimado</label><div class="input-money"><span>$</span><input class="input num" name="estimated_value" inputmode="decimal"></div></div>
      ${photoField('Foto')}
      <div class="field"><label>Notas</label><input class="input" name="notes" placeholder="Estado, número de serie, etc."></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Guardar empeño</button>
    </form>`, (el, close) => {
    const getPhoto = photoPicker(el.querySelector('.photo-pick'));
    handleSubmit(el.querySelector('form'), async (d) => {
      await api('/collaterals', { method: 'POST', body: { ...d, estimated_value: parseAmount(d.estimated_value) || null, photo: getPhoto() ?? null } });
      close();
      toast('Empeño guardado');
      done();
    });
  });
}

async function viewCollaterals({ query, isCurrent }) {
  const page = shell({ title: 'Empeños', back: '/mas' });
  const st = query.get('estado') || 'held';
  page.innerHTML = `
    <div class="page-head"><div><h1>Empeños</h1><p class="muted small">Lo que tus clientes dejaron como garantía</p></div></div>
    <div class="chips">${[['held', 'En guarda'], ['returned', 'Devueltos'], ['sold', 'Vendidos'], ['all', 'Todos']].map(([k, l]) => `<a class="chip ${k === st ? 'active' : ''}" href="#/empenos?estado=${k}" style="display:inline-flex;align-items:center">${l}</a>`).join('')}</div>
    <div data-body><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    <button class="fab" aria-label="Nuevo empeño">${icon('plus')}</button>`;
  const [{ collaterals }, { clients }] = await Promise.all([api('/collaterals?status=' + st), api('/clients')]);
  if (!isCurrent()) return;
  const total = collaterals.reduce((s, g) => s + (g.estimated_value || 0), 0);
  page.querySelector('[data-body]').innerHTML = `
    ${collaterals.length ? `<p class="muted small" style="margin:0 2px 10px">${collaterals.length} ${collaterals.length === 1 ? 'objeto' : 'objetos'} · valor estimado ${fmtMoney(total)}</p>` : ''}
    <div class="list">${collaterals.length ? collaterals.map(collateralRow).join('') : emptyBox('No hay empeños acá', 'box')}</div>`;
  bindCollateralRows(page, () => router());
  page.querySelector('.fab').onclick = () => {
    if (!clients.length) return toast('Primero cargá un cliente');
    collateralSheet({ clients }, () => router());
  };
}

/* ───────────── Capital ───────────── */
async function viewCapital({ isCurrent }) {
  const page = shell({ title: 'Capital', back: '/mas' });
  loading(page);
  const [d, { movements }] = await Promise.all([api('/dashboard'), api('/capital')]);
  if (!isCurrent()) return;
  const owner = state.me.role === 'owner';
  page.innerHTML = `
    <div class="page-head"><div><h1>Capital</h1><p class="muted small">Tu plata para prestar</p></div></div>
    <div class="hero">
      <div class="label">Disponible ahora</div>
      <div class="big num">${fmtMoney(d.capital.available)}</div>
      <div class="hero-row">
        <div><div class="label">En la calle</div><div class="v num">${fmtMoney(d.capital.on_street)}</div></div>
        <div><div class="label">Capital total</div><div class="v num">${fmtMoney(d.capital.available + d.capital.on_street)}</div></div>
      </div>
    </div>
    <div class="card pad small muted" style="margin-top:10px;line-height:1.55">
      <strong style="color:var(--ink)">¿Cómo se calcula?</strong><br>
      Disponible = lo que cargaste − lo que retiraste − lo que prestaste + lo que cobraste.<br>
      En la calle = la parte del capital prestado que todavía no volvió (sin contar intereses).
    </div>
    ${owner ? `<div class="btn-row" style="margin-top:14px"><button class="btn" data-add="deposit">${icon('plus')} Ingresar capital</button><button class="btn secondary" data-add="withdraw">Retirar</button></div>` : ''}
    <div class="section"><div class="section-head"><h2>Movimientos</h2></div>
      <div class="list">${movements.length ? movements.map((m) => `
        <div class="row" style="cursor:default">
          <div class="avatar" style="border-radius:10px">${icon(m.type === 'deposit' ? 'plus' : 'logout', 18)}</div>
          <div class="main"><div class="title">${m.type === 'deposit' ? 'Ingreso de capital' : 'Retiro'}</div><div class="sub">${esc(fmtDate(m.date, { year: true }))}${m.note ? ' · ' + esc(m.note) : ''}</div></div>
          <div class="end amount num">${m.type === 'deposit' ? '+' : '−'}${fmtMoney(m.amount)}</div>
          ${owner ? `<button class="btn ghost sm" data-del="${m.id}" aria-label="Borrar">${icon('trash')}</button>` : ''}
        </div>`).join('') : emptyBox('Cargá el capital con el que empezás a prestar', 'wallet')}</div></div>`;
  page.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
    const dep = b.dataset.add === 'deposit';
    sheet(dep ? 'Ingresar capital' : 'Retirar capital', `
      <form class="form">
        <div class="field"><label>Monto</label><div class="input-money"><span>$</span><input class="input num" name="amount" inputmode="decimal" required style="font-size:20px;height:54px;font-weight:600"></div></div>
        <div class="field"><label>Fecha</label><input class="input" type="date" name="date" value="${todayISO()}"></div>
        <div class="field"><label>Nota</label><input class="input" name="note" placeholder="${dep ? 'Ej: aporte inicial' : 'Ej: retiro de ganancias'}"></div>
        <div class="error-box hidden"></div>
        <button class="btn block" type="submit">Guardar</button>
      </form>`, (el, close) => handleSubmit(el.querySelector('form'), async (f) => {
      await api('/capital', { method: 'POST', body: { ...f, type: b.dataset.add, amount: parseAmount(f.amount) } });
      close(); toast('Movimiento guardado'); router();
    }));
  }));
  page.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmSheet('Borrar movimiento', '¿Querés borrar este movimiento de capital?', { okText: 'Borrar', danger: true }))) return;
    await api('/capital/' + b.dataset.del, { method: 'DELETE' }); toast('Movimiento borrado'); router();
  }));
}

/* ───────────── Más / Configuración ───────────── */
async function viewMore({ isCurrent }) {
  const page = shell();
  const owner = state.me.role === 'owner';
  page.innerHTML = `
    <div class="page-head"><div><h1>Más</h1><p class="muted small">${esc(state.me.name)} · ${owner ? 'Dueño' : 'Cobrador'}</p></div></div>
    <div class="list">
      <a class="row" href="#/empenos"><div class="avatar" style="border-radius:10px">${icon('box', 18)}</div><div class="main"><div class="title">Empeños</div><div class="sub">Garantías que dejaron tus clientes</div></div>${icon('chevron', 18)}</a>
      <a class="row" href="#/capital"><div class="avatar" style="border-radius:10px">${icon('wallet', 18)}</div><div class="main"><div class="title">Capital</div><div class="sub">Ingresos, retiros y disponible</div></div>${icon('chevron', 18)}</a>
    </div>
    ${owner ? `
    <div class="section"><div class="section-head"><h2>Mi negocio</h2></div>
      <form class="form card pad" data-tenant>
        <div data-logo>${photoField('Logo', 'Se muestra arriba y al ingresar')}</div>
        <div class="field"><label>Nombre del negocio</label><input class="input" name="name" value="${esc(state.tenant.name)}" required></div>
        <div class="field"><label>Color de tu marca</label>
          <div class="swatches">${Object.entries(ACCENTS).map(([k, a]) => `<button type="button" class="swatch ${k === (state.tenant.accent || 'verde') ? 'active' : ''}" data-accent="${k}"><span style="background:${a.accent}"></span>${a.name}</button>`).join('')}</div>
          <input type="hidden" name="accent" value="${esc(state.tenant.accent || 'verde')}">
          <span class="hint">Se usa en botones y en lo que está al día. La base siempre queda en negro y blanco.</span></div>
        <div class="error-box hidden"></div>
        <button class="btn" type="submit">Guardar</button>
      </form></div>
    <div class="section"><div class="section-head"><h2>Intereses y cobros</h2></div>
      <form class="form card pad" data-rates>
        <p class="muted small" style="margin:0">Son los valores que aparecen al crear un préstamo. En cada préstamo los podés cambiar.</p>
        <div class="field"><label>¿Cómo cobrás el interés?</label>
          <select class="input" name="default_interest_mode">
            <option value="total" ${state.tenant.default_interest_mode === 'total' ? 'selected' : ''}>Un % total sobre el préstamo</option>
            <option value="per_period" ${state.tenant.default_interest_mode === 'per_period' ? 'selected' : ''}>Un % por día / semana / mes</option>
          </select></div>
        <div class="grid-2">
          <div class="field"><label>Interés %</label><input class="input num" name="default_interest_rate" inputmode="decimal" value="${esc(state.tenant.default_interest_rate)}"></div>
          <div class="field"><label>Recargo mora % por día</label><input class="input num" name="default_late_rate" inputmode="decimal" value="${esc(state.tenant.default_late_rate)}"></div>
        </div>
        <label class="check"><input type="checkbox" name="whatsapp_on_payment" ${state.tenant.whatsapp_on_payment ? 'checked' : ''}> Abrir WhatsApp con el comprobante al registrar un pago</label>
        <div class="error-box hidden"></div>
        <button class="btn" type="submit">Guardar</button>
      </form></div>
    <div class="section"><div class="section-head"><h2>Usuarios</h2><a href="#" data-add-user>+ Agregar</a></div>
      <div class="list" data-users><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
      <p class="muted tiny" style="margin:8px 2px 0">Los cobradores pueden cargar clientes, préstamos y pagos, pero no borrar pagos ni tocar el capital.</p></div>` : ''}
    <div class="section"><div class="section-head"><h2>Mi cuenta</h2></div>
      <div class="list">
        <a class="row" href="#" data-pass><div class="avatar" style="border-radius:10px">${icon('lock', 18)}</div><div class="main"><div class="title">Cambiar contraseña</div></div>${icon('chevron', 18)}</a>
        <a class="row" href="#" data-out><div class="avatar" style="border-radius:10px">${icon('logout', 18)}</div><div class="main"><div class="title">Cerrar sesión</div></div></a>
      </div></div>`;
  page.querySelector('[data-out]').addEventListener('click', (e) => { e.preventDefault(); doLogout(); });
  page.querySelector('[data-pass]').addEventListener('click', (e) => { e.preventDefault(); passwordSheet(); });
  if (!owner) return;
  const getLogo = photoPicker(page.querySelector('[data-logo] .photo-pick'), { initial: state.tenant.logo, max: 256, type: 'image/png' });
  const tenantForm = page.querySelector('[data-tenant]');
  page.querySelectorAll('[data-accent]').forEach((b) => b.addEventListener('click', () => {
    page.querySelectorAll('[data-accent]').forEach((x) => x.classList.toggle('active', x === b));
    tenantForm.elements.accent.value = b.dataset.accent;
    applyAccent(b.dataset.accent); // vista previa al instante
  }));
  handleSubmit(page.querySelector('[data-tenant]'), async (d) => {
    const logo = getLogo();
    await api('/tenant', { method: 'PUT', body: { name: d.name, accent: d.accent, ...(logo !== undefined ? { logo } : {}) } });
    state.tenant.name = d.name;
    state.tenant.accent = d.accent;
    if (logo !== undefined) state.tenant.logo = logo;
    rememberBrand();
    toast('Datos del negocio guardados');
    router();
  });
  handleSubmit(page.querySelector('[data-rates]'), async (d) => {
    const body = {
      name: state.tenant.name,
      default_interest_mode: d.default_interest_mode,
      default_interest_rate: parseAmount(d.default_interest_rate),
      default_late_rate: parseAmount(d.default_late_rate),
      whatsapp_on_payment: d.whatsapp_on_payment,
    };
    await api('/tenant', { method: 'PUT', body });
    Object.assign(state.tenant, body, { whatsapp_on_payment: body.whatsapp_on_payment ? 1 : 0 });
    toast('Configuración guardada');
  });
  const loadUsers = async () => {
    const { users } = await api('/users');
    if (!isCurrent()) return;
    const el = page.querySelector('[data-users]');
    el.innerHTML = users.map((u) => `
      <div class="row" data-user='${esc(JSON.stringify(u))}'>${avatar(u.name)}
        <div class="main"><div class="title">${esc(u.name)}</div><div class="sub">@${esc(u.username)} · ${u.role === 'owner' ? 'Dueño' : 'Cobrador'}</div></div>
        <div class="end">${u.active ? '' : pill('pagado', 'Desactivado')}</div></div>`).join('');
    el.querySelectorAll('[data-user]').forEach((r) => r.addEventListener('click', () => userSheet(JSON.parse(r.dataset.user), loadUsers)));
  };
  page.querySelector('[data-add-user]').addEventListener('click', (e) => { e.preventDefault(); userSheet(null, loadUsers); });
  await loadUsers();
}

function userSheet(u, done) {
  const self = u && u.id === state.me.id;
  sheet(u ? u.name : 'Nuevo usuario', u ? `
    <form class="form">
      <div class="muted small">@${esc(u.username)} · ${u.role === 'owner' ? 'Dueño' : 'Cobrador'}</div>
      <div class="field"><label>Nueva contraseña</label><input class="input" name="password" type="password" minlength="8" placeholder="Dejala vacía para no cambiarla"></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Guardar</button>
      ${self ? '' : `<button class="btn ${u.active ? 'danger' : 'secondary'} block" type="button" data-toggle>${u.active ? 'Desactivar usuario' : 'Activar usuario'}</button>`}
    </form>` : `
    <form class="form">
      <div class="field"><label>Nombre</label><input class="input" name="name" required></div>
      <div class="field"><label>Usuario</label><input class="input" name="username" autocapitalize="none" required><span class="hint">Con esto va a ingresar. Ej: juan.cobrador</span></div>
      <div class="field"><label>Contraseña</label><input class="input" name="password" type="password" minlength="8" required></div>
      <div class="field"><label>Permisos</label><select class="input" name="role"><option value="staff">Cobrador</option><option value="owner">Dueño (acceso total)</option></select></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Crear usuario</button>
    </form>`, (el, close) => {
    handleSubmit(el.querySelector('form'), async (d) => {
      if (u) { if (d.password) await api('/users/' + u.id, { method: 'PUT', body: { password: d.password } }); }
      else await api('/users', { method: 'POST', body: d });
      close(); toast('Usuario guardado'); done();
    });
    el.querySelector('[data-toggle]')?.addEventListener('click', async () => {
      try { await api('/users/' + u.id, { method: 'PUT', body: { active: !u.active } }); close(); toast('Usuario actualizado'); done(); } catch (e) { toast(e.message); }
    });
  });
}

function passwordSheet() {
  sheet('Cambiar contraseña', `
    <form class="form">
      <div class="field"><label>Contraseña actual</label><input class="input" name="current" type="password" autocomplete="current-password" required></div>
      <div class="field"><label>Nueva contraseña</label><input class="input" name="password" type="password" autocomplete="new-password" minlength="8" required></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Cambiar</button>
    </form>`, (el, close) => handleSubmit(el.querySelector('form'), async (d) => {
    await api('/me/password', { method: 'POST', body: d });
    close();
    toast('Contraseña cambiada. Ingresá de nuevo.');
    state.me = null;
    go('/login');
  }));
}

/* ───────────── Administración de la plataforma ───────────── */
function deleteTenantSheet(t) {
  sheet('Eliminar prestamista', `
    <p style="margin:0 0 10px">Se borran <b>para siempre</b> todos los datos de <b>${esc(t.name)}</b>: clientes, préstamos, cobros, empeños, capital y usuarios.</p>
    <p class="muted small" style="margin:0 0 16px">No se puede deshacer. Si solo querés que no entre más, mejor usá "Suspender cuenta".</p>
    <form class="form">
      <div class="field"><label>Para confirmar, escribí: ${esc(t.name)}</label><input class="input" name="confirm" autocomplete="off" required></div>
      <div class="error-box hidden"></div>
      <button class="btn danger block" type="submit">Eliminar para siempre</button>
    </form>`, (el, close) => {
    handleSubmit(el.querySelector('form'), async (d) => {
      await api('/admin/tenants/' + t.id, { method: 'DELETE', body: d });
      close(); toast('Prestamista eliminado'); router();
    });
  });
}

async function viewAdmin({ isCurrent }) {
  const page = shell({ action: `<button class="back-btn" data-out aria-label="Salir">${icon('logout', 18)}</button>` });
  page.innerHTML = `
    <div class="page-head"><div><h1>Prestamistas</h1><p class="muted small">Tocá uno para entrar a su sistema. Para tus propios préstamos, tocá "Administración" arriba y elegí "Ver sistema".</p></div></div>
    <div class="list" data-list><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    <div class="section"><div class="list"><a class="row" href="#" data-pass><div class="avatar" style="border-radius:10px">${icon('lock', 18)}</div><div class="main"><div class="title">Cambiar mi contraseña</div></div></a></div></div>
    <button class="fab" style="bottom:24px" aria-label="Nuevo prestamista">${icon('plus')}</button>`;
  app.querySelector('[data-out]').addEventListener('click', doLogout);
  page.querySelector('[data-pass]').addEventListener('click', (e) => { e.preventDefault(); passwordSheet(); });
  const { tenants } = await api('/admin/tenants');
  if (!isCurrent()) return;
  const list = page.querySelector('[data-list]');
  list.innerHTML = tenants.length ? tenants.map((t) => `
    <div class="row" data-t='${esc(JSON.stringify({ id: t.id, name: t.name, active: t.active, owner: t.owner_username }))}'>
      <div class="brand-logo">${brandMark(t.name, t.logo)}</div>
      <div class="main"><div class="title">${esc(t.name)}</div><div class="sub">@${esc(t.owner_username || '—')} · ${t.clients} clientes · ${t.active_loans} préstamos activos</div></div>
      <div class="end">${t.active ? pill('al_dia', 'Activo') : pill('en_mora', 'Suspendido')}</div>
    </div>`).join('') : emptyBox('Todavía no diste de alta ningún prestamista. Tocá + para crear el primero.', 'building');
  list.querySelectorAll('[data-t]').forEach((r) => r.addEventListener('click', () => {
    const t = JSON.parse(r.dataset.t);
    sheet(t.name, `
      ${t.active ? `<button class="btn block" data-enter style="margin-bottom:6px">${icon('loan', 18)} Entrar al sistema</button>
      <p class="muted tiny" style="margin-bottom:18px">Lo usás como si fueras el dueño. Arriba vas a tener un botón para volver.</p>` : ''}
      <div class="muted small" style="margin-bottom:14px">Usuario del dueño: @${esc(t.owner)}</div>
      <form class="form">
        <div class="field"><label>Nueva contraseña para el dueño</label><input class="input" name="password" type="password" minlength="8" required></div>
        <div class="error-box hidden"></div>
        <button class="btn secondary block" type="submit">Restablecer contraseña</button>
      </form>
      <button class="btn ${t.active ? 'danger' : ''} block" style="margin-top:12px" data-toggle>${t.active ? 'Suspender cuenta' : 'Reactivar cuenta'}</button>
      <p class="muted tiny" style="margin-top:8px">Suspender impide que entren, pero no borra ningún dato.</p>
      <button class="btn danger block" style="margin-top:22px" data-delete>${icon('trash', 18)} Eliminar prestamista</button>`, (el, close) => {
      handleSubmit(el.querySelector('form'), async (d) => {
        await api(`/admin/tenants/${t.id}/reset-password`, { method: 'POST', body: d });
        close(); toast('Contraseña restablecida');
      });
      el.querySelector('[data-enter]')?.addEventListener('click', async () => { close(); await enterTenant(t.id); });
      el.querySelector('[data-delete]').addEventListener('click', () => { close(); deleteTenantSheet(t); });
      el.querySelector('[data-toggle]').addEventListener('click', async () => {
        await api('/admin/tenants/' + t.id, { method: 'PUT', body: { active: !t.active } });
        close(); toast(t.active ? 'Cuenta suspendida' : 'Cuenta reactivada'); router();
      });
    });
  }));
  page.querySelector('.fab').addEventListener('click', () => sheet('Nuevo prestamista', `
    <form class="form">
      <div data-logo>${photoField('Logo del negocio', 'Opcional. Lo puede cambiar después.')}</div>
      <div class="field"><label>Nombre del negocio</label><input class="input" name="name" required placeholder="Ej: Créditos Rápidos SRL"></div>
      <div class="field"><label>Nombre del dueño</label><input class="input" name="owner_name" required></div>
      <div class="field"><label>Usuario para ingresar</label><input class="input" name="username" autocapitalize="none" required></div>
      <div class="field"><label>Contraseña inicial</label><input class="input" name="password" type="password" minlength="8" required><span class="hint">Pasásela al cliente; la puede cambiar después.</span></div>
      <div class="error-box hidden"></div>
      <button class="btn block" type="submit">Crear prestamista</button>
    </form>`, (el, close) => {
    const getLogo = photoPicker(el.querySelector('.photo-pick'), { max: 256, type: 'image/png' });
    handleSubmit(el.querySelector('form'), async (d) => {
      await api('/admin/tenants', { method: 'POST', body: { ...d, logo: getLogo() ?? null } });
      close(); toast('Prestamista creado'); router();
    });
  }));
}

void STATE_LABEL;
