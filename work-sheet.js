// Scheda di un lavoro della Plancia: si apre cliccando una carta dei "Lavori".
// Mostra chi lo fa, a che punto è e cosa serve dal Boss, con le azioni giuste per ogni colonna:
//   Da fare      -> ✅ Autorizza e avvia (un tocco: a verbale e subito operativa) · 📝 Solo a verbale · 📣 Convoca
//   Da approvare -> ▶ Guarda il video della consegna
//   Fatti        -> 📄 Leggi · ▶ Rivedi il video
import { makePortraits } from './chibi-portraits.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PRIORITY = { critical: ['Critica', 'coral'], high: ['Alta', 'yellow'], normal: ['Normale', 'blue'], low: ['Bassa', 'mint'] };
const COLUMN = s => ['running', 'in_progress', 'executing_real', 'queued', 'revision_requested'].includes(s) ? ['In corso', 'blue']
  : ['review', 'awaiting_approval', 'delivered'].includes(s) ? ['Da approvare', 'coral'] : ['completed', 'approved'].includes(s) ? ['Fatto', 'mint'] : ['Da fare', 'yellow'];
const VSTATE = { 'a verbale': 'yellow', fatta: 'mint', avviata: 'blue', 'in coda': 'blue', 'correzioni richieste': 'coral', 'non eseguibile': 'coral', sostituita: 'violet', annullata: 'violet', scaduta: 'coral', operativa: 'mint', revocata: 'violet' };
const day = d => { const x = new Date(String(d).replace(' ', 'T') + (/[zZ]|\+/.test(d) ? '' : 'Z')); return isNaN(x) ? String(d ?? '') : x.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }); };
const face = code => { const src = code && makePortraits().get(code); return src ? `<img class="ws-face" src="${src}" alt="">` : '<span class="ws-face ws-face--empty"></span>'; };

async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? data.message ?? 'Operazione non riuscita');
  return data;
}

let root, panel, current = null;
function ensure() {
  if (root) return;
  root = document.createElement('div');
  root.className = 'ws'; root.hidden = true;
  root.innerHTML = '<div class="ws__panel" role="dialog" aria-modal="true" aria-label="Scheda del lavoro"></div>';
  document.body.append(root);
  panel = root.firstElementChild;
  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  window.addEventListener('keydown', e => { if (!root.hidden && e.key === 'Escape') close(); });
}

