// Plancia del Boss: la nuova Direzione. Stesso stile del Campus (caldo, morbido, chibi).
// Legge solo i dati già caricati dall'app (eventi facility-dashboard / facility-portfolio): non avvia nulla.
import { makePortraits } from './chibi-portraits.js';
import { openWorkSheet } from './work-sheet.js';
import { taskPhase } from './task-diary.js';

const host = document.getElementById('boss-dashboard');
const state = { dashboard: null, portfolio: null, project: 'ALL' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STATUS = {
  planned: 'Pianificato', assigned: 'Assegnato', pending: 'In attesa', queued: 'In coda', running: 'In corso', executing_real: 'Al lavoro',
  in_progress: 'In corso', review: 'Da rivedere', awaiting_approval: 'Da approvare', delivered: 'Consegnato', revision_requested: 'Correzioni richieste',
  completed: 'Completato', approved: 'Approvato', blocked: 'Bloccato', error_blocked: 'Bloccato', powered_off: 'Spento', available: 'Disponibile',
  awaiting_information: 'Aspetta info', awaiting_start: 'Pronto a partire', moving_to_workstation: 'Va alla postazione', meeting: 'In riunione',
  active: 'Attivo', suspended: 'Sospeso',
};
const label = s => STATUS[s] ?? String(s ?? '').replace(/_/g, ' ');
// stato di una persona (non di un incarico): «Completato» sotto un volto confondeva, vuol dire solo che è libera
const STAFF = { completed: 'Libero', available: 'Libero', review: 'Aspetta il tuo ok', awaiting_approval: 'Aspetta il tuo ok', assigned: 'Ha un incarico' };
const staffLabel = s => STAFF[s] ?? label(s);
// stessa regola del diario nel PC del Boss (task-diary.js): bacheca e diario non possono dire cose diverse
const COLUMNS = [
  { id: 'todo', title: 'Da fare', icon: '◌', hint: 'Partono solo col tuo ok: apri la scheda e premi «Autorizza e avvia».', match: s => taskPhase(s) === 'planned' },
  { id: 'doing', title: 'In corso', icon: '◐', hint: 'Gli agenti ci stanno lavorando: qui guardi soltanto.', match: s => taskPhase(s) === 'doing' },
  { id: 'review', title: 'Da approvare', icon: '◑', hint: 'Consegne pronte: apri, guarda il video, poi approva o chiedi modifiche.', match: s => taskPhase(s) === 'review' },
  { id: 'done', title: 'Fatti', icon: '●', hint: 'Approvati e archiviati: aprili per rileggerli.', match: s => taskPhase(s) === 'done' },
];
const PRIORITY = { critical: ['Critica', 'coral'], high: ['Alta', 'yellow'], normal: ['Normale', 'blue'], low: ['Bassa', 'mint'] };

// ---------- ritratti chibi (modulo condiviso) ----------
const portraits = makePortraits();
const face = (code, cls = '') => portraits.has(code) ? `<img class="bd-face ${cls}" src="${portraits.get(code)}" alt="">` : `<span class="bd-face bd-face--empty ${cls}"></span>`;

// ---------- calcoli ----------
const today = () => new Date();
function greeting() {
  const h = today().getHours();
  return h < 12 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera';
}
const cut = s => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > 80 ? `${t.slice(0, 79)}…` : t; };
function summary(d, p) {
  const tasks = d.tasks ?? [];
  const review = tasks.filter(t => COLUMNS[2].match(t.status)).length;
  const doing = tasks.filter(t => COLUMNS[1].match(t.status)).length;
  const critical = tasks.filter(t => t.priority === 'critical' && !COLUMNS[3].match(t.status));
  const lines = [];
  lines.push(review ? `<b>${review}</b> ${review === 1 ? 'consegna aspetta' : 'consegne aspettano'} il tuo ok.` : 'Nessuna consegna da approvare: sei in pari.');
  // il lavoro di Claudia sull'app conta: prima la Plancia diceva «nessuno lavora» mentre lei rifaceva una pagina
  const backlog = state.backlog ?? [], devNow = backlog.filter(b => b.status === 'in sviluppo'), devReady = backlog.filter(b => b.status === 'pronta'), devQueue = backlog.filter(b => b.status === 'approvata');
  if (devReady.length) lines.push(`<b>${devReady.length}</b> ${devReady.length === 1 ? 'modifica di Claudia è pronta' : 'modifiche di Claudia sono pronte'}: aprila dalla campanella e premi «Pubblica».`);
  if (devNow.length) lines.push(`Claudia sta lavorando a: <b>${esc(cut(devNow[0].text))}</b>.`);
  lines.push(doing ? `<b>${doing}</b> ${doing === 1 ? 'lavoro è' : 'lavori sono'} in corso adesso.` : devNow.length ? 'Gli agenti sono liberi: partono solo quando li autorizzi tu.' : 'In questo momento nessun agente sta lavorando: partono solo quando li autorizzi tu.');
  if (devQueue.length) lines.push(`<b>${devQueue.length}</b> ${devQueue.length === 1 ? 'modifica approvata è' : 'modifiche approvate sono'} in coda per Claudia.`);
  if (critical.length) lines.push(`Priorità critica: <b>${esc(critical[0].title)}</b>${critical.length > 1 ? ` e altri ${critical.length - 1}` : ''}.`);
  // (i messaggi del portfolio sono le TUE indicazioni agli agenti: non vanno presentati come «ti ha scritto»)
  const alerts = state.inbox?.alerts?.length ?? 0;
  if (alerts) lines.push(`<b>${alerts}</b> ${alerts === 1 ? 'lavoro è fermo' : 'lavori sono fermi'} per un errore: li trovi in «Ti aspettano».`);
  else if (d.counts?.blockedTasks) lines.push(`Attenzione: <b>${d.counts.blockedTasks}</b> ${d.counts.blockedTasks === 1 ? 'incarico è bloccato' : 'incarichi sono bloccati'}.`);
  if (!review && !doing && !devNow.length && !devReady.length) lines.push('Per far partire un lavoro: nella bacheca «Lavori» qui sotto apri una scheda «Da fare» e premi «Autorizza e avvia».');
  return lines;
}

