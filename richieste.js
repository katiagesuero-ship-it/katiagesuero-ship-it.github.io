// «Le mie richieste»: elenco unico delle richieste del Boss con lo stato di ognuna; ▲ ▼ cambiano l'ordine delle code.
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KIND = { incarico: 'Incarico', sviluppo: 'Modifica all’app', modifiche: 'Correzioni a una consegna' };
const day = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
let busy = false;

function card(x, { movable, first, last }) {
  const meta = [x.source, x.where && x.where !== x.source ? x.where : '', KIND[x.kind], x.owner ? `a ${x.owner}` : '', day(x.createdAt)].filter(Boolean).map(esc).join(' · ');
  return `<li class="request state-${esc(x.state.replace(/\s/g, '-'))}" data-key="${esc(x.key)}">
    ${movable ? `<span class="request-place" aria-label="Posizione ${x.position}">${x.position}</span>` : ''}
    <div class="request-body"><span class="request-state">${esc(x.stateLabel)}</span><p class="request-text">${esc(x.text)}</p><p class="request-meta">${meta}</p>${x.reason ? `<p class="request-reason">${esc(x.reason)}</p>` : ''}</div>
    ${movable ? `<div class="request-move"><button type="button" data-move="up" aria-label="Sposta su" title="Sposta su" ${first ? 'disabled' : ''}>▲</button><button type="button" data-move="down" aria-label="Sposta giù" title="Sposta giù" ${last ? 'disabled' : ''}>▼</button></div>` : ''}
  </li>`;
}

function render(data) {
  $('#requests-error').hidden = true;
  const c = data.counts ?? {};
  $('#requests-counts').innerHTML = [['da approvare', 'da approvare'], ['in coda', 'in coda'], ['in lavoro', 'in lavoro'], ['pronta', 'pronte'], ['fatta', 'fatte']]
    .map(([k, label]) => `<span class="count state-${k.replace(/\s/g, '-')}"><b>${c[k] ?? 0}</b> ${label}</span>`).join('');
  const active = data.active ?? [];
  $('#requests-active').innerHTML = active.length ? active.map((x, i) => card(x, { movable: true, first: i === 0, last: i === active.length - 1 })).join('')
    : '<li class="request empty"><p class="request-text">Nessuna richiesta aperta. Quando chiedi qualcosa in riunione, in colloquio o a Claudia, la trovi qui.</p></li>';
  const done = data.done ?? [];
  $('#requests-done').innerHTML = done.length ? done.map(x => card(x, { movable: false })).join('') : '<li class="request empty"><p class="request-text">Ancora niente.</p></li>';
}

function showError(message) { const box = $('#requests-error'); box.hidden = false; box.innerHTML = message; }

async function load() {
  try {
    const r = await fetch('/api/my-requests', { cache: 'no-store' });
    if (r.status === 401) return showError('Per vedere le tue richieste entra prima nel tuo ufficio: <a href="/mobile.html">accedi da Direzione Rapida</a>.');
    const body = await r.json();
    if (!r.ok) throw new Error(body.error ?? 'Elenco non disponibile');
    render(body);
  } catch (e) { showError(esc(e.message)); }
}

$('#requests-active').addEventListener('click', async event => {
  const button = event.target.closest('button[data-move]');
  if (!button || busy) return;
  const key = button.closest('[data-key]').dataset.key, direction = button.dataset.move;
  busy = true;
  try {
    const r = await fetch('/api/my-requests/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, direction }) });
    const body = await r.json();
    if (!r.ok) throw new Error(body.error ?? 'Spostamento non riuscito');
    render(body);
    document.querySelector(`[data-key="${CSS.escape(key)}"] button[data-move="${direction}"]:not([disabled])`)?.focus();
  } catch (e) { showError(esc(e.message)); }
  finally { busy = false; }
});

load();
setInterval(() => { if (!busy && document.visibilityState === 'visible') load(); }, 20000);
