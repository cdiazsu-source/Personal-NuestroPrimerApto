/**
 * app.js — Punto de entrada: estado, eventos y orquestación.
 */
import * as S from './state.js';
import { splitAmount } from './finance.js';
import { runSimulation } from './simulator.js';
import * as UI from './ui.js';

const $ = (sel) => document.querySelector(sel);
let state = S.loadState();
const view = { tab: 'resumen', credit: 'all', user: 'all', docTag: 'all', editingId: null };
let lumps = [{ month: 12, amount: 5000000 }];

/* ---------- Render ---------- */
function persistAndRender() {
  S.saveState(state);
  render();
}

function render() {
  UI.refreshLabels(state);
  UI.renderResumen(state, view);
  UI.renderMovimientos(state, view);
  UI.renderDocs(state, view);
  renderSimulation();
}

function readSimParams() {
  const f = $('#sim-form').elements;
  const num = (name) => Number(f[name].value) || 0;
  return {
    creditId: f.credit.value, startFrom: f.startFrom.value, extraMonthly: num('extraMonthly'),
    strategy: f.strategy.value, newTerm: num('newTerm'), targetPayment: num('targetPayment'),
    newRate: f.newRate.value, lumps, pct1: state.split.u1,
  };
}

function renderSimulation() {
  const p = readSimParams();
  const res = runSimulation(state.credits[p.creditId], state.movements, p);
  UI.renderLumps(lumps);
  UI.renderSim(state, res);
}

function setTab(tab) {
  view.tab = tab;
  document.querySelectorAll('.tab').forEach((el) => { el.hidden = el.id !== `tab-${tab}`; });
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
}

/* ---------- Navegación y filtros ---------- */
$('#tabs').addEventListener('click', (e) => { if (e.target.dataset.tab) setTab(e.target.dataset.tab); });
$('#credit-filter').addEventListener('click', (e) => {
  if (!e.target.dataset.credit) return;
  view.credit = e.target.dataset.credit;
  document.querySelectorAll('#credit-filter button').forEach((b) => b.classList.toggle('active', b === e.target));
  render();
});
$('#mov-filter-user').addEventListener('change', (e) => { view.user = e.target.value; render(); });

/* ---------- Formulario de movimientos ---------- */
const movForm = $('#mov-form');

function resetMovForm() {
  movForm.reset();
  movForm.elements.id.value = '';
  movForm.elements.date.value = new Date().toISOString().slice(0, 10);
  view.editingId = null;
  $('#mov-form-title').textContent = 'Registrar pago o abono';
  $('#mov-submit').textContent = 'Guardar movimiento';
  $('#mov-cancel').hidden = true;
}

/** Elimina un movimiento; si es compartido, elimina ambas mitades. */
function removeMovement(id) {
  const m = state.movements.find((x) => x.id === id);
  if (!m) return;
  state.movements = state.movements.filter((x) => (m.shared ? x.groupId !== m.groupId : x.id !== id));
}

movForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = movForm.elements;
  const amount = Number(f.amount.value);
  if (!(amount > 0)) return UI.toast('Ingresa un monto válido.');

  const base = { credit: f.credit.value, type: f.type.value, date: f.date.value, note: f.note.value.trim() };
  const editing = view.editingId && state.movements.find((m) => m.id === view.editingId);

  if (editing && f.payer.value !== 'shared' && !editing.shared) {
    Object.assign(editing, base, { payer: f.payer.value, amount });   // edición en sitio
  } else {
    if (editing) removeMovement(editing.id);
    const groupId = S.uid();
    if (f.payer.value === 'shared') {
      const [a, b] = splitAmount(amount, state.split.u1);
      state.movements.push(
        { id: S.uid(), groupId, ...base, payer: 'u1', amount: a, shared: true },
        { id: S.uid(), groupId, ...base, payer: 'u2', amount: b, shared: true },
      );
    } else {
      state.movements.push({ id: S.uid(), groupId, ...base, payer: f.payer.value, amount, shared: false });
    }
  }
  resetMovForm();
  persistAndRender();
  UI.toast('Movimiento guardado.');
});

$('#mov-cancel').addEventListener('click', resetMovForm);

$('#mov-table').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const m = state.movements.find((x) => x.id === btn.dataset.id);
  if (!m) return;
  if (btn.dataset.act === 'del') {
    const msg = m.shared ? '¿Eliminar este pago compartido (ambas mitades)?' : '¿Eliminar este movimiento?';
    if (confirm(msg)) { removeMovement(m.id); persistAndRender(); }
    return;
  }
  const f = movForm.elements;
  view.editingId = m.id;
  f.credit.value = m.credit; f.type.value = m.type; f.payer.value = m.payer;
  f.amount.value = m.amount; f.date.value = m.date; f.note.value = m.note || '';
  $('#mov-form-title').textContent = 'Editar movimiento';
  $('#mov-submit').textContent = 'Actualizar';
  $('#mov-cancel').hidden = false;
  movForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

