// PC del Boss: desktop FacilITy con widget (oggi, chi è in ufficio, riunioni) e app
// (Claudia, Diario, Convoca, Riunione, Direzione Rapida, Plancia, Browser). Si accende da seduti con E.
// Dalla scrivania si fa tutto senza cambiare pagina: «Ti aspettano» e il Diario aprono la scheda del lavoro
// (Autorizza e avvia, video, sblocca) sopra il PC; le richieste di approvazione si aprono nella campanella.
import { portrait } from './chibi-portraits.js';
import { openWorkSheet } from './work-sheet.js';
import { buildDiary, diaryHtml, waitingItems } from './task-diary.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const face = code => { const s = portrait(code); return s ? `<img src="${s}" alt="">` : '<span class="pc-noface"></span>'; };
const APPS = [
  { id: 'claudia', icon: '💬', name: 'Claudia', tint: 'coral' },
  { id: 'diario', icon: '📒', name: 'Diario', tint: 'mint' },
  { id: 'summon', icon: '📣', name: 'Convoca', tint: 'yellow' },
  { id: 'meeting', icon: '🗓', name: 'Riunione', tint: 'violet' },
  { id: 'direzione', icon: '🧭', name: 'Direzione Rapida', tint: 'blue' },
  { id: 'plancia', icon: '📊', name: 'Plancia', tint: 'mint' },
  { id: 'browser', icon: '🌐', name: 'Browser', tint: 'blue' },
];

