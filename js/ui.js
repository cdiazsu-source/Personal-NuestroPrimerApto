/**
 * ui.js — Renderizado del DOM, tablas y gráficos SVG. No contiene lógica financiera.
 */
import { basePayment, creditStatus, settlement, splitAmount } from './finance.js';

const $ = (sel) => document.querySelector(sel);
const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const fmtMoney = (n) => money.format(Math.round(n || 0));
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtCompact(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(Math.round(n));
}

export function fmtMonths(m) {
  const y = Math.floor(m / 12);
  const r = m % 12;
  const parts = [];
  if (y) parts.push(`${y} ${y === 1 ? 'año' : 'años'}`);
  if (r || !y) parts.push(`${r} ${r === 1 ? 'mes' : 'meses'}`);
  return `${m} meses (${parts.join(' y ')})`;
}

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

/** Movimientos visibles según el filtro global de crédito. */
export const visibleMovements = (state, creditFilter) => (
  creditFilter === 'all' ? state.movements : state.movements.filter((m) => m.credit === creditFilter));

/* ---------- Etiquetas y selects dependientes de los nombres ---------- */
export function refreshLabels(state) {
  const { u1, u2 } = state.users;
  const fill = (sel, html) => {
    const el = $(sel);
    const prev = el.value;
    el.innerHTML = html;
    if ([...el.options].some((o) => o.value === prev)) el.value = prev;
  };
  fill('#mov-payer', `<option value="u1">${esc(u1)}</option><option value="u2">${esc(u2)}</option>`
    + `<option value="shared">Compartido ${state.split.u1}/${100 - state.split.u1}</option>`);
  fill('#mov-filter-user', `<option value="all">Todos</option><option value="u1">${esc(u1)}</option>`
    + `<option value="u2">${esc(u2)}</option>`);
}

export function fillConfig(state) {
  $('#cfg-name1').value = state.users.u1;
  $('#cfg-name2').value = state.users.u2;
  $('#cfg-pct1').value = state.split.u1;
  $('#cfg-pct2').value = 100 - state.split.u1;
  $('#credit-config').innerHTML = Object.values(state.credits).map((c) => `
    <div class="card" data-credit-cfg="${c.id}">
      <h2>${esc(c.name)}</h2>
      <div class="form-grid">
        <label>Monto inicial (COP)<input type="number" data-f="principal" min="0" step="1" value="${c.principal}"></label>
        <label>Tasa anual (%)<input type="number" data-f="rate" min="0" step="0.01" value="${c.rate}"></label>
        <label>Plazo (meses)<input type="number" data-f="term" min="1" step="1" value="${c.term}"></label>
        <label>Cuota base (COP)<input type="number" data-f="payment" min="0" step="1" value="${c.payment}"></label>
        <label>Fecha de inicio<input type="date" data-f="startDate" value="${c.startDate}"></label>
      </div>
    </div>`).join('');
}

