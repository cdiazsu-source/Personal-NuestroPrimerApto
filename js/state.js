/**
 * state.js — Estado de la aplicación, persistencia en localStorage y datos semilla.
 */
import { addMonths, basePayment, splitAmount } from './finance.js';

const STORAGE_KEY = 'nuestroPrimerApto.v1';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const DEFAULT_TAGS = ['Recibo', 'Escritura', 'Contrato', 'Crédito', 'Remodelación', 'Otro'];

/** Completa campos nuevos y migra nombres por defecto antiguos. */
function normalize(s) {
  s.photo = s.photo || '';
  s.docTags = Array.isArray(s.docTags) ? s.docTags : [...DEFAULT_TAGS];
  s.docs = Array.isArray(s.docs) ? s.docs : [];
  if (s.users.u1 === 'Usuario 1') s.users.u1 = 'Cesar Diaz';
  if (s.users.u2 === 'Usuario 2') s.users.u2 = 'Juan Peña';
  return s;
}

/** Datos de ejemplo para probar el 50/50 y el simulador de inmediato. */
export function seedState() {
  const credits = {
    apto: {
      id: 'apto', name: 'Apartamento', principal: 180000000, rate: 11, term: 180,
      payment: 0, startDate: '2025-06-01',
    },
    remo: {
      id: 'remo', name: 'Remodelación', principal: 35000000, rate: 15, term: 48,
      payment: 0, startDate: '2025-09-01',
    },
  };
  for (const c of Object.values(credits)) c.payment = Math.round(basePayment(c));

  const movements = [];
  const pct1 = 50;
  const add = (credit, type, payer, amount, date, note) => {
    const groupId = uid();
    if (payer === 'shared') {
      const [a, b] = splitAmount(amount, pct1);
      movements.push({ id: uid(), groupId, credit, type, payer: 'u1', amount: a, date, note, shared: true });
      movements.push({ id: uid(), groupId, credit, type, payer: 'u2', amount: b, date, note, shared: true });
    } else {
      movements.push({ id: uid(), groupId, credit, type, payer, amount, date, note, shared: false });
    }
  };

  // Cuotas del apartamento: mayormente compartidas, algunas pagadas por uno solo
  // para que la liquidación 50/50 muestre un saldo a favor/en contra.
  for (let i = 1; i <= 12; i++) {
    const payer = i % 4 === 0 ? 'u1' : i % 5 === 0 ? 'u2' : 'shared';
    add('apto', 'ordinary', payer, credits.apto.payment, addMonths(credits.apto.startDate, i), `Cuota ${i}`);
  }
  for (let i = 1; i <= 8; i++) {
    const payer = i % 3 === 0 ? 'u2' : 'shared';
    add('remo', 'ordinary', payer, credits.remo.payment, addMonths(credits.remo.startDate, i), `Cuota ${i}`);
  }
  add('apto', 'extra', 'u1', 8000000, '2026-03-15', 'Prima de servicios');
  add('remo', 'extra', 'u2', 3000000, '2026-04-20', 'Abono extra a capital');

  return {
    users: { u1: 'Cesar Diaz', u2: 'Juan Peña' },
    split: { u1: pct1 },
    credits,
    movements,
    photo: '',
    docTags: [...DEFAULT_TAGS],
    docs: [],
  };
}

/** Carga desde localStorage; si no hay datos válidos, usa la semilla. */
export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidState(parsed)) return normalize(parsed);
    }
  } catch { /* localStorage no disponible o JSON corrupto */ }
  return seedState();
}

export function saveState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignorar */ }
}

/** Valida la forma mínima del estado (usado también al importar JSON). */
export function isValidState(s) {
  return !!(s && s.users && s.split && s.credits && s.credits.apto && s.credits.remo
    && Array.isArray(s.movements));
}

export const exportJSON = (state) => JSON.stringify(state, null, 2);

export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!isValidState(parsed)) throw new Error('El archivo no tiene el formato esperado.');
  return normalize(parsed);
}
