/**
 * simulator.js — Lógica del simulador (puro, sin DOM).
 * Compara un escenario base (sin cambios) contra uno simulado.
 */
import { basePayment, buildSchedule, creditStatus, monthlyRate, pmt, splitAmount } from './finance.js';

const todayISO = () => new Date().toISOString().slice(0, 10);

/**
 * @param {object} credit     Crédito configurado.
 * @param {object[]} movements Movimientos reales.
 * @param {object} p          Parámetros del simulador:
 *   startFrom ('current'|'initial'), extraMonthly, lumps[], newTerm,
 *   targetPayment, newRate ('' = sin cambio), strategy, pct1.
 */
export function runSimulation(credit, movements, p) {
  let principal;
  let term;
  let startDate;
  if (p.startFrom === 'current') {
    const st = creditStatus(credit, movements);
    principal = st.balance;
    term = Math.max(1, st.remainingTerm);
    startDate = todayISO();
  } else {
    principal = credit.principal;
    term = credit.term;
    startDate = credit.startDate;
  }

  const basePay = basePayment(credit);
  const base = buildSchedule({
    principal, annualRate: credit.rate, termMonths: term, payment: basePay, startDate,
  });

  const hasRate = p.newRate !== '' && p.newRate != null && !Number.isNaN(Number(p.newRate));
  const simRate = hasRate ? Number(p.newRate) : credit.rate;
  const simTerm = p.newTerm > 0 ? p.newTerm : term;

  let simPay;
  if (p.targetPayment > 0) simPay = p.targetPayment;
  else if (p.newTerm > 0) simPay = pmt(principal, monthlyRate(simRate), simTerm);
  else simPay = basePay;

  const sim = buildSchedule({
    principal, annualRate: simRate, termMonths: simTerm, payment: simPay,
    extraMonthly: p.extraMonthly || 0, lumps: p.lumps || [],
    strategy: p.strategy, startDate,
  });

  const [u1Pay, u2Pay] = splitAmount(sim.initialPayment, p.pct1);
  return {
    principal, term, base, sim,
    monthsSaved: base.months - sim.months,
    interestSaved: base.totalInterest - sim.totalInterest,
    perUser: { u1: u1Pay, u2: u2Pay },
  };
}