/* ---------- Resumen ---------- */
export function renderResumen(state, view) {
  const { u1, u2 } = state.users;
  const movs = visibleMovements(state, view.credit);
  const s = settlement(movs, state.split.u1);
  const p2 = 100 - state.split.u1;

  // Apartado principal: foto del apto + resumen de pagos
  const ids0 = view.credit === 'all' ? Object.keys(state.credits) : [view.credit];
  const sts = ids0.map((id) => creditStatus(state.credits[id], state.movements));
  const owed = sts.reduce((a, x) => a + x.balance, 0);
  const initial = ids0.reduce((a, id) => a + state.credits[id].principal, 0);
  const interest = sts.reduce((a, x) => a + x.interestPaid, 0);
  const progress = initial > 0 ? (1 - owed / initial) * 100 : 0;
  const photoHtml = state.photo
    ? `<img src="${esc(state.photo)}" alt="Foto del apartamento">` : '<div class="placeholder">🏠<br>Agrega una foto del apto</div>';
  $('#hero').innerHTML = `
    <div class="photo">${photoHtml}
      <div class="photo-actions">
        <button class="btn small" data-act="photo-add">${state.photo ? 'Cambiar foto' : 'Subir foto'}</button>
        ${state.photo ? '<button class="btn small danger" data-act="photo-del">Quitar</button>' : ''}
      </div></div>
    <div class="summary">
      <h2>Resumen de pagos · ${view.credit === 'all' ? 'Consolidado' : esc(state.credits[view.credit].name)}</h2>
      <div class="stats">
        <div class="stat"><div class="label">Total pagado</div><div class="value">${fmtMoney(s.total)}</div></div>
        <div class="stat"><div class="label">Saldo pendiente</div><div class="value">${fmtMoney(owed)}</div></div>
        <div class="stat"><div class="label">Intereses pagados</div><div class="value">${fmtMoney(interest)}</div></div>
        <div class="stat"><div class="label">${esc(u1)}</div><div class="value">${fmtMoney(s.paid1)}</div></div>
        <div class="stat"><div class="label">${esc(u2)}</div><div class="value">${fmtMoney(s.paid2)}</div></div>
        <div class="stat"><div class="label">Avance</div><div class="value">${progress.toFixed(1)}%</div></div>
      </div>
      <div class="progress"><i style="width:${progress.toFixed(1)}%"></i></div>
    </div>`;

  // Balance de liquidación
  let text;
  let cls = 'even';
  if (s.total === 0) text = 'Aún no hay pagos registrados.';
  else if (Math.abs(s.balance1) < 1) text = '¡Están a mano! Ambos han aportado lo que les corresponde.';
  else {
    cls = 'owe';
    const debtor = s.balance1 > 0 ? u2 : u1;
    const creditor = s.balance1 > 0 ? u1 : u2;
    text = `<span class="big">${esc(debtor)} debe aportar ${fmtMoney(Math.abs(s.balance1))}</span><br>`
      + `para igualar el ${state.split.u1}/${p2} con ${esc(creditor)}.`;
  }
  $('#settlement').innerHTML = `<div class="banner ${cls}"><strong>Balance de liquidación</strong><br>${text}</div>`;

  const kpi = (name, cssClass, paid, expected, diff) => `
    <div class="card kpi">
      <div class="label"><span class="dot ${cssClass}"></span>${esc(name)}</div>
      <div class="value">${fmtMoney(paid)}</div>
      <dl>
        <dt>Aporte esperado</dt><dd>${fmtMoney(expected)}</dd>
        <dt>Diferencia</dt><dd class="${diff >= 0 ? 'pos' : 'neg'}">${diff >= 0 ? '+' : ''}${fmtMoney(diff)}</dd>
      </dl>
    </div>`;
  $('#kpis').innerHTML = kpi(u1, 'u1', s.paid1, s.expected1, s.balance1)
    + kpi(u2, 'u2', s.paid2, s.expected2, s.balance2);

  // Tarjetas por crédito
  const ids = view.credit === 'all' ? Object.keys(state.credits) : [view.credit];
  const cards = ids.map((id) => {
    const c = state.credits[id];
    const st = creditStatus(c, state.movements);
    const [a, b] = splitAmount(basePayment(c), state.split.u1);
    return `
      <div class="card kpi">
        <div class="label">${esc(c.name)} · ${c.rate}% anual · ${c.term} meses</div>
        <div class="value">${fmtMoney(st.balance)}</div>
        <div class="muted">saldo pendiente de ${fmtMoney(c.principal)}</div>
        <div class="progress" title="${(st.progress * 100).toFixed(1)}% pagado"><i style="width:${(st.progress * 100).toFixed(1)}%"></i></div>
        <dl>
          <dt>Cuotas pagadas</dt><dd>${st.ordinaryCount} de ${c.term}</dd>
          <dt>Intereses pagados</dt><dd>${fmtMoney(st.interestPaid)}</dd>
          <dt>Abonos extra a capital</dt><dd>${fmtMoney(st.extraPaid)}</dd>
          <dt>Cuota base</dt><dd>${fmtMoney(basePayment(c))}</dd>
          <dt>Cuota ${esc(u1)}</dt><dd>${fmtMoney(a)}</dd>
          <dt>Cuota ${esc(u2)}</dt><dd>${fmtMoney(b)}</dd>
        </dl>
      </div>`;
  });
  $('#credit-cards').innerHTML = cards.join('');
}