function sheetHtml(d) {
  const t = d.task, who = t.owner_name ?? 'Da assegnare', [colName, colTone] = COLUMN(t.status);
  const delivery = d.results.find(r => r.status === 'review');
  const recorded = d.verbale.find(e => e.status === 'a verbale');
  let what = '', acts = '';
  if (delivery) {
    what = `<b>${esc(who)}</b> ti ha consegnato "${esc(delivery.heading ?? t.title)}": guarda il video, poi approva o chiedi modifiche con un tocco.`;
    acts = `<button type="button" class="ws-btn ws-btn--ok" data-ws-approve="${esc(delivery.execution_id)}">✅ Approva</button>
      <button type="button" class="ws-btn ws-btn--coral" data-ws-video="${esc(delivery.execution_id)}">▶ Guarda il video</button>
      <a class="ws-btn" href="/document.html?execution=${encodeURIComponent(delivery.execution_id)}" target="_blank" rel="noopener">📄 Leggi</a>
      <form class="ws-form ws-form--changes" data-execution="${esc(delivery.execution_id)}"><label>Oppure scrivi le modifiche per ${esc(who)}<textarea name="note" rows="2" maxlength="1200" required placeholder="Es. accorcia la parte sui costi"></textarea></label>
        <button type="submit" class="ws-btn ws-btn--coral">✏️ Invia le modifiche</button></form>`;
  } else if ((t.status === 'blocked' || t.owner_status === 'error_blocked') && !d.running) {
    what = `Bloccato: ${esc(d.lastRun?.error ?? 'l\'ultimo lavoro si è interrotto')}. Puoi sbloccare <b>${esc(who)}</b> e farlo ripartire con un tocco.`;
    acts = `<button type="button" class="ws-btn ws-btn--ok" data-ws-unblock="retry">🔧 Sblocca e riprova</button><button type="button" class="ws-btn" data-ws-unblock="only">Solo sblocca</button>`;
  } else if (d.running) what = `<b>${esc(who)}</b> ci sta lavorando adesso.`;
  else if (d.queued) {
    const waiting = d.verbale.find(e => e.status === 'in coda' && e.reason);
    what = waiting ? `Autorizzato. ${esc(waiting.reason)}` : `Autorizzato: <b>${esc(who)}</b> parte ${d.realExecution ? 'appena c\'è un posto libero' : 'quando l\'esecuzione reale è attiva'}.`;
  }
  else if (recorded) {
    what = `A verbale: "${esc(recorded.text)}". Diventa operativa quando la selezioni.`;
    acts = `<button type="button" class="ws-btn ws-btn--ok" data-ws-enact="${esc(recorded.id)}">⚡ Rendi operativa ora</button>
      <button type="button" class="ws-btn" data-ws-unrecord="${esc(recorded.id)}">Togli dal verbale</button>`;
  } else if (colName === 'Da fare') {
    if (d.executable) {
      what = `Da fare. <b>${esc(who)}</b> parte con il tuo ok: un tocco e l'incarico va a verbale e parte.`;
      acts = `<form class="ws-form"><label>Indicazioni per ${esc(who)} <small>(facoltative)</small><textarea name="note" rows="2" maxlength="1200" placeholder="Es. dai priorità alla versione per smartphone"></textarea></label>
        <button type="submit" class="ws-btn ws-btn--ok">✅ Autorizza e avvia</button><button type="submit" class="ws-btn" data-later="1">📝 Solo a verbale (decido dopo)</button></form>`;
    } else what = `Da fare, ma questo incarico non ha ancora un profilo di lavoro: da qui non può partire. Parlane con <b>${esc(who)}</b> o in riunione.`;
  } else if (colName === 'Fatto') what = 'Fatto. Qui sotto trovi le consegne.';
  else if (colName === 'In corso') what = `<b>${esc(who)}</b> ci sta lavorando.`;
  if (t.owner_code && colName !== 'Fatto') acts += `<button type="button" class="ws-btn" data-ws-summon="${esc(t.owner_code)}">📣 Convoca ${esc(who)}</button>`;
  // autorizzazione dell'intero progetto: un tocco, revocabile
  const project = esc(t.project_name ?? t.project_code);
  const projectLine = d.projectAuthorized
    ? `<p class="ws-project"><span class="ws-chip ws-chip--mint">🔓 Progetto autorizzato</span> Gli incarichi di ${project} partono senza chiederti ogni volta. <button type="button" class="ws-link" data-ws-project="revoke">Revoca</button></p>`
    : d.projectTasksToStart ? `<p class="ws-project"><button type="button" class="ws-btn ws-btn--violet" data-ws-project="authorize" data-count="${d.projectTasksToStart}">🔓 Autorizza tutto il progetto</button>
      <small>${d.projectTasksToStart === 1 ? 'parte 1 incarico' : `partono ${d.projectTasksToStart} incarichi`} di ${project}, e da qui in poi anche i nuovi</small></p>` : '';

  const results = d.results.length ? `<h3>Consegne</h3><ul class="ws-list">${d.results.map(r => `<li><span><b>${esc(r.heading ?? t.title)}</b>
      <small>${r.version ? `versione ${esc(r.version)} · ` : ''}${esc(r.statusLabel)} · ${esc(day(r.created_at))}</small></span>
      <button type="button" data-ws-video="${esc(r.execution_id)}">▶ Video</button><a href="/document.html?execution=${encodeURIComponent(r.execution_id)}" target="_blank" rel="noopener">Leggi</a><a href="/api/results/${encodeURIComponent(r.execution_id)}/pdf?download=1" title="PDF per il cliente: gli spazi da compilare restano vuoti">PDF</a></li>`).join('')}</ul>` : '';
  const verbale = d.verbale.length ? `<h3>Verbale</h3><ul class="ws-list ws-list--verbale">${d.verbale.map(e => `<li><span class="ws-chip ws-chip--${VSTATE[e.status] ?? 'violet'}">${esc(e.status)}</span>
      <span>${esc(e.text)}${e.reason ? `<small>${esc(e.reason)}</small>` : ''}</span></li>`).join('')}</ul>` : '';
  return `<header class="ws-head">${face(t.owner_code)}<div><small>${esc(t.project_code)}${t.project_name ? ' · ' + esc(t.project_name) : ''} · ${esc(t.code)}</small>
      <h2>${esc(t.title)}</h2><p>${esc(who)}${t.owner_role ? ' · ' + esc(t.owner_role) : ''}</p></div><button type="button" class="ws-close" data-ws="close" aria-label="Chiudi">✕</button></header>
    <div class="ws-chips"><span class="ws-chip ws-chip--${colTone}">${colName}</span><span class="ws-chip ws-chip--${PRIORITY[t.priority]?.[1] ?? 'blue'}">${PRIORITY[t.priority]?.[0] ?? esc(t.priority)}</span>${t.due_date ? `<span class="ws-chip ws-chip--violet">entro il ${esc(day(t.due_date))}</span>` : ''}</div>
    <p class="ws-what">${what}</p>${acts ? `<div class="ws-acts">${acts}</div>` : ''}${projectLine}<p class="ws-error" hidden></p>
    ${t.description ? `<h3>Di cosa si tratta</h3><p class="ws-desc">${esc(t.description)}</p>` : ''}${results}${verbale}`;
}