// ---------- disegno ----------
function render() {
  const d = state.dashboard; if (!d || !host) return;
  const p = state.portfolio;
  const rank = { critical: 0, high: 1, normal: 2, low: 3 };
  const tasks = (d.tasks ?? []).filter(t => state.project === 'ALL' || t.project_code === state.project).sort((x, y) => (rank[x.priority] ?? 9) - (rank[y.priority] ?? 9));
  const all = d.tasks ?? [];
  const open = all.filter(t => !COLUMNS[3].match(t.status));
  const byPriority = ['critical', 'high', 'normal', 'low'].map(k => [k, open.filter(t => t.priority === k).length]);
  const budget = (d.budget ?? []).reduce((a, r) => ({ auth: a.auth + r.authorized_cents, used: a.used + r.consumed_cents }), { auth: 0, used: 0 });
  const staff = window.facilityStaff ?? d.employees ?? [];
  const decisions = [
    ...(state.deliveries ? state.deliveries.map(r => ({ kind: '🎬 Video di consegna', title: r.title, who: r.employee_name, code: r.employee_code, meta: r.summary, executionId: r.execution_id }))
      : all.filter(t => COLUMNS[2].match(t.status)).map(t => ({ kind: 'Consegna', title: t.title, who: t.owner, code: t.owner_code, meta: t.code }))),
    // solo ciò che chiede davvero una tua mossa: le stesse cose della campanella («Da decidere» e «Avvisi»)
    ...(state.inbox?.decide ?? []).filter(x => x.kind === 'approval_request').map(x => ({ kind: '📝 Da approvare', title: x.request.title, who: 'Claudia', code: 'SECRETARY', meta: `${x.request.decisions.length} ${x.request.decisions.length === 1 ? 'decisione annotata' : 'decisioni annotate'} da Claudia`, bell: true, bellLabel: '✅ Rivedi e approva' })),
    ...(state.inbox?.decide ?? []).filter(x => x.dev).map(x => ({ kind: '🛠 Modifica all\'app', title: x.heading ?? x.title, who: 'Claudia', code: 'SECRETARY', meta: x.preview?.summary, bell: true })),
    ...(state.inbox?.alerts ?? []).map(x => ({ kind: '⚠️ Fermo per un errore', title: x.taskTitle ?? x.title, who: x.employeeName, code: x.employeeCode, meta: x.message, taskCode: x.taskCode })),
  ];
  const now = today();

  host.innerHTML = `
  <section class="bd-hero">
    <div class="bd-hero__claudia">${face('SECRETARY', 'bd-face--xl')}<span class="bd-hero__badge">Claudia · segretaria</span></div>
    <div class="bd-hero__text">
      <p class="bd-eyebrow">${esc(now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
      <h1>${greeting()}, Boss.</h1>
      <div class="bd-bubble"><p class="bd-bubble__intro">Ecco com'è la situazione:</p><ul>${summary(d, p).map(l => `<li>${l}</li>`).join('')}</ul></div>
      <div class="bd-actions">
        <button type="button" class="bd-btn bd-btn--primary" data-bd="campus">Entra nel campus</button>
        <a class="bd-btn" href="/mobile.html">Direzione Rapida</a>
        <button type="button" class="bd-btn bd-btn--coral" data-bd="claudia">Parla con Claudia</button>
      </div>
    </div>
    <aside class="bd-inbox">
      <h2>Ti aspettano <span>${decisions.length}</span></h2>
      ${decisions.length ? decisions.slice(0, 5).map(x => `<article>${face(x.code, 'bd-face--sm')}<div><small>${esc(x.kind)} · ${esc(x.who ?? '')}</small><b>${esc(x.title)}</b><span>${esc(String(x.meta ?? '').slice(0, 90))}</span>${x.executionId ? `<div class="bd-inbox__acts"><button type="button" class="bd-inbox__video" data-video="${esc(x.executionId)}" title="Il video di presentazione, poi approvi o proponi modifiche">▶ Guarda il video</button><a href="/document.html?execution=${encodeURIComponent(x.executionId)}" target="_blank" rel="noopener">Leggi</a><button type="button" data-supersede="${esc(x.executionId)}" title="Non serve più: archivialo come superato">Superato</button></div>`
        : x.taskCode ? `<div class="bd-inbox__acts"><button type="button" class="bd-inbox__video" data-task="${esc(x.taskCode)}" title="Nella scheda trovi «Sblocca e riprova»">🔧 Apri la scheda</button></div>`
        : x.bell ? `<div class="bd-inbox__acts"><button type="button" class="bd-inbox__video" data-bd="bell" title="Apri nella campanella">${x.bellLabel ?? '🔔 Apri nella campanella'}</button></div>` : ''}</div></article>`).join('')
      : `<div class="bd-empty"><span>✓</span><b>Tutto in pari</b><p>Nessuna decisione in sospeso. Ti avviso io quando serve un tuo ok.</p></div>`}
    </aside>
  </section>

  <section class="bd-kpis">
    <article class="bd-kpi bd-kpi--blue">
      <div class="bd-ring" data-p="${all.length ? Math.round((all.length - open.length) / all.length * 100) : 0}"><b>${all.length - open.length}/${all.length}</b></div>
      <div><h3>Incarichi completati</h3><p>${open.length} aperti</p><div class="bd-prio">${byPriority.filter(([, n]) => n).map(([k, n]) => `<span class="bd-chip bd-chip--${PRIORITY[k][1]}">${PRIORITY[k][0]} ${n}</span>`).join('')}</div></div>
    </article>
    <article class="bd-kpi bd-kpi--violet">
      <div class="bd-big">${(d.projects ?? []).filter(x => x.status === 'active').length}<small>/${(d.projects ?? []).length}</small></div>
      <div><h3>Progetti attivi</h3><p>${(d.projects ?? []).map(x => `${esc(x.code)} ${label(x.status).toLowerCase()}`).join(' · ')}</p></div>
    </article>
    <article class="bd-kpi bd-kpi--yellow">
      <div class="bd-big">${staff.length}</div>
      <div><h3>Persone in squadra</h3><p>${(d.counts?.activeExecutions ?? 0) + ((state.backlog ?? []).some(b => b.status === 'in sviluppo') ? 1 : 0)} al lavoro ora · fino a ${p?.processConcurrency ?? 3} lavori AI insieme</p></div>
    </article>
    <article class="bd-kpi bd-kpi--coral">
      <div class="bd-ring bd-ring--coral" data-p="${budget.auth ? Math.round(budget.used / budget.auth * 100) : 0}"><b>€${(budget.used / 100).toFixed(0)}</b></div>
      <div><h3>Spese extra</h3><p>€${(budget.used / 100).toFixed(2)} su €${(budget.auth / 100).toFixed(2)} autorizzati</p><span class="bd-chip bd-chip--mint">${budget.used === 0 ? 'Budget 0 € rispettato' : 'Spesa registrata'}</span></div>
    </article>
  </section>

  <section class="bd-team">
    <header><h2>La squadra</h2><p class="bd-legend"><span><i class="bd-dot bd-dot--executing_real"></i>al lavoro</span><span><i class="bd-dot bd-dot--review"></i>aspetta il tuo ok</span><span><i class="bd-dot bd-dot--error_blocked"></i>fermo per un errore</span><span><i class="bd-dot"></i>libero</span><span><em></em>ha qualcosa da farti decidere</span></p><button type="button" class="bd-btn bd-btn--primary bd-btn--sm" data-bd="meeting">🗓 Nuova riunione</button></header>
    <div class="bd-team__list">
      ${staff.map(e => `<div class="bd-person"><button type="button" class="bd-person__open" data-employee-open="${esc(e.code)}" title="Apri la scheda di ${esc(e.name)}">
        <span class="bd-person__face">${face(e.code)}<i class="bd-dot bd-dot--${esc(e.status)}" title="${esc(staffLabel(e.status))}"></i>${Number(e.boss_attention) > 0 ? '<em title="Ha qualcosa da farti decidere"></em>' : ''}</span>
        <b>${esc(e.name)}</b><small>${esc(e.role)}</small><span class="bd-person__state">${esc(staffLabel(e.status))}</span></button>
        <button type="button" class="bd-summon" data-summon="${esc(e.code)}">Convoca</button></div>`).join('')}
    </div>
  </section>

  <section class="bd-board">
    <header><h2>Lavori</h2><p class="bd-board__how">Le schede non si trascinano: clicca una scheda per aprirla e decidere.</p>
      <nav class="bd-filter">${['ALL', ...(d.projects ?? []).map(x => x.code)].map(code => `<button type="button" data-bd-project="${esc(code)}" class="${state.project === code ? 'active' : ''}">${code === 'ALL' ? 'Tutti' : esc(code)}</button>`).join('')}</nav>
    </header>
    <div class="bd-columns">
      ${COLUMNS.map(col => { const list = tasks.filter(t => col.match(t.status)); return `<div class="bd-col bd-col--${col.id}">
        <h3><span>${col.icon}</span>${col.title}<em>${list.length}</em></h3><p class="bd-col__hint">${col.hint}</p>
        <div class="bd-col__cards">${list.slice(0, 40).map(t => `<article class="bd-card bd-card--${esc(PRIORITY[t.priority]?.[1] ?? 'blue')}" data-task="${esc(t.code)}" tabindex="0" role="button" title="Apri la scheda">
          <b>${esc(t.title)}</b>
          <div>${t.owner_code ? face(t.owner_code, 'bd-face--xs') : ''}<small>${esc(t.owner ?? 'Da assegnare')} · ${esc(t.code)}</small></div>
          <footer><span class="bd-chip bd-chip--${esc(PRIORITY[t.priority]?.[1] ?? 'blue')}">${esc(PRIORITY[t.priority]?.[0] ?? t.priority)}</span>${col.id === 'todo' && t.requires_boss_approval ? '<span class="bd-chip bd-chip--ink">parte col tuo ok</span>' : col.id === 'review' ? '<span class="bd-chip bd-chip--coral">tocca a te</span>' : ''}</footer>
        </article>`).join('') || '<p class="bd-col__empty">Niente qui</p>'}</div></div>`; }).join('')}
    </div>
  </section>

  ${renderVerbale()}
  ${renderMeetings()}
  ${p?.milestones?.length ? renderTimeline(p.milestones) : ''}`;
  // valori dinamici applicati via CSSOM (la CSP non consente attributi style in linea)
  host.querySelectorAll('[data-p]').forEach(el => el.style.setProperty('--p', el.dataset.p));
  host.querySelectorAll('[data-left]').forEach(el => { el.style.left = el.dataset.left + '%'; if (el.dataset.width) el.style.width = el.dataset.width + '%'; });
}

