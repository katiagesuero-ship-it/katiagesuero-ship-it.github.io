// Pannello «Al lavoro adesso» del Campus 3D: chi lavora e su cosa, il flusso degli incarichi e quando serve il Boss.
// Le funzioni pure (workBoard, workBoardHtml) non toccano il DOM: sono verificate in test/campus-work-board.test.js.
// Solo lettura: legge i dati che la pagina ha già caricato (window.facilityStaff / window.facilityTasks), non avvia agenti né incarichi.

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// stati del dipendente che contano come «sta lavorando», con la frase breve mostrata al Boss
const WORKING = {
  executing_real: 'sta lavorando', moving_to_workstation: 'va alla postazione', awaiting_start: 'pronto a partire',
  assigned: 'ha un incarico', review: 'ricontrolla il lavoro', meeting: 'in riunione', awaiting_information: 'aspetta informazioni'
};
const DONE = new Set(['completed', 'cancelled', 'archived']);
// tappe del flusso, nell'ordine in cui il lavoro le attraversa
export const FLOW_STEPS = [
  { key: 'todo', label: 'Da fare' }, { key: 'doing', label: 'In lavoro' }, { key: 'boss', label: 'Tocca al Boss' },
  { key: 'blocked', label: 'Bloccati' }, { key: 'done', label: 'Fatti' }
];

const waitsBoss = t => (t.workflow_stage === 'boss_approval' && !t.boss_decision) || t.status === 'review';
function flowStep(t) {
  if (t.status === 'cancelled') return null;
  if (t.status === 'completed' || t.status === 'approved') return 'done';
  if (t.status === 'blocked') return 'blocked';
  if (waitsBoss(t)) return 'boss';
  if (t.status === 'active') return 'doing';
  return 'todo';
}
const RANK = { executing_real: 0, moving_to_workstation: 1, awaiting_start: 2, review: 3, assigned: 4, meeting: 5, awaiting_information: 6 };

/** Riassume staff e incarichi in tre parti: chi lavora (e su cosa), il flusso, cosa aspetta il Boss. */
export function workBoard(staff = [], tasks = []) {
  const openTask = code => {
    const own = (tasks ?? []).filter(t => t.owner_code === code && !DONE.has(t.status));
    return own.find(t => t.status === 'active') ?? own.find(t => t.status === 'review') ?? own[0] ?? null;
  };
  const working = (staff ?? []).filter(e => WORKING[e.status])
    .sort((a, b) => RANK[a.status] - RANK[b.status] || String(a.name).localeCompare(String(b.name), 'it'))
    .map(e => { const t = openTask(e.code); return { code: e.code, name: e.name, role: e.role ?? '', state: WORKING[e.status], real: e.status === 'executing_real', task: t?.title ?? null, project: t?.project ?? null }; });

  const flow = Object.fromEntries(FLOW_STEPS.map(s => [s.key, 0]));
  for (const t of tasks ?? []) { const step = flowStep(t); if (step) flow[step]++; }

  const boss = [];
  for (const e of staff ?? []) {
    const n = Number(e.boss_attention) || 0;
    if (n > 0) boss.push({ code: e.code, name: e.name, text: n === 1 ? 'una cosa da decidere' : `${n} cose da decidere` });
    else if (e.status === 'awaiting_approval' || e.status === 'error_blocked')
      boss.push({ code: e.code, name: e.name, text: e.status === 'error_blocked' ? 'è bloccato: serve il tuo aiuto' : 'aspetta la tua approvazione' });
  }
  const named = new Set(boss.map(b => b.code));
  for (const t of tasks ?? []) if (flowStep(t) === 'boss' && t.owner_code && !named.has(t.owner_code)) {
    named.add(t.owner_code);
    boss.push({ code: t.owner_code, name: t.owner ?? t.owner_code, text: `aspetta la tua decisione su «${t.title}»` });
  }
  return { working, flow, boss };
}

/** HTML del pannello. Testi protetti; ogni persona ha il pulsante per trovarla nel campus. */
export function workBoardHtml(board, { open = true } = {}) {
  const { working = [], flow = {}, boss = [] } = board ?? {};
  const bossHtml = boss.length
    ? `<div class="work-board__boss" role="status"><b>Serve il Boss · ${boss.length}</b><ul>${boss.map(b =>
      `<li><button type="button" data-board-locate="${esc(b.code)}" title="Mostra nel campus">${esc(b.name)}</button> ${esc(b.text)}</li>`).join('')}</ul>
      <button type="button" class="work-board__bell" data-board-bell>Apri le notifiche</button></div>`
    : '<p class="work-board__calm">Per ora non serve il tuo intervento.</p>';
  const workingHtml = working.length
    ? `<ul class="work-board__people">${working.map(w => `<li class="${w.real ? 'is-real' : ''}">
      <button type="button" data-board-locate="${esc(w.code)}" title="Mostra ${esc(w.name)} nel campus"><b>${esc(w.name)}</b> <small>${esc(w.state)}</small></button>
      ${w.task ? `<span class="work-board__task">${esc(w.task)}${w.project ? ` · <i>${esc(w.project)}</i>` : ''}</span>` : ''}</li>`).join('')}</ul>`
    : '<p class="work-board__calm">Nessuno sta lavorando in questo momento.</p>';
  const flowHtml = `<ol class="work-board__flow" aria-label="Flusso del lavoro">${FLOW_STEPS.map(s =>
    `<li class="step-${s.key}${flow[s.key] ? '' : ' is-empty'}"><b>${flow[s.key] ?? 0}</b><small>${s.label}</small></li>`).join('')}</ol>`;
  return `<details class="work-board" id="work-board"${open ? ' open' : ''}><summary>Al lavoro adesso <span>${working.length}</span>${boss.length ? `<em>${boss.length}</em>` : ''}</summary>
    ${bossHtml}<h3>Chi lavora e su cosa</h3>${workingHtml}<h3>Il flusso del lavoro</h3>${flowHtml}</details>`;
}

/** Monta il pannello nel Campus 3D e lo aggiorna ogni pochi secondi con i dati già presenti nella pagina. */
export function initCampusWorkBoard({ host = document.getElementById('hq'), every = 4000 } = {}) {
  if (!host || host.querySelector('#work-board')) return null;
  const slot = document.createElement('div');
  slot.className = 'work-board-slot';
  host.append(slot);
  let last = '';
  const render = () => {
    const wasOpen = slot.querySelector('#work-board')?.open ?? !matchMedia('(max-width:850px)').matches;
    const html = workBoardHtml(workBoard(window.facilityStaff ?? [], window.facilityTasks ?? []), { open: wasOpen });
    if (html !== last) { last = html; slot.innerHTML = html; }
  };
  slot.addEventListener('click', event => {
    const locate = event.target.closest('[data-board-locate]');
    if (locate) { window.facilityCampus?.focusEmployee?.(locate.dataset.boardLocate); window.facilityOpenEmployeePanel?.(locate.dataset.boardLocate); return; }
    if (event.target.closest('[data-board-bell]')) document.getElementById('notification-bell')?.click();
  });
  slot.addEventListener('toggle', () => { last = ''; }, true);
  slot.addEventListener('wheel', event => event.stopPropagation(), { passive: true });
  render();
  const timer = setInterval(() => { if (!document.hidden) render(); }, every);
  return { render, stop: () => clearInterval(timer) };
}
