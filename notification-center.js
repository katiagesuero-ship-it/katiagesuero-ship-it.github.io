// Campanella del Boss in stile cozy: «Da decidere» con anteprima e decisioni in un tocco,
// «Avvisi», «Aggiornamenti» e «Archivio». Senza accesso da Boss mostra solo l'elenco essenziale.
import { portrait } from './chibi-portraits.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (url, body) => {
  const res = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error ?? `Errore ${res.status}`); e.status = res.status; throw e; }
  return data;
};
const ago = iso => {
  const t = new Date(String(iso).replace(' ', 'T') + (/[zZ+]/.test(String(iso).slice(10)) ? '' : 'Z')).getTime();
  const m = Math.round((Date.now() - t) / 60000);
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'adesso'; if (m < 60) return `${m} min fa`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h fa`;
  const d = Math.round(h / 24); return d === 1 ? 'ieri' : `${d} giorni fa`;
};
const KIND_LABEL = { result_delivered: 'Nuova consegna', revision_delivered: 'Versione corretta', task_completed: 'Incarico completato', error_blocked: 'Problema da guardare',
  boss_message: 'Messaggio', new_document: 'Nuovo documento', approval_request: 'Richiesta ufficiale di approvazione' };
const DECISION_KIND = { incarico: '👤 Incarico', sviluppo: '🛠 Modifica all’app (la fa Claudia)', nota: '📝 Nota a verbale', approvazione: '✅ Approvazione', modifiche: '✏️ Modifiche a una consegna', superato: '🗂 Superato' };
const STATE_LABEL = { fatta: '✓ approvata', avviata: '▶ al lavoro', 'in coda': '⏳ in coda', 'correzioni richieste': '✏️ modifiche inviate', 'non eseguibile': '⚠ non eseguibile' };

let center, list, tab = 'decide', data = null, boss = true, editing = null, toast = '';
// scelte del Boss sulle richieste ufficiali: restano anche se la campanella si aggiorna
const picks = new Map(), owners = new Map();

function face(code, name) {
  const src = code ? portrait(code) : null;
  return src ? `<img class="nc-face" src="${src}" alt="">` : `<span class="nc-face nc-face--letter">${esc((name ?? 'F')[0])}</span>`;
}
function card(n, extra = '') {
  return `<article class="nc-card ${n.read ? 'is-read' : ''}" data-id="${n.id}">
    ${face(n.employeeCode, n.employeeName)}<div class="nc-body"><header><b>${esc(n.employeeName ?? 'FacilITy')}</b><small>${esc(KIND_LABEL[n.kind] ?? n.title)} · ${esc(ago(n.createdAt))}</small></header>${extra}</div></article>`;
}
function decideCard(n) {
  const p = n.preview ?? {};
  const body = `<h4>${esc(n.heading ?? n.taskTitle ?? n.title)}${n.version > 1 ? ` <span class="nc-tag">versione ${esc(n.version)}</span>` : ''}</h4>
    ${p.summary && p.summary !== (n.heading ?? n.taskTitle) ? `<p class="nc-summary">${esc(p.summary)}</p>` : ''}
    ${p.points?.length ? `<ul class="nc-points">${p.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${editing === n.executionId ? `<form class="nc-changes" data-execution="${esc(n.executionId)}"><textarea name="text" rows="3" maxlength="1200" required placeholder="Cosa vuoi cambiare? Scrivilo come lo diresti a ${esc(n.employeeName)}"></textarea>
      <div class="nc-row"><button type="submit" class="nc-btn nc-btn--coral">✏️ Invia le modifiche</button><button type="button" class="nc-btn nc-btn--ghost" data-nc="cancel">Annulla</button></div></form>`
    : `<div class="nc-row"><button type="button" class="nc-btn nc-btn--ok" data-nc="approve" data-execution="${esc(n.executionId)}">✅ Approva</button>
      <button type="button" class="nc-btn nc-btn--coral" data-nc="edit" data-execution="${esc(n.executionId)}">✏️ Modifica</button>
      <button type="button" class="nc-btn" data-nc="video" data-execution="${esc(n.executionId)}">▶ Video</button>
      <a class="nc-btn" href="/document.html?execution=${encodeURIComponent(n.executionId)}" target="_blank" rel="noopener">📄 Apri</a></div>`}`;
  return card(n, body);
}
// modifica all'app preparata da Claudia in una copia separata
function devCard(n) {
  const p = n.preview ?? {}, t = n.tests;
  const tests = t ? (t.ok ? `✓ test superati (${t.pass}/${t.tests})` : `⚠ test non superati: ${t.fail} su ${t.tests}`) : 'nessuna modifica ai file';
  const body = `<h4>🛠 ${esc(n.heading)}${n.rounds > 1 ? ` <span class="nc-tag">giro ${esc(n.rounds)}</span>` : ''}</h4>
    ${p.summary ? `<p class="nc-summary">${esc(p.summary)}</p>` : ''}
    ${p.points?.length ? `<ul class="nc-points">${p.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="nc-summary"><b>${esc(tests)}</b></p>
    ${t && !t.ok && t.failed?.length ? `<p class="nc-summary">Claudia ha già provato a correggerli da sola. Restano questi controlli non superati: chiedile una «Modifica» o scarta.</p><ul class="nc-points">${t.failed.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${editing === n.id ? `<form class="nc-changes" data-dev="${esc(n.devId)}"><textarea name="text" rows="3" maxlength="2000" required placeholder="Cosa vuoi che Claudia cambi?"></textarea>
      <div class="nc-row"><button type="submit" class="nc-btn nc-btn--coral">✏️ Invia</button><button type="button" class="nc-btn nc-btn--ghost" data-nc="cancel">Annulla</button></div></form>`
    : `<div class="nc-row">${p.points?.length && t?.ok !== false ? `<button type="button" class="nc-btn nc-btn--ok" data-nc="publish" data-dev="${esc(n.devId)}">✅ Pubblica</button>` : ''}
      <button type="button" class="nc-btn nc-btn--coral" data-nc="edit" data-execution="${esc(n.id)}">✏️ Modifica</button>
      <a class="nc-btn" href="/api/dev-jobs/${encodeURIComponent(n.devId)}/patch" target="_blank" rel="noopener">📄 Dettagli</a>
      <button type="button" class="nc-btn nc-btn--ghost" data-nc="discard" data-dev="${esc(n.devId)}">🗑 Scarta</button></div>`}`;
  return card(n, body);
}
// richiesta ufficiale di approvazione: le decisioni di una riunione o di un colloquio, annotate da Claudia
function requestCard(n) {
  const r = n.request, staff = window.facilityStaff ?? [];
  const checked = d => picks.has(d.id) ? picks.get(d.id) : !d.suggestUnchecked;
  const who = d => d.kind !== 'incarico' ? '' : staff.length
    ? ` · a <select data-owner="${esc(d.id)}" aria-label="A chi lo affidi">${staff.map(e => `<option value="${esc(e.code)}" ${e.code === (owners.get(d.id) ?? d.owner ?? 'PM-001') ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>`
    : ` · ${esc(d.ownerName ?? 'Victoria')}`;
  const on = r.decisions.filter(checked).length;
  return card(n, `<h4>📝 ${esc(r.title)}</h4>
    <p class="nc-summary">Le tue decisioni, annotate da Claudia. Quelle spuntate diventano operative: gli incarichi partono agli agenti, le modifiche all'app le fa Claudia una alla volta.</p>
    <ul class="nc-decisions">${r.decisions.map(d => `<li><label><input type="checkbox" data-decision="${esc(d.id)}" ${checked(d) ? 'checked' : ''}><span><b>${esc(DECISION_KIND[d.kind] ?? d.kind)}</b>${who(d)}<br>${esc(d.text)}${d.hint ? `<small>${esc(d.hint)}</small>` : ''}</span></label></li>`).join('')}</ul>
    <div class="nc-row"><button type="button" class="nc-btn nc-btn--ok" data-nc="approve-request" data-request="${esc(r.id)}" ${on ? '' : 'disabled'}>✅ Approva ${on === r.decisions.length ? 'tutto' : `${on} di ${r.decisions.length}`}</button>
      <button type="button" class="nc-btn nc-btn--ghost" data-nc="reject-request" data-request="${esc(r.id)}">Respingi tutto</button></div>`);
}
function alertCard(n) {
  return card(n, `<h4>${esc(n.title)}</h4><p class="nc-summary">${esc(n.message)}</p><div class="nc-row">
    ${n.executionId ? `<a class="nc-btn" href="/document.html?execution=${encodeURIComponent(n.executionId)}" target="_blank" rel="noopener">📄 Dettagli</a>` : ''}
    ${n.employeeCode ? `<button type="button" class="nc-btn" data-notification-locate="${esc(n.employeeCode)}">📍 Dov'è</button>` : ''}
    <button type="button" class="nc-btn nc-btn--ok" data-nc="resolve" data-id="${n.id}">✔ Risolto</button>
    <button type="button" class="nc-btn nc-btn--ghost" data-nc="archive" data-id="${n.id}" title="Archivia">🗂</button></div>`);
}
function updateCard(n) {
  const text = n.decided ? 'Già decisa: puoi archiviarla.' : n.message;
  return card(n, `<p class="nc-summary">${esc(n.kind === 'task_completed' ? `«${n.message}» è completato.` : text)}</p><div class="nc-row">
    ${n.executionId ? `<a class="nc-btn" href="/document.html?execution=${encodeURIComponent(n.executionId)}" target="_blank" rel="noopener">📄 Apri</a>` : ''}
    ${n.archived ? `<button type="button" class="nc-btn nc-btn--ghost" data-nc="restore" data-id="${n.id}">↩ Ripristina</button>`
      : `<button type="button" class="nc-btn nc-btn--ghost" data-nc="archive" data-id="${n.id}">🗂 Archivia</button>`}</div>`);
}

function render() {
  if (!center) return;
  if (!boss) {
    list.innerHTML = `<p class="nc-empty">🔒 Entra come Boss per vedere le anteprime e decidere da qui.</p>`;
    return;
  }
  const d = data ?? { decide: [], alerts: [], updates: [], counts: {} };
  const tabs = [['decide', 'Da decidere', d.decide.length], ['alerts', 'Avvisi', d.alerts.length], ['updates', 'Aggiornamenti', d.counts.updates ?? 0], ['archive', 'Archivio', null]];
  const items = tab === 'decide' ? [...(d.working ?? []).map(j => `<p class="nc-working">🛠 Claudia sta lavorando a «${esc(j.request.slice(0, 90))}» — ${esc(j.step)}</p>`), ...d.decide.map(n => n.kind === 'approval_request' ? requestCard(n) : n.dev ? devCard(n) : decideCard(n))] :tab === 'alerts' ? d.alerts.map(alertCard) : (tab === 'archive' ? (d.archived ?? []) : d.updates).map(updateCard);
  const empty = { decide: '🌿 Niente da decidere: tutto in ordine.', alerts: '☀️ Nessun problema aperto.', updates: '📭 Nessun aggiornamento.', archive: 'Archivio vuoto.' }[tab];
  list.innerHTML = `<nav class="nc-tabs">${tabs.map(([k, l, c]) => `<button type="button" class="${tab === k ? 'is-on' : ''}" data-nc-tab="${k}">${l}${c ? ` <i>${c}</i>` : ''}</button>`).join('')}</nav>
    ${toast ? `<p class="nc-toast">${toast}</p>` : ''}
    <div class="nc-list">${items.length ? items.join('') : `<p class="nc-empty">${empty}</p>`}</div>
    ${tab === 'updates' && d.updates.length ? `<button type="button" class="nc-btn nc-btn--wide" data-nc="settle">🗂 Archivia tutto ciò che è già deciso o letto</button>` : ''}`;
}

async function refresh() {
  try {
    data = await api('/api/notifications/inbox');
    boss = true;
    if (tab === 'archive') data.archived = (await api('/api/notifications/inbox?archived=1')).updates;
  } catch (error) {
    if (error.status === 401) { boss = false; data = null; } else { list && (list.innerHTML = `<p class="nc-empty">Notifiche non disponibili: ${esc(error.message)}</p>`); return 0; }
  }
  // il numero sulla campanella conta solo ciò che chiede qualcosa a te: consegne da decidere e problemi aperti
  const count = boss ? data.decide.length + data.alerts.length : 0;
  const badge = document.getElementById('notification-count');
  if (badge) { badge.textContent = count; badge.closest('button')?.classList.toggle('has-decide', boss && data.decide.length > 0); }
  render();
  return count;
}

async function act(fn, done) {
  try { const r = await fn(); toast = done(r); window.dispatchEvent(new CustomEvent('facility-verbale-changed', { detail: r })); }
  catch (error) { toast = `⚠ ${esc(error.message)}`; }
  editing = null; await refresh();
  setTimeout(() => { toast = ''; render(); }, toast.startsWith('⚠') || toast.startsWith('🔄') ? 20000 : 6000);
}
const approvedSummary = r => {
  const n = st => r.decisions.filter(d => d.status === st).length;
  return [[n('in coda'), 'incarichi in partenza'], [n('in sviluppo'), 'modifiche all’app a Claudia'], [n('a verbale'), 'note a verbale'], [n('fatta'), 'fatte'], [n('non eseguibile'), 'non eseguibili']]
    .filter(([k]) => k).map(([k, l]) => `${k} ${l}`).join(', ') || 'fatto';
};
const outcome = r => { const e = r.entry ?? {}; return `${STATE_LABEL[e.status] ?? esc(e.status ?? 'fatto')} · ${esc(e.title ?? '')}${e.reason ? ` — ${esc(e.reason)}` : ''}`; };

function onClick(e) {
  const t = e.target.closest('[data-nc-tab]');
  if (t) { tab = t.dataset.ncTab; editing = null; return tab === 'archive' ? refresh() : render(); }
  const b = e.target.closest('[data-nc]'); if (!b) return;
  const what = b.dataset.nc, id = b.dataset.id, ex = b.dataset.execution;
  if (what === 'edit') { editing = ex; render(); center.querySelector('.nc-changes textarea')?.focus(); return; }
  if (what === 'cancel') { editing = null; return render(); }
  if (what === 'video') { center.hidden = true; return window.facilityVideo?.open(ex, { onDecision: () => refresh() }); }
  b.disabled = true;
  if (what === 'approve-request') {
    const box = b.closest('.nc-card');
    const decisions = [...box.querySelectorAll('[data-decision]')].map(c => ({ id: c.dataset.decision, approved: c.checked, owner: box.querySelector(`[data-owner="${c.dataset.decision}"]`)?.value }));
    return act(() => api(`/api/requests/${b.dataset.request}/approve`, { decisions }), r => `✅ Approvata: ${approvedSummary(r)}`);
  }
  if (what === 'reject-request') {
    if (!confirm('Respingi tutte le decisioni di questa richiesta? Nessuna diventerà operativa.')) { b.disabled = false; return; }
    return act(() => api(`/api/requests/${b.dataset.request}/reject`, {}), r => `Respinte ${r.rejected} decisioni`);
  }
  if (what === 'approve') return act(() => api('/api/verbale', { executionId: ex, kind: 'approvazione', enact: true }), r => `✅ ${outcome(r)}`);
  if (what === 'archive') return act(() => api(`/api/notifications/${id}/archive`, {}), () => '🗂 Archiviata');
  if (what === 'restore') return act(() => api(`/api/notifications/${id}/restore`, {}), () => '↩ Ripristinata');
  if (what === 'resolve') return act(() => api(`/api/notifications/${id}/resolve`, { note: 'Risolta dal Boss' }), () => '✔ Segnata come risolta');
  if (what === 'settle') return act(() => api('/api/notifications/archive-settled', {}), r => `🗂 Archiviate ${r.archived}`);
  if (what === 'discard') { if (!confirm('Scarti questa modifica? La copia di lavoro viene cancellata.')) { b.disabled = false; return; } return act(() => api(`/api/dev-jobs/${b.dataset.dev}/discard`, {}), () => '🗑 Modifica scartata'); }
  if (what === 'publish') {
    if (!confirm('Pubblico la modifica? Applico i cambiamenti, rilancio tutti i test (qualche minuto) e, se passano, riavvio il server in sicurezza.')) { b.disabled = false; return; }
    toast = '⏳ Pubblico: rilancio tutti i test, ci vuole qualche minuto…'; render();
    return act(() => api(`/api/dev-jobs/${b.dataset.dev}/publish`, {}), r => r.realigning
      ? '🔄 Nel frattempo erano cambiati gli stessi file: Claudia riallinea la modifica alla versione attuale e te la ripropone qui appena è pronta (qualche minuto).'
      : '✅ Pubblicata: il server si riavvia appena nessun agente lavora. Ricarica la pagina tra un minuto.');
  }
}
function onSubmit(e) {
  if (!e.target.matches('.nc-changes')) return;
  e.preventDefault();
  const text = e.target.text.value.trim(); if (!text) return;
  e.target.querySelectorAll('button').forEach(b => { b.disabled = true; });
  if (e.target.dataset.dev) return act(() => api(`/api/dev-jobs/${e.target.dataset.dev}/revise`, { feedback: text }), () => '✏️ Claudia riprende la modifica con le tue osservazioni');
  act(() => api('/api/verbale', { executionId: e.target.dataset.execution, kind: 'modifiche', text, enact: true }), r => `✏️ ${outcome(r)}`);
}

export function initNotificationCenter() {
  center = document.getElementById('notification-center');
  if (!center || center.dataset.cozy) return refresh;
  center.dataset.cozy = '1';
  center.classList.add('nc');
  center.innerHTML = `<header class="nc-head"><span class="nc-bell">🔔</span><div><h2>Notifiche</h2><small>Decidi da qui con un tocco</small></div>
    <button type="button" class="nc-close" data-close-notifications aria-label="Chiudi">✕</button></header><div id="notification-list" class="nc-wrap"></div>`;
  list = center.querySelector('#notification-list');
  center.addEventListener('click', onClick);
  center.addEventListener('submit', onSubmit);
  center.addEventListener('change', e => {
    if (e.target.matches('[data-decision]')) { picks.set(e.target.dataset.decision, e.target.checked); render(); }
    if (e.target.matches('[data-owner]')) owners.set(e.target.dataset.owner, e.target.value);
  });
  window.addEventListener('facility-verbale-changed', () => { if (!center.hidden) refresh(); });
  window.facilityNotifications = { refresh, open: () => { center.hidden = false; return refresh(); } };
  return refresh;
}