// il taccuino di Claudia: riunioni e colloqui a cui era presente, con ogni tua decisione e a che punto è
const DSTATE = { presa: 'da approvare' };
function renderMeetings() {
  const list = state.requests?.register ?? (state.meetings ?? []).map(m => ({ ...m, kind: 'riunione', title: m.topic }));
  if (!list.length) return renderBacklog();
  const tag = m => m.kind === 'colloquio' ? (m.status === 'open' ? 'colloquio di oggi' : 'colloquio') : m.kind === 'riepilogo' ? 'riepilogo di Claudia' : m.status === 'open' ? 'in corso' : 'conclusa';
  return `<section class="bd-meetings"><header><h2>Riunioni e colloqui</h2><p>Il taccuino di Claudia: era presente e ha preso nota di ogni tua richiesta</p></header><div class="bd-meetings__list">
    ${list.slice(0, 8).map(m => `<button type="button" class="bd-meeting" ${m.kind === 'colloquio' ? `data-talk="${esc(m.participants?.[0]?.code ?? '')}"` : m.kind === 'riepilogo' ? 'data-bd="bell"' : `data-meeting="${esc(m.id)}"`}><span class="bd-chip bd-chip--${m.status === 'open' ? 'coral' : 'mint'}">${tag(m)}</span>
      <b>${esc(m.title ?? m.topic)}</b><small>${esc(new Date(m.createdAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))} · ${(m.participants ?? []).map(p => esc(p.name)).join(', ')}</small>
      ${m.summary ? `<p>${esc(m.summary.slice(0, 160))}${m.summary.length > 160 ? '…' : ''}</p>` : ''}
      ${(m.decisions ?? []).length ? `<ul class="bd-meeting__decisions">${m.decisions.slice(0, 5).map(d => `<li><i class="bd-dec bd-dec--${esc(d.status.replace(/\s+/g, '-'))}"></i>${esc(d.text)} <em>${esc(DSTATE[d.status] ?? d.status)}</em></li>`).join('')}${m.decisions.length > 5 ? `<li><em>e altre ${m.decisions.length - 5}</em></li>` : ''}</ul>` : ''}</button>`).join('')}</div></section>${renderBacklog()}`;
}
// ---------- verbale della Direzione: decisioni prese dopo i video, operative solo se selezionate ----------
const VKIND = { approvazione: ['✅ Approvazione', 'mint'], modifiche: ['✏️ Modifiche', 'coral'], incarico: ['▶ Incarico', 'blue'], progetto: ['🔓 Progetto', 'violet'] };
const VSTATE = { 'a verbale': 'yellow', fatta: 'mint', avviata: 'blue', 'in coda': 'blue', 'correzioni richieste': 'coral', 'non eseguibile': 'coral', scaduta: 'coral', operativa: 'mint', revocata: 'violet' };
function renderVerbale() {
  const list = state.verbale ?? [];
  if (!list.length) return '';
  const pending = list.filter(e => e.status === 'a verbale');
  const done = list.filter(e => !['a verbale', 'sostituita', 'annullata'].includes(e.status)).slice(0, 5);
  const when = at => new Date(at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  return `<section class="bd-meetings bd-verbale"><header><h2>Verbale della Direzione</h2><p>Le tue decisioni: con un tocco diventano subito operative. Qui restano quelle che hai lasciato «a verbale» per decidere dopo.</p></header>
    ${pending.length ? `<form class="bd-verbale__form">${pending.map(e => `<label class="bd-verbale__item"><input type="checkbox" name="id" value="${esc(e.id)}">${face(e.owner, 'bd-face--sm')}
      <span><small><span class="bd-chip bd-chip--${VKIND[e.kind]?.[1] ?? 'mint'}">${VKIND[e.kind]?.[0] ?? esc(e.kind)}</span> ${esc(e.ownerName)} · ${esc(when(e.at))}</small><b>${esc(e.title)}${e.version ? ` · versione ${esc(e.version)}` : ''}</b>${e.kind === 'modifiche' ? `<em>${esc(e.text)}</em>` : e.note ? `<em>${esc(e.note)}</em>` : ''}</span>
      <button type="button" data-verbale-remove="${esc(e.id)}" title="Togli dal verbale">✕</button></label>`).join('')}
      <button type="submit" class="bd-btn bd-btn--primary">⚡ Rendi operative le selezionate</button></form>` : '<p class="bd-verbale__empty">Niente in attesa: le tue decisioni sono già operative.</p>'}
    ${done.length ? `<ul class="bd-verbale__done">${done.map(e => `<li><span class="bd-chip bd-chip--${VSTATE[e.status] ?? 'mint'}">${esc(e.status)}</span><span><b>${VKIND[e.kind]?.[0] ?? ''} · ${esc(e.ownerName)} — ${esc(e.title)}</b>${e.reason ? `<small>${esc(e.reason)}</small>` : ''}</span></li>`).join('')}</ul>` : ''}</section>`;
}
// modifiche all'app approvate: le realizza Claudia una alla volta; la successiva parte quando pubblichi o scarti la precedente
const DEV = { approvata: ['in coda per Claudia', 'yellow'], 'in sviluppo': ['Claudia ci lavora', 'blue'], pronta: ['da pubblicare', 'coral'], 'da fare': ['mai approvata', 'ink'], 'non riuscita': ['non riuscita', 'coral'] };
function renderBacklog() {
  const list = (state.backlog ?? []).filter(b => DEV[b.status]);
  if (!list.length) return '';
  const order = ['pronta', 'in sviluppo', 'approvata', 'non riuscita', 'da fare'];
  list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return `<section class="bd-meetings bd-backlog"><header><h2>Lavori di sviluppo</h2><p>Modifiche all'app che hai approvato: le realizza Claudia, una alla volta</p></header><ul>${list.map(b => `<li><span class="bd-chip bd-chip--${DEV[b.status][1]}">${DEV[b.status][0]}</span>${esc(b.text)}</li>`).join('')}</ul></section>`;
}
async function loadMeetings() {
  try { const r = await fetch('/api/meetings'); state.meetings = r.ok ? await r.json() : []; } catch { state.meetings = []; }
  try { const r = await fetch('/api/deliveries'); state.deliveries = r.ok ? await r.json() : null; } catch { state.deliveries = null; }
  try { const r = await fetch('/api/verbale'); state.verbale = r.ok ? (await r.json()).verbale : []; } catch { state.verbale = []; }
  try { const r = await fetch('/api/dev-backlog'); state.backlog = r.ok ? (await r.json()).backlog : []; } catch { state.backlog = []; }
  try { const r = await fetch('/api/notifications/inbox'); state.inbox = r.ok ? await r.json() : null; } catch { state.inbox = null; }
  try { const r = await fetch('/api/requests'); state.requests = r.ok ? await r.json() : null; } catch { state.requests = null; }
  render();
}
window.addEventListener('facility-meetings-changed', loadMeetings);
// dopo ogni decisione del Boss il riquadro dei Lavori si aggiorna subito (non aspetta il prossimo giro della Direzione)
async function refreshBoard() {
  try { const r = await fetch('/api/dashboard'); if (r.ok) { state.dashboard = await r.json(); render(); } } catch { }
}
window.addEventListener('facility-verbale-changed', () => { loadMeetings(); refreshBoard(); });
host?.addEventListener('keydown', e => {
  const card = e.target.closest?.('[data-task]');
  if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openWorkSheet(card.dataset.task); }
});
loadMeetings();
// la situazione si aggiorna da sola ogni minuto (prima restava quella del momento in cui avevi aperto la pagina)
setInterval(() => { if (!document.hidden) loadMeetings(); }, 60000);

