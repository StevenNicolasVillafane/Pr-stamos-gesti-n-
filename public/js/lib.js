// Herramientas comunes de la interfaz: conexión con el servidor, formatos, íconos, ventanas y avisos.

export const state = { me: null, tenant: null };

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* vacío */ }
  if (!res.ok) {
    if (res.status === 401 && path !== '/login' && path !== '/me') {
      state.me = null;
      location.hash = '#/login';
    }
    throw new ApiError(res.status, data?.error || 'No se pudo conectar. Revisá tu conexión.');
  }
  return data;
}

/* ───── Formatos ───── */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function fmtMoney(n, { decimals } = {}) {
  const v = Number(n || 0);
  const d = decimals ?? (Math.abs(v % 1) > 0.004 ? 2 : 0);
  const cur = state.tenant?.currency || 'ARS';
  try {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: cur, minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  } catch {
    return '$ ' + v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export function fmtDate(s, { weekday = false, year = false } = {}) {
  if (!s) return '';
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const base = `${d} ${MONTHS[m - 1]}${year ? ' ' + y : ''}`;
  return weekday ? `${WEEKDAYS[dt.getUTCDay()]} ${base}` : base;
}

export function relDays(n) {
  if (n <= 0) return 'hoy';
  if (n === 1) return '1 día';
  return `${n} días`;
}

export const FREQ = { daily: 'Diario', weekly: 'Semanal', monthly: 'Mensual' };
export const FREQ_UNIT = { daily: ['día', 'días'], weekly: ['semana', 'semanas'], monthly: ['mes', 'meses'] };
export const STATE_LABEL = { al_dia: 'Al día', en_mora: 'En mora', pagado: 'Pagado', sin_deuda: 'Sin deuda' };
export const COLLATERAL_LABEL = { held: 'En guarda', returned: 'Devuelto', sold: 'Vendido' };

export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
}

export function avatar(name, photo, cls = '') {
  return `<div class="avatar ${cls}">${photo ? `<img src="${esc(photo)}" alt="">` : esc(initials(name))}</div>`;
}

export function pill(stateKey, label) {
  return `<span class="pill ${stateKey}">${esc(label ?? STATE_LABEL[stateKey] ?? stateKey)}</span>`;
}

export function todayISO() {
  const tz = state.tenant?.timezone || 'America/Argentina/Buenos_Aires';
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function waLink(phone, msg = '') {
  let digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length <= 10) digits = '549' + digits.replace(/^0/, ''); // números argentinos sin código de país
  return `https://wa.me/${digits}${msg ? '?text=' + encodeURIComponent(msg) : ''}`;
}

/* ───── Íconos (trazos simples) ───── */
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5c1.9.8 3 2.7 3 5.5"/>',
  loan: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><circle cx="12" cy="12.5" r="2.6"/><path d="M6 9.5v.01M18 15.5v.01"/>',
  cash: '<path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 1.6 2.6 4.5 3.2 4.5 1.6 4.5 3.3-2 3-4.5 3-4.5-1.3-4.5-3"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  phone: '<path d="M5 3h3.5l1.8 4.5-2.3 1.4a11 11 0 0 0 7.1 7.1l1.4-2.3L21 15.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  chat: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.1z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 13.5h.01"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  trend: '<path d="M3 17 9 11l4 4 8-8M15 7h6v6"/>',
};
export function icon(name, size) {
  const s = size ? ` width="${size}" height="${size}"` : '';
  return `<svg viewBox="0 0 24 24"${s} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

/* ───── Avisos ───── */
let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ───── Ventana inferior (en celular) / central (en compu) ───── */
export function sheet(title, bodyHtml, onMount) {
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      <div class="sheet-head"><h2>${esc(title)}</h2><button class="sheet-close" aria-label="Cerrar">${icon('close', 18)}</button></div>
      <div class="sheet-body">${bodyHtml}</div>
    </div>`;
  const close = () => { bg.remove(); document.body.style.overflow = ''; };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg.querySelector('.sheet-close').addEventListener('click', close);
  document.body.appendChild(bg);
  document.body.style.overflow = 'hidden';
  onMount?.(bg.querySelector('.sheet-body'), close);
  return close;
}

