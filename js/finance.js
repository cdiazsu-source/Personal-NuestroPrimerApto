/**
 * finance.js — Cálculos financieros (funciones PURAS, sin DOM ni localStorage).
 *
 * Todo lo que hay aquí recibe datos y devuelve datos, de modo que puede
 * reutilizarse tal cual en un backend (Node, etc.).
 *
 * Convención: la tasa anual se interpreta como nominal anual y la tasa
 * mensual es tasaAnual / 12.
 */

/** Redondea a 2 decimales. */
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Tasa mensual (fracción) a partir de la tasa anual en porcentaje. */
export const monthlyRate = (annualPct) => (Number(annualPct) || 0) / 100 / 12;

/** Cuota fija de un crédito (sistema francés). */
export function pmt(principal, rate, nMonths) {
  if (nMonths <= 0) return principal;
  if (rate === 0) return principal / nMonths;
  return (principal * rate) / (1 - Math.pow(1 + rate, -nMonths));
}

/** Suma `n` meses a una fecha ISO (YYYY-MM-DD) cuidando fin de mes. */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return dt.toISOString().slice(0, 10);
}

/** Cuota base de un crédito: la configurada, o la calculada si es 0. */
export function basePayment(credit) {
  if (credit.payment > 0) return credit.payment;
  return pmt(credit.principal, monthlyRate(credit.rate), credit.term);
}

/**
 * Divide un monto según el % del usuario 1. Devuelve [parte1, parte2] y
 * garantiza que la suma sea exactamente el total (la diferencia de
 * redondeo se asigna al usuario 2).
 */
export function splitAmount(total, pct1 = 50) {
  const a = round2((total * pct1) / 100);
  return [a, round2(total - a)];
}

/**
 * Construye una tabla de amortización mensual.
 *
 * @param {object} p
 * @param {number} p.principal       Saldo de partida.
 * @param {number} p.annualRate      Tasa anual en %.
 * @param {number} p.termMonths      Plazo planeado en meses.
 * @param {number} [p.payment]       Cuota; si es 0/omitida se calcula con pmt().
 * @param {number} [p.extraMonthly]  Abono extraordinario mensual a capital.
 * @param {{month:number, amount:number}[]} [p.lumps] Abonos puntuales por mes.
 * @param {'reduceTerm'|'reduceInstallment'} [p.strategy]
 *        reduceTerm: mantiene cuota y acorta el plazo.
 *        reduceInstallment: mantiene el plazo y recalcula una cuota menor.
 * @param {string} [p.startDate]     Fecha de inicio para etiquetar filas.
 * @param {number} [p.maxMonths]     Tope de seguridad.
 */
export function buildSchedule({
  principal, annualRate, termMonths, payment = 0, extraMonthly = 0,
  lumps = [], strategy = 'reduceTerm', startDate = null, maxMonths = 1200,
}) {
  const r = monthlyRate(annualRate);
  let balance = Math.max(0, principal);
  let pay = payment > 0 ? payment : pmt(balance, r, termMonths);
  const initialPayment = pay;

  const lumpByMonth = {};
  for (const l of lumps) {
    if (l.month > 0 && l.amount > 0) lumpByMonth[l.month] = (lumpByMonth[l.month] || 0) + l.amount;
  }

  const rows = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let month = 0;

  while (balance > 0.005 && month < maxMonths) {
    month++;
    const interest = balance * r;
    const scheduled = Math.min(pay, balance + interest);
    const principalPaid = scheduled - interest;
    const wanted = extraMonthly + (lumpByMonth[month] || 0);
    const extra = Math.max(0, Math.min(wanted, balance - principalPaid));

    balance = Math.max(0, balance - principalPaid - extra);
    totalInterest += interest;
    totalPaid += scheduled + extra;

    rows.push({
      month,
      date: startDate ? addMonths(startDate, month) : null,
      payment: scheduled, interest, principal: principalPaid, extra, balance,
    });

    // Estrategia "reducir cuota": tras un abono se recalcula la cuota
    // sobre los meses que quedan del plazo planeado.
    if (strategy === 'reduceInstallment' && extra > 0 && balance > 0.005) {
      const remaining = termMonths - month;
      if (remaining > 0) pay = pmt(balance, r, remaining);
    }
  }

  const last = rows[rows.length - 1];
  return {
    rows,
    months: rows.length,
    totalInterest,
    totalPaid,
    initialPayment,
    finalPayment: last ? last.payment : 0,
    converged: balance <= 0.005,
    endDate: last ? last.date : null,
  };
}

/** Agrupa movimientos por groupId (un pago compartido = 2 registros). */
export function groupMovements(movements) {
  const map = new Map();
  for (const m of movements) {
    const key = m.groupId || m.id;
    const g = map.get(key);
    if (g) g.amount += m.amount;
    else map.set(key, { id: key, credit: m.credit, type: m.type, date: m.date, amount: m.amount });
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Estado actual de un crédito a partir de los pagos reales.
 * Cada cuota ordinaria paga primero el interés del mes y el resto va a
 * capital; los abonos extraordinarios van íntegros a capital.
 */
export function creditStatus(credit, movements) {
  const r = monthlyRate(credit.rate);
  const groups = groupMovements(movements.filter((m) => m.credit === credit.id));
  let balance = credit.principal;
  let interestPaid = 0;
  let extraPaid = 0;
  let totalPaid = 0;
  let ordinaryCount = 0;

  for (const g of groups) {
    totalPaid += g.amount;
    if (g.type === 'ordinary') {
      const interest = balance * r;
      const interestPart = Math.min(interest, g.amount);
      const principalPart = Math.max(0, Math.min(g.amount - interest, balance));
      interestPaid += interestPart;
      balance -= principalPart;
      ordinaryCount++;
    } else {
      const principalPart = Math.min(g.amount, balance);
      extraPaid += principalPart;
      balance -= principalPart;
    }
  }

  return {
    balance,
    interestPaid,
    extraPaid,
    totalPaid,
    ordinaryCount,
    remainingTerm: Math.max(0, credit.term - ordinaryCount),
    progress: credit.principal > 0 ? 1 - balance / credit.principal : 0,
  };
}

/**
 * Liquidación entre dos usuarios.
 * balance1 > 0  → el usuario 1 pagó de más (el usuario 2 le debe).
 * balance1 < 0  → el usuario 1 debe aportar al usuario 2.
 */
export function settlement(movements, pct1 = 50) {
  const paid1 = movements.filter((m) => m.payer === 'u1').reduce((s, m) => s + m.amount, 0);
  const paid2 = movements.filter((m) => m.payer === 'u2').reduce((s, m) => s + m.amount, 0);
  const total = paid1 + paid2;
  const expected1 = (total * pct1) / 100;
  const expected2 = total - expected1;
  const balance1 = paid1 - expected1;
  return { paid1, paid2, total, expected1, expected2, balance1, balance2: -balance1 };
}