function renderTimeline(ms) {
  const dates = ms.flatMap(m => [new Date(m.start_date), new Date(m.due_date)]).filter(x => !isNaN(x));
  const min = Math.min(...dates, Date.now()), max = Math.max(...dates, Date.now()), span = Math.max(1, max - min);
  const pos = d => ((new Date(d) - min) / span * 100).toFixed(2);
  const colors = ['blue', 'coral', 'violet', 'yellow'];
  return `<section class="bd-timeline"><header><h2>Tappe</h2><p>Dal piano di Victoria</p></header>
    <div class="bd-gantt">
    ${ms.map((m, i) => `<div class="bd-gantt__row"><div class="bd-gantt__label"><b>${esc(m.title)}</b><small>${esc(m.code)} · ${esc(label(m.status))}</small></div>
      <div class="bd-gantt__track"><i class="bd-today" data-left="${pos(Date.now())}">${i === 0 ? '<span>oggi</span>' : ''}</i><span class="bd-gantt__bar bd-gantt__bar--${colors[i % 4]}" data-left="${pos(m.start_date)}" data-width="${Math.max(2, pos(m.due_date) - pos(m.start_date))}" title="${esc(m.start_date)} → ${esc(m.due_date)}"></span></div></div>`).join('')}
    </div></section>`;
}

