// Cálculos de préstamos: plan de cuotas, aplicación de pagos y estado de mora.
import { round2, addDays, addMonths, isSunday, daysBetween } from './util.js';

// Interés simple.
// - 'total': el % se cobra una sola vez → total = capital × (1 + interés%).
// - 'per_period': el % se cobra por cada día/semana/mes → total = capital × (1 + interés% × cuotas).
export function buildPlan({ principal, interest_rate, interest_mode = 'total', installments_count, frequency, start_date, skip_sundays }) {
  const factor = interest_mode === 'per_period' ? (interest_rate / 100) * installments_count : interest_rate / 100;
  const total = round2(principal * (1 + factor));
  const base = Math.floor((total / installments_count) * 100) / 100;
  const last = round2(total - base * (installments_count - 1));
  const items = [];
  let date = start_date;
  for (let i = 1; i <= installments_count; i++) {
    if (frequency === 'daily') {
      date = addDays(date, 1);
      if (skip_sundays) while (isSunday(date)) date = addDays(date, 1);
    } else if (frequency === 'weekly') {
      date = addDays(date, 7);
    } else {
      date = addMonths(start_date, i);
    }
    items.push({ number: i, due_date: date, amount: i === installments_count ? last : base });
  }
  return { total, installment_amount: base, items };
}

// Vuelve a repartir todos los pagos del préstamo sobre las cuotas, de la más vieja a la más nueva.
// Se usa al cargar o borrar un pago, así las cuotas siempre quedan bien.
export async function reallocate(env, tenantId, loanId) {
  const db = env.DB;
  const [{ results: insts }, { results: pays }] = await Promise.all([
    db.prepare('SELECT id, amount FROM installments WHERE loan_id = ? AND tenant_id = ? ORDER BY number').bind(loanId, tenantId).all(),
    db.prepare("SELECT amount, date FROM payments WHERE loan_id = ? AND tenant_id = ? AND kind = 'installment' ORDER BY date, id").bind(loanId, tenantId).all(),
  ]);
  const queue = pays.map((p) => ({ left: p.amount, date: p.date }));
  let qi = 0;
  const updates = [];
  let allPaid = true;
  for (const inst of insts) {
    let paid = 0;
    let paidAt = null;
    while (paid < inst.amount - 0.004 && qi < queue.length) {
      const take = Math.min(queue[qi].left, round2(inst.amount - paid));
      paid = round2(paid + take);
      queue[qi].left = round2(queue[qi].left - take);
      paidAt = queue[qi].date;
      if (queue[qi].left <= 0.004) qi++;
    }
    const complete = paid >= inst.amount - 0.004;
    if (!complete) allPaid = false;
    updates.push(
      db.prepare('UPDATE installments SET paid_amount = ?, paid_at = ? WHERE id = ?').bind(paid, complete ? paidAt : null, inst.id),
    );
  }
  updates.push(
    db.prepare('UPDATE loans SET status = ? WHERE id = ? AND tenant_id = ?').bind(allPaid ? 'paid' : 'active', loanId, tenantId),
  );
  await db.batch(updates);
}

// Resumen de cada préstamo: pagado, saldo, cuotas vencidas, días de atraso, próxima cuota.
export function loanSummarySQL(where = '1=1') {
  return `
    SELECT l.*, c.name AS client_name, c.phone AS client_phone, c.whatsapp AS client_whatsapp, c.photo AS client_photo,
      COALESCE((SELECT SUM(paid_amount) FROM installments i WHERE i.loan_id = l.id), 0) AS paid,
      COALESCE((SELECT SUM(amount - paid_amount) FROM installments i WHERE i.loan_id = l.id AND i.due_date < ?1 AND i.paid_amount < i.amount - 0.004), 0) AS overdue_amount,
      (SELECT COUNT(*) FROM installments i WHERE i.loan_id = l.id AND i.due_date < ?1 AND i.paid_amount < i.amount - 0.004) AS overdue_count,
      (SELECT MIN(due_date) FROM installments i WHERE i.loan_id = l.id AND i.due_date < ?1 AND i.paid_amount < i.amount - 0.004) AS oldest_overdue,
      (SELECT MIN(due_date) FROM installments i WHERE i.loan_id = l.id AND i.paid_amount < i.amount - 0.004) AS next_due,
      (SELECT COUNT(*) FROM installments i WHERE i.loan_id = l.id AND i.paid_amount >= i.amount - 0.004) AS paid_count,
      COALESCE((SELECT SUM((amount - paid_amount) * (julianday(?1) - julianday(due_date))) FROM installments i WHERE i.loan_id = l.id AND i.due_date < ?1 AND i.paid_amount < i.amount - 0.004), 0) AS overdue_day_amount,
      COALESCE((SELECT SUM(amount) FROM payments p WHERE p.loan_id = l.id AND p.kind = 'late_fee'), 0) AS late_fee_paid
    FROM loans l JOIN clients c ON c.id = l.client_id
    WHERE l.tenant_id = ?2 AND ${where}`;
}

export function decorateLoan(l, todayStr) {
  const balance = round2(l.total_amount - l.paid);
  const daysLate = l.oldest_overdue ? daysBetween(l.oldest_overdue, todayStr) : 0;
  let state = 'al_dia';
  if (l.status === 'paid') state = 'pagado';
  else if (l.overdue_count > 0) state = 'en_mora';
  // Capital que todavía está en la calle (sin contar intereses), en proporción a lo que falta cobrar.
  const principal_out = l.status === 'paid' ? 0 : round2(l.principal * (balance / l.total_amount));
  // Recargo por mora: % por día sobre cada cuota vencida, por los días que lleva vencida.
  const lateAccrued = l.status === 'paid' ? 0 : round2((l.overdue_day_amount * (l.late_rate || 0)) / 100);
  const late_fee_due = Math.max(0, round2(lateAccrued - l.late_fee_paid));
  const { overdue_day_amount, ...rest } = l;
  return { ...rest, paid: round2(l.paid), balance, overdue_amount: round2(l.overdue_amount), days_late: daysLate, state, principal_out, late_fee_due };
}