export function confirmSheet(title, message, { okText = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const close = sheet(title, `<p class="muted" style="margin:0 0 18px">${esc(message)}</p>
      <div class="btn-row"><button class="btn secondary" data-no>Cancelar</button><button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(okText)}</button></div>`,
    (el, closeFn) => {
      el.querySelector('[data-no]').onclick = () => { done = true; closeFn(); resolve(false); };
      el.querySelector('[data-ok]').onclick = () => { done = true; closeFn(); resolve(true); };
    });
    const obs = new MutationObserver(() => { if (!done && !document.querySelector('.sheet-bg')) { obs.disconnect(); resolve(false); } });
    obs.observe(document.body, { childList: true });
    void close;
  });
}

/* ───── Formularios ───── */
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else out[el.name] = el.value;
  }
  return out;
}

// Envía un formulario mostrando errores dentro de él y bloqueando el botón mientras tanto.
export function handleSubmit(form, fn) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const err = form.querySelector('.error-box');
    if (err) err.classList.add('hidden');
    if (btn) btn.disabled = true;
    try {
      await fn(formData(form));
    } catch (ex) {
      if (err) { err.textContent = ex.message; err.classList.remove('hidden'); } else toast(ex.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

/* ───── Fotos: se achican en el celular antes de subirlas ───── */
export function readImage(file, { max = 640, type = 'image/jpeg', quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Elegí una imagen'));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL(type, quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}

// Conecta un <input type=file> a una vista previa; devuelve una función que da la imagen elegida.
export function photoPicker(root, { initial = null, max, type } = {}) {
  let value; // undefined = sin cambios
  const input = root.querySelector('input[type=file]');
  const thumb = root.querySelector('.thumb');
  const removeBtn = root.querySelector('[data-remove]');
  const show = (src) => {
    thumb.innerHTML = src ? `<img src="${esc(src)}" alt="">` : icon('camera', 22);
    removeBtn?.classList.toggle('hidden', !src);
  };
  show(initial);
  input.addEventListener('change', async () => {
    try {
      value = await readImage(input.files[0], { max, type });
      show(value);
    } catch (e) { toast(e.message); }
  });
  removeBtn?.addEventListener('click', () => { value = null; input.value = ''; show(null); });
  return () => value;
}

export function photoField(label, hint = 'Podés sacar una foto con el celular') {
  return `<div class="field"><label>${esc(label)}</label>
    <div class="photo-pick">
      <label style="cursor:pointer"><div class="thumb">${icon('camera', 22)}</div><input type="file" accept="image/*" class="hidden"></label>
      <div style="display:grid;gap:6px">
        <span class="hint">${esc(hint)}</span>
        <button type="button" class="btn ghost sm hidden" data-remove style="justify-self:start;padding:0">Quitar foto</button>
      </div>
    </div></div>`;
}

// Entiende montos escritos como "100000", "100.000", "1.500,50" o "1500.50".
export function parseAmount(v) {
  let s = String(v ?? '').trim().replace(/[$\s]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/* ───── Color de acento de cada prestamista ───── */
export const ACCENTS = {
  verde: { name: 'Verde', accent: '#166534', soft: '#edf5ef', line: '#cfe3d4' },
  azul: { name: 'Azul marino', accent: '#1e3a5f', soft: '#edf1f6', line: '#cfd9e6' },
  petroleo: { name: 'Petróleo', accent: '#115e59', soft: '#ebf4f3', line: '#cce2df' },
  dorado: { name: 'Dorado', accent: '#8a6a1c', soft: '#f7f2e6', line: '#e8dcbc' },
  grafito: { name: 'Grafito', accent: '#18181b', soft: '#f0f0ef', line: '#dcdcda' },
};
export function applyAccent(key) {
  const a = ACCENTS[key] || ACCENTS.verde;
  const r = document.documentElement.style;
  r.setProperty('--accent', a.accent);
  r.setProperty('--accent-soft', a.soft);
  r.setProperty('--accent-line', a.line);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#0a0a0a');
}