// ---------- interazioni ----------
host?.addEventListener('click', e => {
  const project = e.target.closest('[data-bd-project]');
  if (project) { state.project = project.dataset.bdProject; render(); return; }
  if (e.target.closest('[data-bd="claudia"]')) { window.facilityClaudia?.open(); return; }
  if (e.target.closest('[data-bd="campus"]')) { document.querySelector('[data-view="hq"]')?.click(); setTimeout(() => window.facilityCampus?.walk?.enter(), 350); return; }
  if (e.target.closest('[data-bd="meeting"]')) { window.facilityTeamTalk?.newMeeting(); return; }
  if (e.target.closest('[data-bd="bell"]')) { window.facilityNotifications?.open(); return; }
  const summon = e.target.closest('[data-summon]');
  if (summon) { window.facilityTeamTalk?.summon(summon.dataset.summon); return; }
  const talk = e.target.closest('[data-talk]');
  if (talk) { window.facilityTeamTalk?.open(talk.dataset.talk); return; }
  const meeting = e.target.closest('[data-meeting]');
  if (meeting) { window.facilityTeamTalk?.openMeeting(meeting.dataset.meeting); return; }
  const card = e.target.closest('[data-task]');
  if (card) { openWorkSheet(card.dataset.task); return; }
  const video = e.target.closest('[data-video]');
  if (video) { window.facilityVideo?.open(video.dataset.video); return; }
  const unrecord = e.target.closest('[data-verbale-remove]');
  if (unrecord) {
    e.preventDefault();
    if (!confirm('Togliere questa decisione dal verbale? Non verrà resa operativa.')) return;
    fetch(`/api/verbale/${encodeURIComponent(unrecord.dataset.verbaleRemove)}/remove`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Non riuscito'); loadMeetings(); }).catch(err => alert(err.message));
    return;
  }
  const sup = e.target.closest('[data-supersede]');
  if (sup) {
    if (!confirm('Archiviare questa consegna come superata? Il documento resta in archivio, il dipendente torna disponibile.')) return;
    sup.disabled = true;
    fetch(`/api/results/${encodeURIComponent(sup.dataset.supersede)}/supersede`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: 'Superato dal Boss dalla Plancia' }) })
      .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Non riuscito'); loadMeetings(); })
      .catch(err => { sup.disabled = false; alert(err.message); });
    return;
  }
  const person = e.target.closest('[data-employee-open]');
  if (person) {
    document.querySelector('[data-view="people"]')?.click();
    setTimeout(() => document.querySelector(`.employee-card[data-employee="${CSS.escape(person.dataset.employeeOpen)}"]`)?.click(), 120);
  }
});
window.addEventListener('facility-dashboard', e => { state.dashboard = e.detail; render(); });
window.addEventListener('facility-portfolio', e => { state.portfolio = e.detail; render(); });

// rendere operative le decisioni selezionate nel verbale della Direzione
host?.addEventListener('submit', async e => {
  if (!e.target.matches('.bd-verbale__form')) return;
  e.preventDefault();
  const ids = [...e.target.querySelectorAll('input[name=id]:checked')].map(i => i.value);
  if (!ids.length) { alert('Seleziona almeno una decisione da rendere operativa.'); return; }
  const button = e.target.querySelector('[type=submit]'); button.disabled = true;
  try {
    const r = await fetch('/api/verbale/enact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error ?? 'Non riuscito');
    state.verbale = data.verbale; loadMeetings();
  } catch (err) { button.disabled = false; alert(err.message); }
});
