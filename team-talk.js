// Colloqui con i dipendenti e riunioni nel Forum (interpretati da Claude, sola lettura).
// Nelle riunioni Claudia è sempre presente e mette a verbale: le decisioni del Boss diventano definitive alla chiusura.
import { portrait } from './chibi-portraits.js';
import { esc, peopleHtml, meetingBody, keepMeetingView, floorHtml, SECRETARY_SEAT } from './meeting-layout.js';

const fmt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const staff = () => window.facilityStaff ?? [];
const person = code => staff().find(e => e.code === code) ?? { code, name: code, role: '' };
const face = code => { const src = portrait(code); return src ? `<img src="${src}" alt="">` : '<span class="claudia-chat__noimg"></span>'; };
const team = () => window.facilityTeam;
const pause = ms => new Promise(r => setTimeout(r, ms));
async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 || /Boss non configurata/i.test(data.error ?? '')) throw new Error('Per parlare con la squadra devi essere entrato come Boss (Direzione Rapida → accesso).');
  if (!r.ok) throw new Error(data.error ?? data.message ?? 'Qualcosa non ha funzionato, riprova.');
  return data;
}

let panel = null, view = null;   // view: {kind:'talk', code, messages} | {kind:'setup'} | {kind:'meeting', meeting}
const busy = { on: false };

function ensurePanel() {
  if (panel) return;
  panel = document.createElement('aside');
  panel.className = 'claudia-chat team-chat'; panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  document.body.append(panel);
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } e.stopPropagation(); });
  panel.addEventListener('click', onClick);
  panel.addEventListener('change', onReviewEdit);
  panel.addEventListener('input', onReviewEdit);
  panel.addEventListener('submit', onSubmit);
}
function show() { ensurePanel(); panel.hidden = false; render(); updatePill(); setTimeout(() => panel.querySelector('textarea,input[type=text]')?.focus(), 50); }
function close() { if (panel) panel.hidden = true; updatePill(); }

// ---------- pillola "riunione in corso / colloquio": riapre la finestra in ogni momento ----------
const ACTIVE = 'facility-active-meeting';
let pill = null;
function updatePill() {
  pill ??= Object.assign(document.createElement('button'), { type: 'button', className: 'team-pill' });
  if (!pill.isConnected) { document.body.append(pill); pill.addEventListener('click', () => show()); }
  const meetingOpen = view?.kind === 'meeting' && view.meeting.status === 'open';
  const talking = view?.kind === 'talk';
  pill.hidden = !!(panel && !panel.hidden) || !(meetingOpen || talking);
  if (meetingOpen) pill.innerHTML = `<span>🗓</span><b>Riunione in corso</b><small>${esc(view.meeting.topic)}</small><em>Riapri</em>`;
  else if (talking) pill.innerHTML = `<span>💬</span><b>Colloquio</b><small>${esc(person(view.code).name)}</small><em>Riapri</em>`;
  try { if (meetingOpen) localStorage.setItem(ACTIVE, view.meeting.id); else if (view?.kind === 'meeting') localStorage.removeItem(ACTIVE); } catch { }
}

