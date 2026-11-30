// Crea y actualiza las tablas de la base de datos sola, la primera vez que se usa.
// Así, al publicar desde GitHub, no hace falta correr ningún comando a mano.
// Usa la misma tabla de control que "wrangler d1 migrations", así ambos métodos conviven.
import m0001 from '../migrations/0001_init.sql';
import m0002 from '../migrations/0002_interes_y_whatsapp.sql';
import m0003 from '../migrations/0003_color_acento.sql';
import m0004 from '../migrations/0004_admin_entra.sql';
import m0005 from '../migrations/0005_sistema_propio.sql';

const MIGRATIONS = [
  ['0001_init.sql', m0001],
  ['0002_interes_y_whatsapp.sql', m0002],
  ['0003_color_acento.sql', m0003],
  ['0004_admin_entra.sql', m0004],
  ['0005_sistema_propio.sql', m0005],
];

let ready = null;

// Separa un archivo .sql en sentencias (sin comentarios).
function statements(sql) {
  return sql
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function run(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS d1_migrations (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT UNIQUE,
       applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  ).run();
  const { results } = await db.prepare('SELECT name FROM d1_migrations').all();
  const done = new Set(results.map((r) => r.name));
  for (const [name, sql] of MIGRATIONS) {
    if (done.has(name)) continue;
    await db.batch([
      ...statements(sql).map((s) => db.prepare(s)),
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(name),
    ]);
  }
}

export function ensureSchema(db) {
  if (!ready) ready = run(db).catch((e) => { ready = null; throw e; });
  return ready;
}