export function createBossPc(view, { onStand, onOff, visitors = () => [] }) {
  const el = document.createElement('div');
  el.className = 'boss-pc'; el.hidden = true;
  el.innerHTML = `
    <div class="boss-pc__monitor" role="dialog" aria-label="PC del Boss">
      <div class="boss-pc__screen">
        <header class="pc-bar"><span class="pc-brand">Facil<b>IT</b>y</span><span class="pc-date" data-date></span><time data-clock></time>
          <button type="button" data-pc="off" title="Spegni il PC e resta seduto">Spegni <kbd>Esc</kbd></button><button type="button" data-pc="stand" class="pc-stand">Alzati</button></header>
        <div class="pc-home" data-home>
          <section class="pc-widgets">
            <article class="pc-hello"><h1 data-hello></h1><p data-today>Carico la situazione…</p></article>
            <article class="pc-card pc-waiting"><h2>Ti aspettano</h2><div data-waiting><p class="pc-muted">—</p></div></article>
            <article class="pc-card"><h2>In ufficio con te</h2><div class="pc-visitors" data-visitors></div></article>
            <article class="pc-card"><h2>Riunioni</h2><div data-meetings><p class="pc-muted">—</p></div></article>
          </section>
          <section class="pc-apps">${APPS.map(a => `<button type="button" class="pc-app pc-app--${a.tint}" data-app="${a.id}"><span>${a.icon}</span><b>${a.name}</b></button>`).join('')}</section>
        </div>
        <section class="pc-window" data-window hidden><header><button type="button" data-pc="home">← Desktop</button><b data-window-title></b></header><div class="pc-window__body" data-window-body></div></section>
      </div>
      <div class="boss-pc__stand-foot"></div>
    </div>`;
  view.append(el);
  const $ = s => el.querySelector(s);
  let frame = null;

  function tick() {
    const now = new Date();
    $('[data-clock]').textContent = now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    $('[data-date]').textContent = now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  setInterval(() => { if (!el.hidden) tick(); }, 15000);

  async function refresh() {
    tick();
    const h = new Date().getHours();
    $('[data-hello]').textContent = `${h < 12 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'}, Boss`;
    renderVisitors();
    let tasks = [];
    try {
      const d = await fetch('/api/dashboard').then(r => r.json());
      tasks = d.tasks ?? [];
      const { counts } = buildDiary(tasks);
      $('[data-today]').innerHTML = `<b>${counts.planned}</b> pianificati · <b>${counts.doing}</b> in corso · <b>${counts.review}</b> in revisione · <b>${counts.done}</b> fatti`;
    } catch { $('[data-today]').textContent = 'Situazione non disponibile.'; }
    let inbox = null;
    try { const r = await fetch('/api/notifications/inbox'); inbox = r.ok ? await r.json() : null; } catch { }
    renderWaiting(waitingItems(tasks, inbox));
    try {
      const r = await fetch('/api/meetings'); const list = r.ok ? await r.json() : [];
      $('[data-meetings]').innerHTML = list.length ? list.slice(0, 2).map(m => `<button type="button" class="pc-meeting" data-meeting="${esc(m.id)}"><b>${esc(m.topic)}</b><small>${m.status === 'open' ? 'in corso' : 'conclusa'} · ${m.participants.map(p => esc(p.name)).join(', ')}</small></button>`).join('')
        : '<p class="pc-muted">Nessuna riunione ancora.</p>';
    } catch { }
  }
  function renderVisitors() {
    const list = visitors();
    $('[data-visitors]').innerHTML = [`<button type="button" class="pc-visitor" data-talk="SECRETARY">${face('SECRETARY')}<span><b>Claudia</b><small>Segretaria</small></span></button>`,
      ...list.map(v => `<button type="button" class="pc-visitor" data-talk="${esc(v.code)}">${face(v.code)}<span><b>${esc(v.name)}</b><small>${v.arrived ? 'è qui' : 'sta arrivando'}</small></span></button>`)].join('')
      + (list.length ? '' : '<p class="pc-muted">Usa «Convoca» per chiamare qualcuno.</p>');
  }
  function renderWaiting({ items, toAuthorize }) {
    const rows = items.slice(0, 4).map(x => `<div class="pc-wait"><span><small>${esc(x.kind)}${x.who ? ` · ${esc(x.who)}` : ''}</small><b>${esc(x.title)}</b></span>
      <button type="button" ${x.open === 'task' ? `data-task="${esc(x.code)}"` : 'data-pc="bell"'}>${esc(x.label)}</button></div>`).join('');
    const more = items.length > 4 ? `<p class="pc-muted">e altre ${items.length - 4}: le trovi nel Diario e nella campanella.</p>` : '';
    const auth = toAuthorize ? `<div class="pc-wait"><span><small>Autorizzazioni</small><b>${toAuthorize} ${toAuthorize === 1 ? 'compito parte' : 'compiti partono'} solo col tuo ok</b></span><button type="button" data-app="diario" data-diary-only="planned">✅ Scegli</button></div>` : '';
    $('[data-waiting]').innerHTML = rows + more + auth || '<p class="pc-muted">Tutto in pari: nessuna decisione in sospeso.</p>';
  }
  let diaryTab = 'all', diaryOpen = false;
  async function openDiary(tab = diaryTab) {
    diaryTab = tab; diaryOpen = true;
    const body = openWindow('Diario dei compiti', '<p class="pc-muted pc-pad">Carico il diario…</p>');
    try {
      const d = await fetch('/api/dashboard').then(r => r.json());
      if (diaryOpen) body.innerHTML = diaryHtml(buildDiary(d.tasks ?? []), { face, only: diaryTab });
    } catch { body.innerHTML = '<p class="pc-muted pc-pad">Diario non disponibile in questo momento.</p>'; }
  }
  // dopo un'autorizzazione o un'approvazione dalla scheda, il diario e «Ti aspettano» si aggiornano da soli
  window.addEventListener('facility-verbale-changed', () => { if (el.hidden) return; if (diaryOpen) openDiary(); else if (!$('[data-home]').hidden) refresh(); });
  function openWindow(title, html) {
    $('[data-home]').hidden = true; const w = $('[data-window]'); w.hidden = false;
    $('[data-window-title]').textContent = title; $('[data-window-body]').innerHTML = html;
    return $('[data-window-body]');
  }
  function home() { diaryOpen = false; $('[data-window]').hidden = true; $('[data-home]').hidden = false; refresh(); }

  function openApp(id, opts = {}) {
    if (id === 'claudia') return window.facilityClaudia?.open();
    if (id === 'diario') return openDiary(opts.only ?? 'all');
    diaryOpen = false;
    // se c'è già una riunione aperta la riprende, altrimenti ne prepara una nuova
    if (id === 'meeting') return window.facilityTeamTalk?.hasActiveMeeting ? window.facilityTeamTalk.resume() : window.facilityTeamTalk?.newMeeting();
    if (id === 'summon') {
      const staff = window.facilityStaff ?? [];
      openWindow('Chi vuoi convocare?', `<div class="pc-people">${staff.map(e => `<button type="button" class="pc-person" data-summon="${esc(e.code)}">${face(e.code)}<b>${esc(e.name)}</b><small>${esc(e.role)}</small></button>`).join('')}</div>`);
      return;
    }
    if (id === 'direzione') {
      const body = openWindow('Direzione Rapida', '');
      frame ??= Object.assign(document.createElement('iframe'), { title: 'Direzione Rapida', src: '/mobile.html' });
      frame.setAttribute('allow', 'publickey-credentials-get; publickey-credentials-create');
      body.append(frame); return;
    }
    if (id === 'browser') {
      const body = openWindow('Browser', `<div class="pc-browser"><p>I siti esterni si aprono in una scheda vera del tuo browser: molti non si lasciano mostrare dentro altre pagine.</p><form><input type="url" placeholder="https://…" required aria-label="Indirizzo"><button type="submit">Apri</button></form></div>`);
      body.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const u = e.target.querySelector('input').value.trim(); if (/^https?:\/\//i.test(u)) window.open(u, '_blank', 'noopener'); });
      setTimeout(() => body.querySelector('input')?.focus(), 30); return;
    }
    if (id === 'plancia') { onStand?.({ toDashboard: true }); }
  }

  el.addEventListener('click', e => {
    const pc = e.target.closest('[data-pc]')?.dataset.pc;
    if (pc === 'off') return onOff?.();
    if (pc === 'stand') return onStand?.();
    if (pc === 'home') return home();
    if (pc === 'bell') return window.facilityNotifications?.open();
    const tab = e.target.closest('[data-diary-tab]')?.dataset.diaryTab; if (tab) return openDiary(tab);
    const task = e.target.closest('[data-task]')?.dataset.task; if (task) return openWorkSheet(task);
    const appBtn = e.target.closest('[data-app]'); if (appBtn) return openApp(appBtn.dataset.app, { only: appBtn.dataset.diaryOnly });
    const talk = e.target.closest('[data-talk]')?.dataset.talk;
    if (talk) return talk === 'SECRETARY' ? window.facilityClaudia?.open() : window.facilityTeamTalk?.open(talk);
    const summon = e.target.closest('[data-summon]')?.dataset.summon;
    if (summon) { window.facilityTeamTalk?.summon(summon); home(); return; }
    const meeting = e.target.closest('[data-meeting]')?.dataset.meeting; if (meeting) return window.facilityTeamTalk?.openMeeting(meeting);
  });
  el.addEventListener('keydown', e => { if (e.target.closest('input,textarea')) e.stopPropagation(); });

  return {
    el,
    get isOpen() { return !el.hidden; },
    open() { el.hidden = false; home(); },
    close() { el.hidden = true; },
    refreshVisitors() { if (!el.hidden) renderVisitors(); },
  };
}