// ---------- disegno ----------
function render() {
  if (!panel || !view) return;
  const draft = view.review ? '' : (panel.querySelector('textarea')?.value ?? '');
  panel.dataset.view = view.kind === 'meeting' && view.review ? 'review' : view.kind;   // non perdere ciò che il Boss sta scrivendo
  if (view.kind === 'talk') {
    const p = person(view.code), here = team()?.missions().find(m => m.code === view.code);
    panel.setAttribute('aria-label', `Colloquio con ${p.name}`);
    panel.innerHTML = `
      <header>${face(p.code)}<div><b>${esc(p.name)}</b><small>${esc(p.role)}${here ? (here.arrived ? ' · nel tuo ufficio' : ' · sta arrivando…') : ''}</small></div>
        ${here ? '<button type="button" data-act="dismiss" title="Congeda: torna al suo posto">👋</button>' : ''}
        <button type="button" data-act="reset" title="Nuova conversazione">↺</button><button type="button" data-act="close" title="Chiudi (Esc)">✕</button></header>
      <div class="team-notetaker">${face('SECRETARY')}<span><b>Claudia è presente</b> e prende nota di tutto: le tue decisioni partono con la tua approvazione.</span></div>
      <div class="claudia-chat__list">${view.messages.length ? view.messages.map(m => m.note ? `<div class="team-note">${esc(m.text)}</div>` : `<div class="claudia-msg claudia-msg--${m.from === 'boss' ? 'boss' : 'claudia'}${m.error ? ' claudia-msg--error' : ''}">${fmt(m.text)}</div>`).join('')
        : `<div class="claudia-chat__hello"><p>Ciao Boss! 👋</p><p>Chiedi a ${esc(p.name)} a cosa sta lavorando, cosa le serve o cosa ne pensa di un'idea. Se gli affidi un lavoro, Claudia lo annota e te lo porta da approvare.</p></div>`}
        ${busy.on ? '<div class="claudia-msg claudia-msg--claudia claudia-msg--typing"><i></i><i></i><i></i></div>' : ''}</div>
      ${view.pending?.length ? `<div class="team-pending"><span>📝 ${view.pending.length} ${view.pending.length === 1 ? 'decisione annotata' : 'decisioni annotate'} da approvare</span><button type="button" data-act="talk-approve" class="team-primary">✅ Approva ora</button><button type="button" data-act="talk-review">Rivedi</button></div>` : ''}
      <form data-form="talk"><textarea rows="1" placeholder="Scrivi a ${esc(p.name)}…"></textarea><button type="submit" title="Invia" ${busy.on ? 'disabled' : ''}>➤</button></form>`;
  } else if (view.kind === 'setup') {
    panel.setAttribute('aria-label', 'Nuova riunione');
    panel.innerHTML = `
      <header><span class="team-chat__icon">🗓</span><div><b>Nuova riunione</b><small>Forum · brainstorming</small></div><button type="button" data-act="close">✕</button></header>
      <form data-form="setup" class="team-setup">
        <label>Argomento<input type="text" name="topic" maxlength="300" placeholder="Es. un'app per organizzare la spesa di famiglia" required></label>
        <fieldset><legend>Chi partecipa (max 8)</legend><div class="team-setup__people">
          ${staff().map(e => `<label class="team-pick"><input type="checkbox" name="p" value="${esc(e.code)}">${face(e.code)}<span>${esc(e.name)}</span><small>${esc(e.role)}</small></label>`).join('')}
        </div></fieldset>
        <p class="team-setup__note">I partecipanti raggiungono il Forum. Claudia c'è sempre e mette a verbale: quello che decidi in riunione parte quando la chiudi, senza passare dalla Direzione.</p>
        <button type="submit" class="team-primary" ${busy.on ? 'disabled' : ''}>Convoca la riunione</button>
      </form>`;
  } else if (view.kind === 'meeting') {
    const m = view.meeting, closed = m.status === 'closed';
    panel.setAttribute('aria-label', `Riunione: ${m.topic}`);
    if (view.review) panel.innerHTML = reviewLayout(m);
    else panel.innerHTML = `
      <header><span class="team-chat__icon">💬</span><div><b>${esc(m.topic)}</b><small>${closed ? 'Riunione conclusa' : `Forum · ${m.participants.length} partecipanti`}</small></div><button type="button" data-act="close" title="Riduci: la riunione resta aperta">–</button></header>
      <div class="team-tools">
        ${closed ? '<button type="button" data-act="end">📝 Claudia, rivedi le decisioni</button>' : `<button type="button" data-act="goto">Raggiungi la sala</button><button type="button" data-act="doc-pick">🎬 Video consegna</button><button type="button" data-act="video">${view.video ? 'Mostra la lavagna' : 'Proietta i progressi'}</button><button type="button" data-act="end" class="team-end">Riepilogo e chiudi${activeDecisions(m).length ? ` · ${activeDecisions(m).length}` : ''}</button>`}
      </div>
      ${closed ? '' : projectionBar()}
      ${meetingBody({
        people: peopleHtml(m.participants, { face, speaking: view.speaking ?? null, hands: closed ? [] : m.hands ?? [], secretary: { ...SECRETARY_SEAT, ...(m.secretary?.name ? { name: m.secretary.name } : {}) } }),
        talk: `<div class="claudia-chat__list">
          ${m.transcript.length ? '' : `<div class="claudia-chat__hello"><p>La squadra è in arrivo nel Forum.</p><p>Si parla uno alla volta: scrivi tutti i messaggi che vuoi, poi premi «Ho finito». Chi ha qualcosa di utile alza la mano e tu gli dai la parola.</p></div>`}
          ${m.transcript.map(t => t.system ? `<div class="team-note">${esc(t.text)}</div>` : t.from === 'BOSS' ? `<div class="claudia-msg claudia-msg--boss">${fmt(t.text)}</div>`
            : `<div class="team-turn">${face(t.from)}<div class="claudia-msg claudia-msg--claudia"><b class="team-turn__name">${esc(t.name)}${roleOf(m, t.from) ? ` <small>· ${esc(roleOf(m, t.from))}</small>` : ''}</b>${fmt(t.text)}</div></div>`).join('')}
          ${busy.on ? '<div class="claudia-msg claudia-msg--claudia claudia-msg--typing"><i></i><i></i><i></i></div>' : ''}
        </div>
        ${closed ? '' : docPickerHtml()}
        ${closed ? '' : floorHtml({ hands: m.hands ?? [], unheard: m.unheard ?? 0, asking: !!view.asking, nobody: !!view.nobody, busy: busy.on || !!view.speaking, face })}
        ${closed ? '' : `<form data-form="meeting"><textarea rows="1" placeholder="Parla alla squadra… (anche più messaggi di fila)"></textarea><button type="submit" title="Invia" ${view.asking ? 'disabled' : ''}>➤</button></form>`}`,
        verbale: decisionsHtml(m, closed) + (closed && m.minutes ? minutesHtml(m) : ''),
      })}`;
  }
  const list = panel.querySelector('.claudia-chat__list'); if (list) list.scrollTop = list.scrollHeight;
  const verb = panel.querySelector('.meet-verbale'); if (verb) verb.scrollTop = verb.scrollHeight;
  const area = panel.querySelector('textarea'); if (area && draft) area.value = draft;
  panel.querySelectorAll('form textarea').forEach(t => t.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); t.form.requestSubmit(); } }));
}
const KIND = { incarico: ['Incarico', 'blue'], superato: ['Superato', 'violet'], approvazione: ['Approvazione', 'mint'], modifiche: ['Modifiche', 'coral'], sviluppo: ['Sviluppo', 'yellow'], nota: ['Nota', 'mint'] };
const STATE = { presa: 'parte alla chiusura', 'in coda': 'autorizzata · in coda', avviata: 'avviata', fatta: 'fatta', 'in sviluppo': 'tra i lavori di sviluppo', 'a verbale': 'a verbale', 'non eseguibile': 'non eseguibile', scaduta: 'scaduta' };
const activeDecisions = m => (m.decisions ?? []).filter(d => !d.removed);
const roleOf = (m, code) => m.participants.find(p => p.code === code)?.role ?? '';
// colonna "Verbale": sempre visibile, cresce durante la riunione; ✕ toglie un malinteso prima della chiusura
function decisionsHtml(m, closed) {
  const list = activeDecisions(m);
  return `<div class="team-decisions"><h4>📝 Decisioni a verbale <b>${list.length}</b>${closed ? '' : '<small>partono con la tua approvazione</small>'}</h4>
    ${list.length ? `<ul>${list.map(d => `<li class="team-decision team-decision--${esc(d.status.replace(/\s+/g, '-'))}">
      <span class="team-chip team-chip--${KIND[d.kind]?.[1] ?? 'mint'}">${KIND[d.kind]?.[0] ?? d.kind}</span>
      <div><b>${esc(d.text)}</b><small>${d.owner ? esc(person(d.owner).name) + ' · ' : ''}${esc(STATE[d.status] ?? d.status)}${d.reason ? ' — ' + esc(d.reason) : ''}</small></div>
      ${closed ? '' : `<button type="button" data-act="remove-decision" data-id="${esc(d.id)}" title="Togli: Claudia ha capito male">✕</button>`}</li>`).join('')}</ul>`
      : '<p>Quando decidi qualcosa, Claudia lo scrive qui.</p>'}
    ${closed || m.realExecution !== false ? '' : "<p class=\"team-decisions__warn\">L'esecuzione reale è spenta: gli incarichi resteranno in coda finché non si riattiva.</p>"}</div>`;
}
// ---------- video delle consegne in riunione: a schermo pieno, il maxischermo segue le scene ----------
function playVideo(executionId) {
  const meetingId = view?.kind === 'meeting' && view.meeting?.status === 'open' ? view.meeting.id : null;
  window.facilityVideo?.open(executionId, { meetingId, onDecision: r => {
    if (!meetingId || view?.meeting?.id !== meetingId || !r.decisions) return;
    view.meeting.decisions = r.decisions;
    view.meeting.transcript.push({ from: 'BOSS', system: true, text: `📝 A verbale: ${r.decision.text}` });
    render();
  } });
}
window.addEventListener('facility-video-scene', e => {
  if (view?.kind !== 'meeting' || view.meeting?.status !== 'open') return;
  const { scene, index, total, presenter, title } = e.detail;
  const lines = scene.type === 'numbers' ? scene.stats.map(x => `- ${x.value} — ${x.label}`) : scene.type === 'quote' ? [scene.text]
    : (scene.items ?? []).map((x, k) => scene.type === 'steps' ? `${k + 1}. ${x}` : `- ${x}`);
  view.video = false;
  window.facilityForumScreen?.showDocument({ title: scene.title || title, author: presenter.name, status: `🎬 video · scena ${index + 1}/${total}`, markdown: [scene.subtitle ?? '', ...lines].filter(Boolean).join(String.fromCharCode(10)) });
});
window.addEventListener('facility-video-closed', () => {
  const p = view?.kind === 'meeting' ? view.projection : null;
  if (p) window.facilityForumScreen?.showDocument({ title: p.title, author: p.author, status: p.status, markdown: p.content, page: p.page });
});

// ---------- proiezione dei documenti sul maxischermo del Forum ----------
async function openDocPicker() {
  view.docPicker = { loading: true, list: [] }; render();
  try { view.docPicker = { loading: false, list: await api('/api/documents') }; }
  catch (error) { view.docPicker = { loading: false, list: [], error: error.message }; }
  render();
}
function docPickerHtml() {
  const p = view.docPicker; if (!p) return '';
  return `<div class="team-docs team-docs--sheet"><div class="team-docs__head"><b>🎬 Quale video guardiamo?</b><button type="button" data-act="doc-cancel">Annulla</button></div>
    ${p.loading ? '<p>Carico i documenti…</p>' : p.error ? `<p class="team-decisions__warn">${esc(p.error)}</p>` : !p.list.length ? '<p>Nessun documento consegnato.</p>'
      : p.list.map(d => `<button type="button" class="team-doc" data-act="doc-choose" data-exec="${esc(d.execution_id)}">${face(d.employee_code)}<span><b>${esc(d.heading ?? d.title)}</b><small>${esc(d.employee_name ?? d.employee_code)}${d.version ? ' · versione ' + esc(d.version) : ''} · ${esc(d.statusLabel)} · ${d.heading ? esc(d.title) + ' · ' : ''}${esc(new Date(d.created_at.replace(' ', 'T') + 'Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))}</small></span></button>`).join('')}</div>`;
}
function showProjected(doc) {
  view.video = false;
  const author = doc.employee_name ?? doc.employee_code;
  const title = doc.heading ?? doc.title;
  const status = (doc.version ? `versione ${doc.version} · ` : '') + doc.statusLabel;
  const pages = window.facilityForumScreen?.showDocument({ title, author, status, markdown: doc.content }) || 1;
  view.projection = { executionId: doc.execution_id, title, author, version: doc.version, status, content: doc.content, pages, page: 0 };
}
async function projectDoc(executionId) {
  busy.on = true; render();
  try {
    const r = await api(`/api/meetings/${view.meeting.id}/project`, { executionId });
    showProjected(r.document); faceScreenIfInForum();
    const note = r.projected.note ?? `📽 Proietto sul maxischermo: "${r.projected.title}" di ${r.projected.author}`;
    const same = view.meeting.transcript.filter(t => t.system).at(-1)?.text === note;
    view.meeting.projected = r.projected;
    if (!same) view.meeting.transcript.push({ from: 'BOSS', system: true, text: note });
  } catch (error) { alertIn(error.message); }
  view.docPicker = null; busy.on = false; render();
}
async function unproject() {
  try { await api(`/api/meetings/${view.meeting.id}/project`, { executionId: null }); } catch { }
  view.projection = null; view.meeting.projected = null;
  window.facilityForumScreen?.show(screenState()); render();
}
async function restoreProjection(m) {
  if (!m?.projected?.executionId || m.status !== 'open') return;
  try { showProjected(await api(`/api/documents/${encodeURIComponent(m.projected.executionId)}`)); render(); } catch { }
}
function projectionBar() {
  const p = view.projection; if (!p) return '';
  return `<div class="team-projection"><span class="team-projection__icon">📽</span><div><b>${esc(p.title)}</b><small>${esc(p.author)}${p.version ? ' · versione ' + esc(p.version) : ''} · sul maxischermo</small></div>
    <button type="button" data-act="pg-prev" title="Pagina precedente" ${p.page <= 0 ? 'disabled' : ''}>◀</button><em>${p.page + 1}/${p.pages}</em><button type="button" data-act="pg-next" title="Pagina successiva" ${p.page >= p.pages - 1 ? 'disabled' : ''}>▶</button>
    <button type="button" data-act="doc-video" title="Rivedi il video a schermo pieno">🎬 Video</button><button type="button" data-act="doc-look" title="Inquadra il maxischermo">📺 Guarda</button><button type="button" data-act="doc-read">🔍 Leggi</button><button type="button" data-act="doc-off" title="Togli dal maxischermo">✕</button></div>`;
}
// lettura da vicino: il documento a tutto schermo, impaginato e leggibile
// blocchi ```facility-artifact (JSON con headers/rows) -> tabella; altri blocchi di codice tolti
function artifactTables(md, toHtml) {
  return String(md).replace(/```facility-artifact\s*([\s\S]*?)```/g, (all, json) => {
    try { const t = JSON.parse(json); return toHtml(t.headers ?? [], t.rows ?? []); } catch { return ''; }
  }).replace(/```[\s\S]*?```/g, '');
}
function mdToHtml(md) {
  const tables = [];
  md = artifactTables(md, (h, rows) => { tables.push(`<div class="doc-table"><table><thead><tr>${h.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); return `
@@TABELLA${tables.length - 1}@@
`; });
  const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
  let html = '', list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of String(md).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { close(); continue; }
    if (/^-{3,}$/.test(line) || /^\|?\s*:?-{2,}/.test(line)) continue;
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { close(); html += `<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`; continue; }
    const ul = line.match(/^[-*+]\s+(.*)$/), ol = line.match(/^\d+[.)]\s+(.*)$/);
    if (ul || ol) { const tag = ul ? 'ul' : 'ol'; if (list !== tag) { close(); html += `<${tag}>`; list = tag; } html += `<li>${inline((ul ?? ol)[1])}</li>`; continue; }
    close();
    if (line.startsWith('|')) { html += `<p class="doc-row">${line.split('|').map(c => c.trim()).filter(Boolean).map(inline).join(' <span>·</span> ')}</p>`; continue; }
    if (line.startsWith('>')) { html += `<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`; continue; }
    html += `<p>${inline(line)}</p>`;
  }
  close(); return html.replace(/<p>@@TABELLA(\d+)@@<\/p>/g, (all, i) => tables[Number(i)] ?? '');
}
function openReader() {
  const p = view.projection; if (!p) return;
  let reader = document.querySelector('.doc-reader');
  if (!reader) {
    reader = document.createElement('div'); reader.className = 'doc-reader';
    reader.addEventListener('click', e => { if (e.target === reader || e.target.closest('[data-reader-close]')) reader.hidden = true; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !reader.hidden) { reader.hidden = true; e.stopPropagation(); } }, true);
    document.body.append(reader);
  }
  reader.innerHTML = `<article><header><div><b>${esc(p.title)}</b><small>${esc(p.author)} · ${esc(p.status ?? '')}</small></div><button type="button" data-reader-close>Chiudi ✕</button></header><div class="doc-reader__body">${mdToHtml(p.content)}</div></article>`;
  reader.hidden = false;
}

// ---------- riepilogo finale di Claudia: approva / non approva / modifica, poi chiudi ----------
async function openReview() {
  const m = view.meeting, closed = m.status !== 'open';
  // a riunione aperta parto da quelle già a verbale; poi Claudia rilegge tutta la riunione e aggiunge quelle mancanti
  view.review = closed ? [] : activeDecisions(m).map(d => ({ id: d.id, text: d.text, kind: d.kind, owner: d.owner ?? '', approved: true, editing: false }));
  view.reviewLoading = true; view.reviewError = null; render();
  try {
    const r = await api(`/api/meetings/${m.id}/recap`, {});
    if (!view.review) return;
    for (const d of r.found ?? []) view.review.push({ new: true, found: true, text: d.text, kind: d.kind, owner: d.owner ?? '', executionId: d.executionId, approved: true, editing: false });
  } catch (error) { view.reviewError = error.message; }
  view.reviewLoading = false; render();
}
async function applyClosed(review) {
  busy.on = true; render();
  try {
    view.meeting = await api(`/api/meetings/${view.meeting.id}/apply`, { decisions: review.filter(r => r.new).map(r => ({ new: true, approved: r.approved, text: r.text, kind: r.kind, owner: r.owner || null })) });
    view.review = null; window.dispatchEvent(new CustomEvent('facility-meetings-changed'));
  } catch (error) { view.reviewError = error.message; }
  busy.on = false; render();
}
function reviewLayout(m) {
  const rv = view.review, approved = rv.filter(r => r.approved && r.text.trim()).length;
  const owners = (sel) => `<option value="">Nessuno</option>${staff().map(e => `<option value="${esc(e.code)}" ${sel === e.code ? 'selected' : ''}>${esc(e.name)} · ${esc(e.role)}</option>`).join('')}`;
  const kinds = (sel) => Object.entries(KIND).map(([k, [label]]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${label}</option>`).join('');
  return `
    <header><span class="team-chat__icon">📝</span><div><b>Richiesta ufficiale di approvazione</b><small>${esc(m.topic)}</small></div><button type="button" data-act="close" title="Riduci">–</button></header>
    <div class="team-tools"><span class="team-faces"><span title="Claudia">${face('SECRETARY')}</span></span><small class="team-review__hint">Spunta = approvata · togli la spunta = non approvata</small></div>
    <div class="claudia-chat__list team-review">
      <div class="team-turn">${face('SECRETARY')}<div class="claudia-msg claudia-msg--claudia"><b class="team-turn__name">Claudia</b>${view.reviewLoading ? 'Un attimo: rileggo tutta la riunione per non perdere nessuna decisione…' : rv.length ? (m.status === 'open' ? 'Ecco le decisioni che hai preso in riunione. Approva, togli la spunta o modifica: poi chiudo la riunione e faccio partire quelle approvate.' : 'Ho riletto la riunione: ecco le decisioni che avevi preso. Approva quelle da far partire adesso.') : 'Non ho trovato decisioni. Se ne hai presa una, aggiungila qui.'}${view.reviewError ? `<br><b>Attenzione:</b> ${esc(view.reviewError)}` : ''}</div></div>
      ${view.reviewLoading ? '<div class="claudia-msg claudia-msg--claudia claudia-msg--typing"><i></i><i></i><i></i></div>' : ''}
      <ul class="team-review__list">${rv.map((r, i) => `<li class="review-row ${r.approved ? '' : 'review-row--off'}" data-i="${i}">
        <label class="review-check" title="${r.approved ? 'Approvata' : 'Non approvata'}"><input type="checkbox" data-rv="approved" ${r.approved ? 'checked' : ''}><span></span></label>
        <div class="review-body">${r.editing ? `<textarea data-rv="text" rows="2" placeholder="Scrivi la decisione…">${esc(r.text)}</textarea>
            <div class="review-fields"><select data-rv="kind" aria-label="Tipo">${kinds(r.kind)}</select><select data-rv="owner" aria-label="Chi se ne occupa">${owners(r.owner)}</select></div>`
          : `<b>${esc(r.text)}</b><small><span class="team-chip team-chip--${KIND[r.kind]?.[1] ?? 'mint'}">${KIND[r.kind]?.[0] ?? r.kind}</span>${r.found ? '<span class="team-chip team-chip--coral">ritrovata da Claudia</span>' : ''} ${r.owner ? esc(person(r.owner).name) : 'nessun responsabile'} · ${r.approved ? 'approvata' : 'non approvata'}</small>`}</div>
        <button type="button" data-act="rv-edit" class="review-edit">${r.editing ? 'Fatto' : 'Modifica'}</button></li>`).join('')}</ul>
      <button type="button" data-act="rv-add" class="review-add">+ Aggiungi una decisione</button>
    </div>
    <div class="team-review__bar"><button type="button" data-act="rv-cancel">${m.status === 'open' ? 'Torna alla riunione' : 'Annulla'}</button><button type="button" data-act="rv-confirm" class="team-primary" ${busy.on || view.reviewLoading ? 'disabled' : ''}>✅ ${m.status === 'open' ? 'Approvo e chiudo' : 'Approvo'} · ${approved} ${approved === 1 ? 'diventa operativa' : 'diventano operative'}</button></div>`;
}
function onReviewEdit(e) {
  const field = e.target.dataset?.rv, row = e.target.closest('[data-i]'); if (!field || !row || !view?.review) return;
  const r = view.review[Number(row.dataset.i)];
  r[field] = field === 'approved' ? e.target.checked : e.target.value;
  if (e.type === 'change' && field !== 'text') render();   // il testo si aggiorna senza ridisegnare (non perde il cursore)
}

function minutesHtml(m) {
  const n = c => m.participants.find(p => p.code === c)?.name ?? c;
  return `<article class="team-minutes"><h3>Verbale di Claudia</h3><p>${fmt(m.minutes.summary)}</p>
    ${(m.minutes.proposals ?? []).length ? `<h4>Idee emerse (non decise)</h4><ul>${m.minutes.proposals.map(p => `<li><b>${esc(n(p.code))}</b>: ${esc(p.what)}</li>`).join('')}</ul>` : ''}
    <small>Le decisioni sono nel riquadro qui sopra, con il loro stato.</small></article>`;
}

// ---------- azioni ----------
async function onClick(e) {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
  if (act === 'close') return close();
  if (act === 'dismiss') { team()?.dismiss(view.code); return render(); }
  if (act === 'reset') { try { await api(`/api/team/${view.code}/reset`, {}); } catch { } view.messages = []; view.pending = []; return render(); }
  // richiesta ufficiale del colloquio: approvata qui o rivista nella campanella
  if (act === 'talk-review') { window.facilityNotifications?.open(); return; }
  if (act === 'talk-approve' && view.colloquio) {
    busy.on = true; render();
    try {
      const r = await api(`/api/requests/${view.colloquio}/approve`, { decisions: [] });
      const n = st => r.decisions.filter(d => d.status === st).length;
      view.messages.push({ from: 'SECRETARY', note: true, text: `✅ Approvato: ${[[n('in coda'), 'incarichi in partenza'], [n('in sviluppo'), 'modifiche all’app a Claudia'], [n('a verbale'), 'note a verbale'], [n('fatta'), 'già fatte']].filter(([k]) => k).map(([k, l]) => `${k} ${l}`).join(', ') || 'fatto'}` });
      view.pending = [];
      window.dispatchEvent(new CustomEvent('facility-verbale-changed'));
    } catch (error) { view.messages.push({ from: 'SECRETARY', text: error.message, error: true }); }
    busy.on = false; return render();
  }
  if (act === 'goto') return gotoForum();
  if (act === 'video') {
    const screen = window.facilityForumScreen;
    if (view.video) { view.video = false; if (view.projection) { const p = view.projection; screen?.showDocument({ title: p.title, author: p.author, status: p.status, markdown: p.content, page: p.page }); } else screen?.show(screenState()); }
    else { view.video = true; faceScreenIfInForum(); screen?.showVideo('/media/progressi-campus.mp4').catch(error => { view.video = false; screen?.show(screenState()); alertIn('Il video non parte: ' + (error?.message ?? 'errore sconosciuto')); render(); }); }
    return render();
  }
  if (act === 'end') return openReview();
  if (act === 'hands') return view.asking ? undefined : askHands();
  if (act === 'floor') return view.speaking ? undefined : giveFloor(e.target.closest('[data-code]').dataset.code);
  if (act === 'doc-pick') return openDocPicker();
  if (act === 'doc-cancel') { view.docPicker = null; return render(); }
  if (act === 'doc-choose') { const id = e.target.closest('[data-exec]').dataset.exec; playVideo(id); return projectDoc(id); }
  if (act === 'doc-video') return view.projection && playVideo(view.projection.executionId);
  if (act === 'doc-off') return unproject();
  if (act === 'doc-read') return openReader();
  if (act === 'doc-look') return faceScreenIfInForum();
  if (act === 'pg-prev' || act === 'pg-next') { const p = view.projection; if (!p) return; p.page = window.facilityForumScreen?.page(p.page + (act === 'pg-next' ? 1 : -1)) ?? p.page; return render(); }
  if (act === 'rv-cancel') { view.review = null; return render(); }
  if (act === 'rv-confirm') return view.meeting.status === 'open' ? endMeeting(view.review) : applyClosed(view.review);
  if (act === 'rv-add') { view.review.push({ new: true, text: '', kind: 'incarico', owner: '', approved: true, editing: true }); return render(); }
  if (act === 'rv-edit') { const r = view.review[Number(e.target.closest('[data-i]').dataset.i)]; r.editing = !r.editing; return render(); }
  if (act === 'remove-decision') {
    try { const r = await api(`/api/meetings/${view.meeting.id}/decisions/${e.target.closest('[data-id]').dataset.id}/remove`, {}); view.meeting.decisions = r.decisions; } catch (error) { alertIn(error.message); }
    return render();
  }
}
async function onSubmit(e) {
  e.preventDefault();
  const form = e.target, kind = form.dataset.form;
  if (busy.on) return;
  if (kind === 'setup') {
    const topic = form.topic.value.trim(), codes = [...form.querySelectorAll('input[name=p]:checked')].map(i => i.value);
    if (!topic || !codes.length) { form.querySelector('.team-setup__note').textContent = 'Scrivi l\'argomento e scegli almeno una persona.'; return; }
    if (codes.length > 8) { form.querySelector('.team-setup__note').textContent = 'Massimo 8 persone.'; return; }
    return startMeeting(topic, codes);
  }
  const area = form.querySelector('textarea'), text = area.value.trim(); if (!text) return;
  area.value = '';
  if (kind === 'talk') {
    view.messages.push({ from: 'boss', text }); busy.on = true; render();
    try {
      const r = await api(`/api/team/${view.code}/messages`, { text }); view.messages.push({ from: view.code, text: r.reply }); team()?.speak(view.code, Math.min(10, 2 + r.reply.length / 20));
      for (const d of r.added ?? []) view.messages.push({ from: 'SECRETARY', note: true, text: `📝 Annotato: ${d.text}` });
      view.colloquio = r.colloquioId; view.pending = r.pending ?? [];
    }
    catch (error) { view.messages.push({ from: view.code, text: error.message, error: true }); }
    busy.on = false; return render();
  }
  if (kind === 'meeting') {
    // il Boss parla: nessuno risponde subito, può scrivere altri messaggi; le mani si abbassano finché non ha finito
    const m = view.meeting, entry = { from: 'BOSS', text };
    m.transcript.push(entry); m.hands = []; m.unheard = (m.unheard ?? 0) + 1; view.nobody = false; render();
    try { const r = await api(`/api/meetings/${m.id}/say`, { text }); m.unheard = r.unheard; }
    catch (error) { m.transcript.splice(m.transcript.indexOf(entry), 1); m.unheard = Math.max(0, m.unheard - 1); area.value = text; alertIn(error.message); }
    return render();
  }
}
// crea la riunione e chiama i partecipanti nel Forum (dal modulo o con un tocco dalla proposta di Claudia)
async function startMeeting(topic, codes) {
  busy.on = true; render();
  try {
    const meeting = await api('/api/meetings', { topic, participants: codes });
    team()?.gather(codes);
    view = { kind: 'meeting', meeting, video: false };
    presence(true);
    window.dispatchEvent(new CustomEvent('facility-meetings-changed'));
    window.facilityForumScreen?.show(screenState());
  } catch (error) { alertIn(error.message); }
  busy.on = false; render(); updatePill();
}
const liveMeeting = id => (view?.kind === 'meeting' && view.meeting.id === id ? view.meeting : null);
// «Ho finito»: la squadra ascolta; chi ha qualcosa di utile alza la mano
async function askHands() {
  const id = view.meeting.id; view.asking = true; view.nobody = false; render();
  try {
    const r = await api(`/api/meetings/${id}/hands`, {});
    const m = liveMeeting(id);
    if (m) { Object.assign(m, { hands: r.hands ?? [], unheard: r.unheard ?? 0, keyPoints: r.keyPoints ?? m.keyPoints }); if (r.decisions) m.decisions = r.decisions; view.nobody = !m.hands.length && !m.unheard; }
    if (m && !view.video) window.facilityForumScreen?.show(screenState());
  } catch (error) { alertIn(error.message); }
  if (view) view.asking = false;
  render();
}
// il Boss dà la parola: parla una persona sola, le altre mani restano alzate
async function giveFloor(code) {
  const id = view.meeting.id;
  try {
    const r = await api(`/api/meetings/${id}/floor`, { code });
    const m = liveMeeting(id); if (!m) return;
    m.hands = r.hands ?? [];
    m.transcript.push({ from: r.turn.code, name: r.turn.name, text: r.turn.text });
    team()?.speak(r.turn.code, Math.min(8, 1.5 + r.turn.text.length / 22));
    view.speaking = r.turn.code;
    if (!view.video) window.facilityForumScreen?.show({ ...screenState(), speaking: r.turn.code });
    render(); await pause(Math.min(2600, 700 + r.turn.text.length * 12));
    if (view?.speaking === r.turn.code) view.speaking = null;
    if (liveMeeting(id) && !view.video) window.facilityForumScreen?.show(screenState());
  } catch (error) { alertIn(error.message); }
  render();
}
const screenState = () => ({ topic: view.meeting.topic, participants: view.meeting.participants, keyPoints: view.meeting.keyPoints, closed: view.meeting.status === 'closed' });
async function endMeeting(review) {
  busy.on = true; render();
  view.review = null;
  try { view.meeting = await api(`/api/meetings/${view.meeting.id}/close`, { decisions: (review ?? []).map(r => ({ id: r.id, new: !!r.new, approved: r.approved, text: r.text, kind: r.kind, owner: r.owner || null })) }); view.video = false; window.facilityForumScreen?.show(screenState()); team()?.dismissAll('meeting'); presence(false); window.dispatchEvent(new CustomEvent('facility-meetings-changed')); updatePill(); }
  catch (error) { alertIn(error.message); }
  busy.on = false; render();
}
// in sala, dietro i partecipanti e di fronte al maxischermo (il tavolo in mezzo)
function gotoForum() {
  const walk = window.facilityCampus?.walk; if (!walk) return;
  document.querySelector('[data-view="hq"]')?.click();
  setTimeout(() => { if (!walk.active) walk.enter(); walk.place(-8, 0.8, 0, .3, 4.4); }, 350);
}
// guarda il maxischermo da vicino: entra nel campus se serve e lascia libero lo spazio della finestra laterale
function faceScreenIfInForum() {
  const walk = window.facilityCampus?.walk, frame = window.facilityForumScreen?.frame;
  if (!walk || !frame) return;
  const go = () => { const w = panel && !panel.hidden ? panel.getBoundingClientRect().width + 36 : 0; walk.viewScreen(frame, { panelPx: w }); };
  if (walk.active && walk.snapshot().room === 'FORUM') return go();
  document.querySelector('[data-view="hq"]')?.click();
  setTimeout(() => { if (!walk.active) walk.enter(); walk.place(-8, 0.8, 0, .3, 4.4); setTimeout(go, 150); }, 350);
}
// i partecipanti di una riunione aperta tornano al tavolo (anche dopo aver ricaricato la pagina)
// Claudia è sempre presente: durante una riunione aperta sta nel Forum, poi torna nell'Ufficio Boss
const presence = open => window.dispatchEvent(new CustomEvent('facility-meeting-presence', { detail: { open } }));
function ensureGathered(m) {
  if (!m || m.status !== 'open') return;
  presence(true);
  const go = () => { if (team()?.findPath) team().gather(m.participants.map(p => p.code)); else setTimeout(go, 1500); };
  go();
}
function alertIn(message) { const list = panel?.querySelector('.claudia-chat__list, .team-setup__note'); if (list) list.insertAdjacentHTML('beforeend', `<div class="claudia-msg claudia-msg--claudia claudia-msg--error">${esc(message)}</div>`); }

// ---------- API pubblica ----------
async function loadTalk(code) {
  try {
    const c = await api(`/api/team/${code}/current`);
    if (view?.kind !== 'talk' || view.code !== code || view.messages.length) return;
    view.messages = (c.transcript ?? []).map(t => ({ from: t.from === 'BOSS' ? 'boss' : t.from, text: t.text }));
    view.colloquio = c.id; view.pending = c.pending ?? [];
    render();
  } catch { /* senza accesso da Boss il colloquio parte vuoto */ }
}
window.facilityTeamTalk = {
  /** Apre il colloquio con un dipendente (senza spostarlo). */
  open(code) { if (!view || view.kind !== 'talk' || view.code !== code) { view = { kind: 'talk', code, messages: [] }; loadTalk(code); } show(); },
  /** Convoca nell'Ufficio Boss e apre il colloquio. */
  summon(code) { const r = team()?.summon(code) ?? { ok: true }; view = { kind: 'talk', code, messages: r.ok ? [] : [{ from: code, text: r.reason, error: true }] }; if (r.ok) loadTalk(code); show(); return r; },
  newMeeting() { view = { kind: 'setup' }; show(); },
  /** Convocazione diretta (proposta di Claudia): la riunione parte subito con queste persone, senza riscriverne i nomi. */
  convene(codes, topic) {
    if (view?.kind === 'meeting' && view.meeting.status === 'open') { show(); alertIn('C\'è già una riunione in corso: chiudila prima di convocarne un\'altra.'); return; }
    view = { kind: 'setup' }; show();
    return startMeeting(String(topic ?? '').trim() || 'Riunione convocata da Claudia', [...new Set(codes ?? [])].slice(0, 8));
  },
  async openMeeting(id) { try { view = keepMeetingView(view, await api(`/api/meetings/${id}`)); show(); restoreProjection(view.meeting); ensureGathered(view.meeting); } catch (e) { view = { kind: 'setup' }; show(); alertIn(e.message); } },
  close, get isOpen() { return !!panel && !panel.hidden; },
  get hasActiveMeeting() { return view?.kind === 'meeting' && view.meeting.status === 'open'; },
  resume() { if (view) { show(); if (view.kind === 'meeting') ensureGathered(view.meeting); } },
};
window.addEventListener('team-arrived', () => { if (panel && !panel.hidden && view?.kind === 'talk') render(); });

(async () => {
  let id = null; try { id = localStorage.getItem(ACTIVE); } catch { }
  if (!id) return;
  try { const m = await api(`/api/meetings/${id}`); if (m.status === 'open' && !view) { view = { kind: 'meeting', meeting: m, video: false }; ensurePanel(); updatePill(); setTimeout(() => restoreProjection(m), 4000); ensureGathered(m); } else if (m.status !== 'open') localStorage.removeItem(ACTIVE); } catch { }
})();
