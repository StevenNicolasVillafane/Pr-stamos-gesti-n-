// Utilidades compartidas: respuestas JSON, errores, fechas y dinero.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new HttpError(415, 'Formato no soportado');
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Datos inválidos');
  }
}

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function money(v, field = 'monto', { allowZero = false } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) throw new HttpError(400, `El ${field} no es válido`);
  if (n > 1e12) throw new HttpError(400, `El ${field} es demasiado grande`);
  return round2(n);
}

export function text(v, max = 500) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s.slice(0, max);
}

export function requiredText(v, field, max = 200) {
  const s = text(v, max);
  if (!s) throw new HttpError(400, `Falta completar: ${field}`);
  return s;
}

// Imágenes guardadas como data URL. Se comprimen en el navegador antes de subir.
export function image(v) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const s = String(v);
  if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(s)) throw new HttpError(400, 'La imagen no es válida');
  if (s.length > 900_000) throw new HttpError(400, 'La imagen es demasiado pesada');
  return s;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isoDate(v, field = 'fecha') {
  const s = String(v || '');
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) throw new HttpError(400, `La ${field} no es válida`);
  return s;
}

// "Hoy" según la zona horaria del prestamista.
export function today(tz = 'America/Argentina/Buenos_Aires') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const toUTC = (s) => new Date(s + 'T00:00:00Z');
const fromUTC = (d) => d.toISOString().slice(0, 10);

export function addDays(s, n) {
  const d = toUTC(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

export function addMonths(s, n) {
  const d = toUTC(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return fromUTC(d);
}

export function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86_400_000);
}

export function isSunday(s) {
  return toUTC(s).getUTCDay() === 0;
}

export function monthStart(s) {
  return s.slice(0, 8) + '01';
}