/* ---------- Simulador ---------- */
$('#sim-form').addEventListener('input', renderSimulation);
$('#sim-form').addEventListener('submit', (e) => e.preventDefault());
$('#lump-add').addEventListener('click', () => {
  const month = Number($('#lump-month').value);
  const amount = Number($('#lump-amount').value);
  if (!(month > 0 && amount > 0)) return UI.toast('Indica mes y monto válidos.');
  lumps.push({ month, amount });
  renderSimulation();
});
$('#lump-list').addEventListener('click', (e) => {
  if (e.target.dataset.lump === undefined) return;
  lumps.splice(Number(e.target.dataset.lump), 1);
  renderSimulation();
});

/* ---------- Configuración ---------- */
function onUsersChange() {
  state.users.u1 = $('#cfg-name1').value.trim() || 'Usuario 1';
  state.users.u2 = $('#cfg-name2').value.trim() || 'Usuario 2';
  const pct = Math.min(100, Math.max(0, Number($('#cfg-pct1').value) || 0));
  state.split.u1 = pct;
  $('#cfg-pct2').value = 100 - pct;
  persistAndRender();
}
['#cfg-name1', '#cfg-name2', '#cfg-pct1'].forEach((sel) => $(sel).addEventListener('input', onUsersChange));

$('#credit-config').addEventListener('input', (e) => {
  const field = e.target.dataset.f;
  const id = e.target.closest('[data-credit-cfg]')?.dataset.creditCfg;
  if (!field || !id) return;
  state.credits[id][field] = field === 'startDate' ? e.target.value : Number(e.target.value) || 0;
  persistAndRender();
});

/* ---------- Datos: exportar / importar / reset ---------- */
$('#btn-export').addEventListener('click', () => {
  const blob = new Blob([S.exportJSON(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `nuestro-primer-apto-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#file-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    state = S.importJSON(await file.text());
    UI.fillConfig(state);
    persistAndRender();
    UI.toast('Datos importados.');
  } catch (err) {
    UI.toast(`No se pudo importar: ${err.message}`);
  }
});

$('#btn-seed').addEventListener('click', () => {
  if (!confirm('Se reemplazarán todos los datos por los datos de ejemplo. ¿Continuar?')) return;
  state = S.seedState();
  UI.fillConfig(state);
  persistAndRender();
});

$('#btn-clear').addEventListener('click', () => {
  if (!confirm('Se borrarán todos los movimientos registrados. ¿Continuar?')) return;
  state.movements = [];
  persistAndRender();
});

/* ---------- Foto del apto ---------- */
/** Reduce la imagen a ≤1000px y la guarda como JPEG en base64 (cabe en localStorage). */
function loadPhoto(file) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, 1000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    state.photo = c.toDataURL('image/jpeg', 0.8);
    persistAndRender();
  };
  img.onerror = () => UI.toast('No se pudo leer la imagen.');
  img.src = url;
}
$('#hero').addEventListener('click', (e) => {
  const act = e.target.dataset.act;
  if (act === 'photo-add') $('#photo-input').click();
  if (act === 'photo-del') { state.photo = ''; persistAndRender(); }
});
$('#photo-input').addEventListener('change', (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) loadPhoto(f);
});

/* ---------- Documentos (enlaces de Drive) ---------- */
$('#doc-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.elements;
  let url;
  try { url = new URL(f.url.value.trim()); } catch { return UI.toast('Enlace inválido.'); }
  if (!['http:', 'https:'].includes(url.protocol)) return UI.toast('Solo se permiten enlaces http(s).');
  state.docs.unshift({ id: S.uid(), title: f.title.value.trim(), url: url.href, tag: f.tag.value, note: f.note.value.trim() });
  e.target.reset();
  persistAndRender();
  UI.toast('Enlace guardado.');
});
$('#add-tag').addEventListener('click', () => {
  const t = $('#new-tag').value.trim();
  if (!t) return;
  if (state.docTags.includes(t)) return UI.toast('Esa etiqueta ya existe.');
  state.docTags.push(t);
  $('#new-tag').value = '';
  persistAndRender();
});
$('#doc-tags').addEventListener('click', (e) => {
  const d = e.target.dataset;
  if (d.tag !== undefined) { view.docTag = d.tag; render(); }
  if (d.rename !== undefined) {
    const nt = (prompt('Nuevo nombre de la etiqueta:', d.rename) || '').trim();
    if (!nt || nt === d.rename || state.docTags.includes(nt)) return;
    state.docTags[state.docTags.indexOf(d.rename)] = nt;
    state.docs.forEach((x) => { if (x.tag === d.rename) x.tag = nt; });
    if (view.docTag === d.rename) view.docTag = nt;
    persistAndRender();
  }
  if (d.deltag !== undefined && confirm(`¿Eliminar la etiqueta "${d.deltag}"? Los enlaces quedarán "Sin etiqueta".`)) {
    state.docTags = state.docTags.filter((t) => t !== d.deltag);
    state.docs.forEach((x) => { if (x.tag === d.deltag) x.tag = 'Sin etiqueta'; });
    if (view.docTag === d.deltag) view.docTag = 'all';
    persistAndRender();
  }
});
$('#doc-list').addEventListener('click', (e) => {
  const id = e.target.dataset.deldoc;
  if (id && confirm('¿Eliminar este enlace?')) { state.docs = state.docs.filter((x) => x.id !== id); persistAndRender(); }
});

/* ---------- Arranque ---------- */
UI.fillConfig(state);
resetMovForm();
setTab('resumen');
render();
