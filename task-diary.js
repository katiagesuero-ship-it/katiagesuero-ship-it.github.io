// Diario dei compiti: una sola regola per dire «a che punto è» un incarico.
// La usano sia la bacheca «Lavori» della Plancia sia il diario nel PC del Boss,
// così i due leggono gli stessi dati (/api/dashboard → tasks) e non possono dire cose diverse.
// Modulo puro: niente DOM, si prova con node --test.

export const PHASES = [
  { id: 'planned', label: 'Pianificato', tint: 'yellow' },
  { id: 'doing', label: 'In corso', tint: 'blue' },
  { id: 'review', label: 'In revisione', tint: 'coral' },
  { id: 'done', label: 'Fatto', tint: 'mint' },
];
const DOING = ['running', 'in_progress', 'executing_real', 'queued', 'revision_requested'];
const REVIEW = ['review', 'awaiting_approval', 'delivered'];
const DONE = ['completed', 'approved'];

export function taskPhase(status) {
  if (DOING.includes(status)) return 'doing';
  if (REVIEW.includes(status)) return 'review';
  if (DONE.includes(status)) return 'done';
  return 'planned';
}

// cosa serve dal Boss su quel compito (null = niente, guarda soltanto)
export function bossAction(task) {
  const phase = taskPhase(task.status);
  if (phase === 'review') return 'approve';
  if (phase === 'planned' && Number(task.requires_boss_approval) && !['blocked', 'error_blocked', 'suspended'].includes(task.status)) return 'authorize';
  if (['blocked', 'error_blocked'].includes(task.status)) return 'unblock';
  return null;
}

// raggruppa i compiti nelle quattro fasi, nell'ordine utile al Boss: prima ciò che tocca a lui
export function buildDiary(tasks = []) {
  const groups = Object.fromEntries(PHASES.map(p => [p.id, []]));
  for (const t of tasks) {
    groups[taskPhase(t.status)].push({
      code: t.code, title: t.title, project: t.project_code,
      owner: t.owner ?? null, ownerCode: t.owner_code ?? null,
      phase: taskPhase(t.status), status: t.status, action: bossAction(t),
    });
  }
  for (const list of Object.values(groups)) list.sort((a, b) => Number(!a.action) - Number(!b.action));
  const counts = Object.fromEntries(PHASES.map(p => [p.id, groups[p.id].length]));
  const toDo = Object.values(groups).flat().filter(x => x.action).length;
  return { phases: PHASES.map(p => ({ ...p, items: groups[p.id] })), counts, total: tasks.length, toDo };
}

// «Ti aspettano» sulla scrivania: le stesse cose della Plancia e della campanella, ognuna con il suo pulsante sul posto.
// open: 'task' = scheda del lavoro (sopra il PC) · 'bell' = campanella (richieste ufficiali, modifiche all'app)
export function waitingItems(tasks = [], inbox = null) {
  const items = [];
  for (const x of inbox?.decide ?? []) {
    if (x.kind === 'approval_request') items.push({ kind: 'Richiesta di approvazione', title: x.request?.title ?? 'Decisioni da approvare', open: 'bell', label: '✅ Rivedi e approva' });
    else if (x.dev) items.push({ kind: 'Modifica all\'app', title: x.heading ?? x.title, open: 'bell', label: '🔔 Apri' });
  }
  for (const x of inbox?.alerts ?? []) items.push({ kind: 'Fermo per un errore', title: x.taskTitle ?? x.title, open: x.taskCode ? 'task' : 'bell', code: x.taskCode, label: '🔧 Sblocca' });
  for (const t of tasks) if (taskPhase(t.status) === 'review') items.push({ kind: 'Consegna', title: t.title, who: t.owner, open: 'task', code: t.code, label: '▶ Rivedi e approva' });
  const toAuthorize = tasks.filter(t => bossAction(t) === 'authorize').length;
  return { items, toAuthorize };
}

const ACTION = { authorize: '✅ Autorizza', approve: '▶ Rivedi e approva', unblock: '🔧 Sblocca' };
const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// HTML compatto del diario: una riga per compito (cosa · a chi · a che punto), un pulsante se serve il Boss
export function diaryHtml(diary, { face = () => '', only = 'all' } = {}) {
  const tabs = `<nav class="pc-diary__tabs">${[{ id: 'all', label: 'Tutti', n: diary.total }, ...diary.phases.map(p => ({ id: p.id, label: p.label, n: p.items.length }))]
    .map(t => `<button type="button" data-diary-tab="${t.id}" class="${only === t.id ? 'active' : ''}">${t.label} <em>${t.n}</em></button>`).join('')}</nav>`;
  const phases = diary.phases.filter(p => only === 'all' || p.id === only);
  const body = phases.map(p => `<section class="pc-diary__phase pc-diary__phase--${p.tint}"><h3>${p.label} <em>${p.items.length}</em></h3>
    ${p.items.length ? `<ol>${p.items.map(x => `<li><button type="button" class="pc-diary__row" data-task="${escape(x.code)}" title="Apri la scheda">
      <b>${escape(x.title)}</b><span class="pc-diary__who">${x.ownerCode ? face(x.ownerCode) : ''}${escape(x.owner ?? 'Da assegnare')}</span>
      <span class="pc-diary__state pc-diary__state--${p.tint}">${p.label}</span>${x.action ? `<span class="pc-diary__act">${ACTION[x.action]}</span>` : ''}</button></li>`).join('')}</ol>`
      : '<p class="pc-muted">Niente qui.</p>'}</section>`).join('');
  const intro = diary.total
    ? `<p class="pc-diary__intro"><b>${diary.total}</b> compiti assegnati · ${diary.phases.map(p => `${p.label.toLowerCase()} <b>${p.items.length}</b>`).join(' · ')}${diary.toDo ? ` · <b class="pc-diary__hot">${diary.toDo} aspettano te</b>` : ''}</p>`
    : '<p class="pc-diary__intro">Nessun compito assegnato per ora.</p>';
  return `<div class="pc-diary">${intro}${tabs}${body}</div>`;
}
