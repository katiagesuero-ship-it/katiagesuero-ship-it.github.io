// Finestre come in un vero computer: ogni finestra o pannello di FacilITy ha sempre, nello stesso
// posto (in alto a destra) e nello stesso ordine, i pulsanti ← Indietro · – Riduci · ⤢ Ingrandisci · ✕ Chiudi.
// Le finestre ridotte restano nella barra in basso («dock»): un tocco e si riaprono come le avevi lasciate.
// Il modulo non cambia il comportamento delle finestre: usa i loro comandi già esistenti (chiudi, torna al desktop…).

export const ACTIONS = [
  { act: 'back', icon: '←', label: 'Indietro' },
  { act: 'min', icon: '–', label: 'Riduci' },
  { act: 'max', icon: '⤢', label: 'Ingrandisci' },
  { act: 'close', icon: '✕', label: 'Chiudi' },
];

export function controlsHtml({ maxed = false, canMin = true } = {}) {
  return ACTIONS.map(a => {
    const label = a.act === 'max' && maxed ? 'Torna alla misura normale' : a.label;
    const icon = a.act === 'max' && maxed ? '⤡' : a.icon;
    const extra = a.act === 'max' ? ` aria-pressed="${maxed}"` : a.act === 'min' && !canMin ? ' disabled' : '';
    return `<button type="button" class="win-ctl__btn win-ctl__btn--${a.act}" data-win="${a.act}" title="${label}" aria-label="${label}"${extra}><span aria-hidden="true">${icon}</span></button>`;
  }).join('');
}

const click = (root, selector) => { const b = root.querySelector(selector); if (b) { b.click(); return true; } return false; };

// Le finestre dell'app. match = elemento che si mostra/nasconde; frame = il riquadro da ingrandire;
// bar = dove vanno i pulsanti (se manca, galleggiano in alto a destra del riquadro).
export const WINDOWS = [
  { id: 'claudia', name: 'Claudia', icon: '💬', match: '.claudia-chat:not(.team-chat)', bar: ':scope > header', close: '[data-act="close"]',
    hide: el => { if (window.facilityClaudia) window.facilityClaudia.close(); else el.hidden = true; },
    show: el => { if (window.facilityClaudia) window.facilityClaudia.open(); else el.hidden = false; } },
  { id: 'team', name: el => el.getAttribute('aria-label') || 'Colloquio', icon: '🗓', match: '.team-chat', bar: ':scope > header',
    back: ['[data-act="rv-cancel"]'], close: '[data-act="close"]' },
  { id: 'notifiche', name: 'Notifiche', icon: '🔔', match: '#notification-center', bar: ':scope > header', close: '[data-close-notifications]',
    show: el => { if (window.facilityNotifications) window.facilityNotifications.open(); else el.hidden = false; } },
  { id: 'lavoro', name: 'Scheda del lavoro', icon: '📋', match: '.ws', frame: '.ws__panel', bar: '.ws-head', close: '[data-ws="close"]' },
  { id: 'lettura', name: 'Documento', icon: '📄', match: '.doc-reader', frame: ':scope > article', bar: ':scope > article > header', close: '[data-reader-close]' },
  { id: 'video', name: 'Video di consegna', icon: '🎬', match: '.vo', close: '[data-vo="close"]', max: '[data-vo="full"]',
    hide: el => { if (window.facilityVideo?.state?.playing) click(el, '[data-vo="play"]'); if (document.fullscreenElement === el) document.exitFullscreen?.().catch(() => { }); el.hidden = true; } },
  { id: 'pc', name: 'PC del Boss', icon: '🖥', match: '.boss-pc', frame: '.boss-pc__monitor', bar: '.pc-bar',
    back: ['[data-window]:not([hidden]) [data-pc="home"]'], close: '[data-pc="off"]',
    // si riapre solo se il Boss è ancora seduto alla scrivania
    available: () => !!document.querySelector('.walk-seated:not([hidden])') },
];
export const PAGES = [
  { id: 'documento', match: 'body > .viewer-bar', page: true },
  { id: 'direzione', match: '.office-shell .topbar', page: true },
];

const nameOf = (cfg, el) => typeof cfg.name === 'function' ? cfg.name(el) : cfg.name;
const minimized = new Map();   // elemento -> chip nel dock
let dock = null;

function frameOf(cfg, el) { return cfg.frame ? el.querySelector(cfg.frame) : el; }

