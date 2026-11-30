// Datos de ejemplo para probar el sistema sin cargar todo a mano.
import { addDays, round2 } from './util.js';

const CLIENTS = [
  { name: 'María González', dni: '30.456.789', phone: '11 5432-1098', whatsapp: '11 5432-1098', address: 'Av. Rivadavia 4520, CABA', notes: 'Paga siempre en efectivo, a la mañana.' },
  { name: 'Jorge Ramírez', dni: '27.123.456', phone: '11 6789-0123', address: 'Calle 12 N° 845, La Plata', notes: 'Tiene un almacén. Cobrar en el local.' },
  { name: 'Lucía Fernández', dni: '35.987.654', phone: '11 4321-8765', address: 'Mitre 230, Quilmes', notes: '' },
  { name: 'Carlos Medina', dni: '25.654.321', phone: '11 3210-5678', address: 'San Martín 1500, Morón', notes: 'Atrasado. Llamar antes de pasar.' },
  { name: 'Ana Suárez', dni: '38.222.111', phone: '11 2109-4321', address: 'Belgrano 77, Avellaneda', notes: 'Referida por María González.' },
  { name: 'Diego Torres', dni: '32.111.999', phone: '11 7654-3210', address: 'Colón 980, Lanús', notes: '' },
];

// [cliente, capital, interés %, frecuencia, cuotas, hace cuántos días empezó, cuotas pagadas, empeño]
const LOANS = [
  [0, 100000, 20, 'daily', 24, 10, 10, null],
  [1, 300000, 30, 'weekly', 8, 30, 4, ['Moto Honda Wave 110 (papeles)', 900000]],
  [2, 50000, 20, 'daily', 20, 20, 20, null],
  [3, 200000, 25, 'weekly', 10, 45, 3, ['Celular Samsung A54', 250000]],
  [4, 500000, 40, 'monthly', 6, 75, 2, ['Anillo de oro 18k', 600000]],
  [5, 80000, 20, 'daily', 24, 14, 6, null],
];

export async function seedDemo({ db, tid, today, buildPlan, reallocate }) {
  await db.prepare("INSERT INTO capital_movements (tenant_id, type, amount, note, date) VALUES (?, 'deposit', 2000000, 'Capital inicial (ejemplo)', ?)")
    .bind(tid, addDays(today, -90)).run();
  const ids = [];
  for (const c of CLIENTS) {
    const r = await db.prepare('INSERT INTO clients (tenant_id, name, dni, phone, whatsapp, address, notes) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(tid, c.name, c.dni, c.phone, c.whatsapp || c.phone, c.address, c.notes || null).first();
    ids.push(r.id);
  }
  for (const [ci, principal, rate, frequency, n, ago, paidCount, pawn] of LOANS) {
    const input = { principal, interest_rate: rate, installments_count: n, frequency, start_date: addDays(today, -ago), skip_sundays: 0 };
    const plan = buildPlan(input);
    const loan = await db.prepare(`INSERT INTO loans (tenant_id, client_id, principal, interest_rate, late_rate, frequency, installments_count, installment_amount, total_amount, start_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
      .bind(tid, ids[ci], principal, rate, 1, frequency, n, plan.installment_amount, plan.total, input.start_date).first();
    const stmts = plan.items.map((i) =>
      db.prepare('INSERT INTO installments (tenant_id, loan_id, number, due_date, amount) VALUES (?, ?, ?, ?, ?)').bind(tid, loan.id, i.number, i.due_date, i.amount));
    for (const i of plan.items.slice(0, paidCount)) {
      const date = i.due_date > today ? today : i.due_date;
      stmts.push(db.prepare("INSERT INTO payments (tenant_id, loan_id, client_id, amount, date, method) VALUES (?, ?, ?, ?, ?, 'efectivo')")
        .bind(tid, loan.id, ids[ci], round2(i.amount), date));
    }
    if (pawn) {
      stmts.push(db.prepare('INSERT INTO collaterals (tenant_id, client_id, loan_id, description, estimated_value) VALUES (?, ?, ?, ?, ?)')
        .bind(tid, ids[ci], loan.id, pawn[0], pawn[1]));
    }
    await db.batch(stmts);
    await reallocate({ DB: db }, tid, loan.id);
  }
}