/* ---------- Movimientos ---------- */
export function renderMovimientos(state, view) {
  const { u1, u2 } = state.users;
  let list = visibleMovements(state, view.credit);
  if (view.user !== 'all') list = list.filter((m) => m.payer === view.user);
  list = [...list].sort((a, b) => b.date.localeCompare(a.date));

  const rows = list.map((m) => `
    <tr>
      <td>${esc(m.date)}</td>
      <td>${esc(state.credits[m.credit]?.name)}</td>
      <td>${m.type === 'ordinary' ? 'Cuota' : 'Abono a capital'}</td>
      <td><span class="dot ${m.payer}"></span>${esc(m.payer === 'u1' ? u1 : u2)}${m.shared ? ' <span class="tag">50/50</span>' : ''}</td>
      <td class="num">${fmtMoney(m.amount)}</td>
      <td>${esc(m.note)}</td>
      <td>
        <button class="btn small" data-act="edit" data-id="${m.id}">Editar</button>
        <button class="btn small danger" data-act="del" data-id="${m.id}">Eliminar</button>
      </td>
    </tr>`).join('');

  $('#mov-table').innerHTML = `
    <thead><tr><th>Fecha</th><th>Crédito</th><th>Tipo</th><th>Pagó</th><th class="num">Monto</th><th>Nota</th><th></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="muted">Sin movimientos.</td></tr>'}</tbody>`;
}

/* ---------- Simulador ---------- */
export function renderLumps(lumps) {
  $('#lump-list').innerHTML = lumps.map((l, i) => `
    <li>Mes ${l.month}: ${fmtMoney(l.amount)}<button type="button" data-lump="${i}" aria-label="Quitar">×</button></li>`).join('');
}

export function renderSim(state, res) {
  const { u1, u2 } = state.users;
  const { base, sim } = res;
  const warn = !sim.converged
    ? '<p class="neg">⚠ Con estos parámetros el crédito no se termina de pagar (la cuota no cubre los intereses).</p>' : '';
  const card = (label, value, sub = '') => `
    <div class="card kpi"><div class="label">${label}</div><div class="value">${value}</div><div class="muted">${sub}</div></div>`;

  $('#sim-results').innerHTML = `
    ${warn}
    <div class="grid" style="margin-top:1rem">
      ${card('Nuevo tiempo de pago', fmtMonths(sim.months), `Base: ${fmtMonths(base.months)}`)}
      ${card('Meses ahorrados', `${res.monthsSaved} meses`, sim.endDate ? `Termina ≈ ${sim.endDate}` : '')}
      ${card('Intereses totales', fmtMoney(sim.totalInterest), `Base: ${fmtMoney(base.totalInterest)}`)}
      ${card('Intereses ahorrados', `<span class="${res.interestSaved >= 0 ? 'pos' : 'neg'}">${fmtMoney(res.interestSaved)}</span>`)}
      ${card('Cuota mensual', fmtMoney(sim.initialPayment),
        sim.finalPayment !== sim.initialPayment ? `Última cuota: ${fmtMoney(sim.finalPayment)}` : 'Cuota constante')}
      ${card('Cuota por usuario', `${fmtMoney(res.perUser.u1)}`,
        `${esc(u1)} · ${esc(u2)}: ${fmtMoney(res.perUser.u2)} (${state.split.u1}/${100 - state.split.u1})`)}
    </div>
    <div class="card chart">
      <h2>Saldo restante</h2>
      <div class="legend"><span><i class="base"></i>Sin cambios</span><span><i></i>Simulación</span></div>
      ${balanceChart(base.rows, sim.rows, res.principal)}
    </div>
    <div class="card">
      <details>
        <summary>Tabla de amortización simulada (${sim.months} meses)</summary>
        <div class="table-wrap scroll-y"><table>
          <thead><tr><th>Mes</th><th>Fecha</th><th class="num">Cuota</th><th class="num">Interés</th>
            <th class="num">Capital</th><th class="num">Abono extra</th><th class="num">Saldo</th></tr></thead>
          <tbody>${sim.rows.map((r) => `<tr><td>${r.month}</td><td>${r.date || ''}</td>
            <td class="num">${fmtMoney(r.payment)}</td><td class="num">${fmtMoney(r.interest)}</td>
            <td class="num">${fmtMoney(r.principal)}</td><td class="num">${r.extra ? fmtMoney(r.extra) : '—'}</td>
            <td class="num">${fmtMoney(r.balance)}</td></tr>`).join('')}</tbody>
        </table></div>
      </details>
    </div>`;
}