function install(cfg, el) {
  const frame = frameOf(cfg, el); if (!frame) return;
  el.dataset.win = cfg.id;
  const bar = cfg.bar ? el.querySelector(cfg.bar) : null;
  const host = bar ?? frame;
  if (host.querySelector(':scope > .win-ctl')) return;
  const ctl = document.createElement('span');
  ctl.className = bar ? 'win-ctl' : 'win-ctl win-ctl--float';
  ctl.setAttribute('role', 'group'); ctl.setAttribute('aria-label', 'Comandi della finestra');
  ctl.innerHTML = controlsHtml({ maxed: frame.classList.contains('win-max') || (cfg.max && !!document.fullscreenElement) });
  ctl.addEventListener('click', e => {
    const act = e.target.closest('[data-win]')?.dataset.win; if (!act) return;
    e.preventDefault(); e.stopPropagation();
    run(cfg, el, act);
  });
  ctl.addEventListener('keydown', e => e.stopPropagation());   // i tasti sui pulsanti non muovono il Boss nel Campus
  host.append(ctl);
  el.classList.add('win-ready');
}

function closeWindow(cfg, el) {
  if (!(cfg.close && click(el, cfg.close))) el.hidden = true;
}

export function run(cfg, el, act) {
  if (act === 'back') {
    // prima si torna alla schermata precedente della finestra (es. dal programma al desktop del PC), poi si chiude
    for (const selector of cfg.back ?? []) if (click(el, selector)) return 'back';
    closeWindow(cfg, el); return 'close';
  }
  if (act === 'close') { closeWindow(cfg, el); return 'close'; }
  if (act === 'max') {
    if (cfg.max) { click(el, cfg.max); return 'max'; }
    const frame = frameOf(cfg, el); if (!frame) return 'max';
    const on = frame.classList.toggle('win-max');
    el.classList.toggle('win-maxed', on);
    refreshButtons(el, on);
    return 'max';
  }
  if (act === 'min') { minimize(cfg, el); return 'min'; }
}

function refreshButtons(el, maxed) {
  el.querySelectorAll('.win-ctl').forEach(ctl => { ctl.innerHTML = controlsHtml({ maxed }); });
}

function ensureDock() {
  if (dock?.isConnected) return dock;
  dock = document.createElement('nav');
  dock.className = 'win-dock'; dock.hidden = true;
  dock.setAttribute('aria-label', 'Finestre ridotte');
  document.body.append(dock);
  return dock;
}

function minimize(cfg, el) {
  if (cfg.hide) cfg.hide(el); else el.hidden = true;
  if (!el.hidden) return;   // la finestra si è rifiutata di nascondersi
  ensureDock();
  minimized.get(el)?.remove();
  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'win-dock__chip';
  const name = nameOf(cfg, el);
  chip.title = `Riapri: ${name}`;
  chip.innerHTML = `<span aria-hidden="true">${cfg.icon}</span><b></b>`;
  chip.querySelector('b').textContent = name;
  chip.addEventListener('click', () => restore(cfg, el));
  dock.append(chip); dock.hidden = false;
  minimized.set(el, chip);
}

function restore(cfg, el) {
  forget(el);
  if (cfg.show) cfg.show(el); else el.hidden = false;
}

function forget(el) {
  minimized.get(el)?.remove(); minimized.delete(el);
  if (dock) dock.hidden = !dock.children.length;
}

// pagine intere (documento, Direzione Rapida aperta da sola): stessi pulsanti, adattati a una scheda del browser
function installPage(cfg, bar) {
  if (bar.querySelector(':scope > .win-ctl')) return;
  const ctl = document.createElement('span');
  ctl.className = 'win-ctl win-ctl--page';
  ctl.setAttribute('role', 'group'); ctl.setAttribute('aria-label', 'Comandi della finestra');
  const paint = () => { ctl.innerHTML = controlsHtml({ maxed: !!document.fullscreenElement, canMin: !!document.fullscreenElement }); };
  paint();
  document.addEventListener('fullscreenchange', paint);
  ctl.addEventListener('click', e => {
    const act = e.target.closest('[data-win]')?.dataset.win; if (!act) return;
    if (act === 'back') { if (history.length > 1) history.back(); else location.href = '/'; }
    if (act === 'close') { window.close(); setTimeout(() => { if (!window.closed) location.href = '/'; }, 150); }
    if (act === 'max') { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { }); else document.documentElement.requestFullscreen?.().catch(() => { }); }
    if (act === 'min' && document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
  });
  bar.append(ctl);
}

function pass() {
  for (const cfg of WINDOWS) document.querySelectorAll(cfg.match).forEach(el => install(cfg, el));
  for (const cfg of PAGES) document.querySelectorAll(cfg.match).forEach(bar => installPage(cfg, bar));
  for (const [el] of minimized) {
    const cfg = WINDOWS.find(c => c.id === el.dataset.win);
    // riaperta da un altro comando, rimossa o non più disponibile: il chip sparisce
    if (!el.isConnected || !el.hidden || (cfg?.available && !cfg.available())) forget(el);
  }
}

function start() {
  if (window.self !== window.top) return;   // dentro il PC del Boss i pulsanti li ha già la finestra del PC
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; pass(); }); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('fullscreenchange', () => document.querySelectorAll('.vo .win-ctl').forEach(ctl => { ctl.innerHTML = controlsHtml({ maxed: !!document.fullscreenElement }); }));
  pass();
}

if (typeof document !== 'undefined') {
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
}
