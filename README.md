# Cobrix

Sistema web para prestamistas. Cada prestamista que compra el sistema entra con su usuario y contraseña, ve **su propio nombre y logo**, y **solo ve sus datos**.

## Qué hace

- **Clientes**: nombre, DNI, teléfono, WhatsApp, dirección, foto y notas. Botones para llamar o escribir por WhatsApp.
- **Comprobante por WhatsApp**: al registrar un pago se abre WhatsApp con el comprobante ya escrito (monto, cuotas pagadas, saldo y próxima cuota). Solo hay que tocar "Enviar".
- **Capital**: lo que cargaste para prestar, lo disponible y lo que está en la calle.
- **Préstamos** diarios, semanales o mensuales, con interés, cantidad de cuotas y fechas. En los diarios se puede elegir no cobrar los domingos.
- **Mora**: quién está al día, quién está atrasado, cuánto debe y cuántos días de atraso tiene.
- **Empeños**: qué dejó cada cliente como garantía (con foto y valor), y si está en guarda, devuelto o vendido.
- **Cobros**: registro de todos los pagos, por día, semana o mes.
- **Panel**: los números importantes de un vistazo.
- **Usuarios**: el dueño puede crear cobradores. Los cobradores cargan clientes, préstamos y pagos, pero no pueden borrar pagos ni tocar el capital.
- **Color de marca**: cada prestamista elige su color de acento (verde, azul marino, petróleo, dorado o grafito). La base siempre es negra y blanca.
- **Administración** (para vos): dar de alta prestamistas nuevos, suspenderlos y restablecer su contraseña.

## Cómo se calculan los números

- **Interés**: cada prestamista elige cómo lo cobra (y lo puede cambiar en cada préstamo):
  - **Total**: prestás $100.000 al 20% → se cobra $120.000, en cuotas iguales.
  - **Por día / semana / mes**: prestás $100.000 al 1% por día en 30 cuotas → 30% de interés → $130.000.
- **Recargo por mora**: un % por día sobre cada cuota vencida, por los días que lleva vencida. Se cobra aparte al registrar el pago (se puede cambiar o dejar en 0). Poné 0% si no se cobra recargo.
- **Primera cuota**: vence un período después de la fecha del préstamo (un día, una semana o un mes).
- **Pagos**: cada pago se aplica a la cuota más vieja que falte pagar. Se aceptan pagos parciales.
- **En mora**: el cliente tiene alguna cuota con fecha vencida que no pagó completa.
- **Capital disponible** = lo que ingresaste − lo que retiraste − lo que prestaste + lo que cobraste.
- **En la calle** = la parte del capital prestado que todavía no volvió (sin contar intereses).

## Cómo está armado (técnico)

- `src/` – el servidor (Cloudflare Worker): login, permisos y toda la lógica.
- `public/` – las pantallas (HTML, CSS y JavaScript, sin dependencias).
- `migrations/` – la estructura de la base de datos D1.
- Contraseñas guardadas con PBKDF2 (nunca en texto). Sesiones con cookie segura. Bloqueo después de 8 intentos fallidos.
- Cada tabla tiene `tenant_id` y cada consulta filtra por el prestamista de la sesión.

## Probarlo en tu computadora

```bash
npm install
echo 'SETUP_KEY="una-clave-secreta"' > .dev.vars
npm run db:local
npm run dev
```

Abrí http://localhost:8787, creá tu usuario administrador con la clave de instalación, creá un prestamista y entrá con él. En el panel vas a ver el botón **"Datos de ejemplo"** para cargar clientes y préstamos de prueba.

## Publicarlo en Cloudflare (una sola vez)

1. En Cloudflare: **Workers & Pages → Create → Import a repository** y elegir este repositorio.
   - Nombre: `gestion-prestamos`. Comando de deploy: `npx wrangler deploy`.
   - La base de datos `prestamos-db` se crea sola en el primer deploy, y las tablas se arman solas la primera vez que se usa.
2. En el Worker: **Settings → Variables and Secrets → Add** → tipo *Secret*, nombre `SETUP_KEY`, y una clave secreta.
3. Entrar a la dirección `https://gestion-prestamos.<tu-cuenta>.workers.dev`. La primera vez te pide la clave de instalación para crear tu usuario administrador.

Desde ahí, cada cambio que se une a la rama `main` se publica solo.

**Estado actual:** el Worker `gestion-prestamos` está conectado a este repositorio (Settings → Builds, rama `main`) desde el 30/11/2026, así que cada cambio unido a `main` se publica automáticamente.

**Por terminal** (alternativa): `npx wrangler login`, `npx wrangler deploy` y `npx wrangler secret put SETUP_KEY`.