async function load(code) {
  panel.innerHTML = '<p class="ws-loading">Apro la scheda…</p>';
  try { current = await api(`/api/work/${encodeURIComponent(code)}`); panel.innerHTML = sheetHtml(current); }
  catch (error) { panel.innerHTML = `<header class="ws-head"><div><h2>Scheda non disponibile</h2><p>${esc(error.message)}</p></div><button type="button" class="ws-close" data-ws="close">✕</button></header>`; }
}
const changed = detail => window.dispatchEvent(new CustomEvent('facility-verbale-changed', { detail }));
function showError(error) { const p = panel.querySelector('.ws-error'); if (p) { p.textContent = error.message; p.hidden = false; } panel.querySelectorAll('button').forEach(b => { b.disabled = false; }); }

async function onClick(e) {
  if (e.target === root) return close();
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ws === 'close') return close();
  if (b.dataset.wsVideo) { close(); window.facilityVideo?.open(b.dataset.wsVideo); return; }
  if (b.dataset.wsSummon) { close(); window.facilityTeamTalk?.summon(b.dataset.wsSummon); return; }
  if (b.dataset.wsApprove) {   // un tocco: a verbale e subito operativa
    b.disabled = true;
    try { const r = await api('/api/verbale', { executionId: b.dataset.wsApprove, kind: 'approvazione', enact: true }); changed(r); await load(current.task.code); }
    catch (error) { showError(error); }
    return;
  }
  if (b.dataset.wsUnblock) {
    b.disabled = true;
    try { const r = await api(`/api/tasks/${encodeURIComponent(current.task.code)}/unblock`, { retry: b.dataset.wsUnblock === 'retry' }); changed(r); await load(current.task.code); }
    catch (error) { showError(error); }
    return;
  }
  if (b.dataset.wsProject) {
    const t = current.task, name = t.project_name ?? t.project_code;
    const ok = b.dataset.wsProject === 'revoke' ? confirm(`Revochi l'autorizzazione di «${name}»? I lavori già partiti finiscono, i nuovi aspettano il tuo ok.`)
      : confirm(`Autorizzi tutto il progetto «${name}»? Partono subito ${b.dataset.count} incarichi da fare, e in futuro anche quelli nuovi. Le consegne arrivano comunque a te da approvare.`);
    if (!ok) return;
    b.disabled = true;
    try { const r = await api(`/api/projects/${encodeURIComponent(t.project_code)}/${b.dataset.wsProject}`, {}); changed(r); await load(t.code); }
    catch (error) { showError(error); }
    return;
  }
  if (b.dataset.wsEnact || b.dataset.wsUnrecord) {
    b.disabled = true;
    try {
      const r = b.dataset.wsEnact ? await api('/api/verbale/enact', { ids: [b.dataset.wsEnact] }) : await api(`/api/verbale/${encodeURIComponent(b.dataset.wsUnrecord)}/remove`, {});
      changed(r); await load(current.task.code);
    } catch (error) { showError(error); }
  }
}
async function onSubmit(e) {
  if (!e.target.matches('.ws-form')) return;
  e.preventDefault();
  const later = e.submitter?.dataset.later === '1', text = e.target.note.value.trim();
  e.target.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try {
    const body = e.target.dataset.execution ? { executionId: e.target.dataset.execution, kind: 'modifiche', text, enact: true }
      : { taskCode: current.task.code, kind: 'incarico', text, enact: !later };
    const r = await api('/api/verbale', body); changed(r); await load(current.task.code);
  } catch (error) { showError(error); }
}

export function openWorkSheet(code) { ensure(); root.hidden = false; load(code); }
export function close() { if (root) root.hidden = true; current = null; }
window.facilityWorkSheet = { open: openWorkSheet, close };
