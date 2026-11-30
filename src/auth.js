// Usuarios, contraseñas y sesiones.
import { HttpError } from './util.js';

const ITERATIONS = 100_000; // máximo que permite Cloudflare Workers para PBKDF2
const SESSION_DAYS = 30;
const MAX_FAILED = 8;          // intentos fallidos permitidos...
const FAILED_WINDOW = 15 * 60; // ...cada 15 minutos

const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array(hex.match(/.{2}/g).map((h) => parseInt(h, 16)));

export function randomHex(bytes = 32) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function sha256(s) {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

export async function hashPassword(password, saltHex = randomHex(16)) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: ITERATIONS },
    key,
    256,
  );
  return { hash: toHex(bits), salt: saltHex };
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function validatePassword(p) {
  if (typeof p !== 'string' || p.length < 8) throw new HttpError(400, 'La contraseña debe tener al menos 8 caracteres');
  if (p.length > 200) throw new HttpError(400, 'La contraseña es demasiado larga');
  return p;
}

export function validateUsername(u) {
  const s = String(u || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(s)) throw new HttpError(400, 'El usuario debe tener entre 3 y 40 letras, números, punto o guion');
  return s;
}

export async function login(env, username, password) {
  const now = Math.floor(Date.now() / 1000);
  const uname = String(username || '').trim().toLowerCase();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE username = ? AND at > ?')
    .bind(uname, now - FAILED_WINDOW).first();
  if (n >= MAX_FAILED) throw new HttpError(429, 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.');

  const user = await env.DB.prepare(
    `SELECT u.*, t.active AS tenant_active FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id WHERE u.username = ?`,
  ).bind(uname).first();

  // Siempre calculamos el hash para no revelar si el usuario existe.
  const { hash } = await hashPassword(String(password || ''), user?.pass_salt || '00'.repeat(16));
  if (!user || !safeEqual(hash, user.pass_hash)) {
    await env.DB.prepare('INSERT INTO login_attempts (username, at) VALUES (?, ?)').bind(uname, now).run();
    throw new HttpError(401, 'Usuario o contraseña incorrectos');
  }
  if (!user.active) throw new HttpError(403, 'Este usuario está desactivado');
  if (user.tenant_id && !user.tenant_active) throw new HttpError(403, 'La cuenta de este prestamista está suspendida');

  const token = randomHex(32);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await sha256(token), user.id, now + SESSION_DAYS * 86400),
    env.DB.prepare('DELETE FROM login_attempts WHERE username = ? OR at < ?').bind(uname, now - FAILED_WINDOW),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  ]);
  return token;
}

export function sessionCookie(token, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const maxAge = token ? SESSION_DAYS * 86400 : 0;
  return `sid=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

// Devuelve el usuario de la sesión actual (con los datos de su prestamista) o null.
export async function currentUser(env, request) {
  const token = readCookie(request, 'sid');
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const now = Math.floor(Date.now() / 1000);
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT u.id, u.tenant_id, u.username, u.name, u.role, u.active, u.home_tenant_id, s.acting_tenant_id,
            t.name AS tenant_name, t.active AS tenant_active, t.currency, t.timezone
       FROM sessions s
       JOIN users u ON u.id = s.user_id
  LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(tokenHash, now).first();
  if (!row || !row.active) return null;
  if (row.tenant_id && !row.tenant_active) return null;
  const { acting_tenant_id, ...user } = row;
  // El administrador entró al sistema de un prestamista: trabaja como dueño de ese negocio.
  if (user.role === 'super' && acting_tenant_id) {
    const t = await env.DB.prepare('SELECT id, name, active, currency, timezone FROM tenants WHERE id = ?').bind(acting_tenant_id).first();
    if (t && t.active) {
      return { ...user, tenant_id: t.id, tenant_name: t.name, tenant_active: 1, currency: t.currency, timezone: t.timezone, role: 'owner', is_super: true, token, tokenHash };
    }
  }
  return { ...user, is_super: user.role === 'super', token, tokenHash };
}

export async function logout(env, token) {
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

export async function logoutAllOf(env, userId) {
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}