/** Gráfico SVG vainilla: saldo mensual del escenario base vs simulado. */
export function balanceChart(baseRows, simRows, principal) {
  const W = 700; const H = 280;
  const m = { l: 52, r: 12, t: 12, b: 28 };
  const maxX = Math.max(baseRows.length, simRows.length, 1);
  const maxY = Math.max(principal, 1);
  const x = (v) => m.l + (v / maxX) * (W - m.l - m.r);
  const y = (v) => H - m.b - (v / maxY) * (H - m.t - m.b);
  const path = (rows) => `M${x(0)},${y(principal)} ` + rows.map((r) => `L${x(r.month).toFixed(1)},${y(r.balance).toFixed(1)}`).join(' ');

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    grid += `<line class="grid-line" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`
      + `<text class="axis-text" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmtCompact(v)}</text>`;
  }
  const step = Math.max(12, Math.ceil(maxX / 6 / 12) * 12);
  for (let t = 0; t <= maxX; t += step) {
    grid += `<text class="axis-text" x="${x(t)}" y="${H - 8}" text-anchor="middle">${t}m</text>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Saldo restante por mes">
    ${grid}<path class="line-base" d="${path(baseRows)}"/><path class="line-sim" d="${path(simRows)}"/></svg>`;
}

/* ---------- Documentos ---------- */
const NO_TAG = 'Sin etiqueta';

export function renderDocs(state, view) {
  const sel = $('#doc-tag-select');
  const prev = sel.value;
  sel.innerHTML = state.docTags.map((t) => `<option>${esc(t)}</option>`).join('') + `<option>${NO_TAG}</option>`;
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;

  const chip = (label, key, removable) => `<li class="${view.docTag === key ? 'sel' : ''}">
    <span class="tag-name" data-tag="${esc(key)}">${esc(label)}</span>
    ${removable ? `<button type="button" data-rename="${esc(key)}" title="Renombrar">✎</button>
    <button type="button" data-deltag="${esc(key)}" title="Eliminar etiqueta">×</button>` : ''}</li>`;
  $('#doc-tags').innerHTML = chip('Todas', 'all', false) + state.docTags.map((t) => chip(t, t, true)).join('');

  const list = state.docs.filter((d) => view.docTag === 'all' || d.tag === view.docTag);
  $('#doc-list').innerHTML = list.length ? list.map((d) => `
    <div class="doc-item">
      <div><a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${esc(d.title)}</a>
        <span class="tag">${esc(d.tag)}</span><div class="muted">${esc(d.note)}</div></div>
      <button class="btn small danger" data-deldoc="${d.id}">Eliminar</button>
    </div>`).join('') : '<p class="muted">Aún no hay enlaces en esta etiqueta.</p>';
}
