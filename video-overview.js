// Video di consegna: chi consegna un documento lo presenta al Boss con un breve video a scene, narrato con la sua voce.
// Il copione arriva dal server (/api/documents/:id/video); qui lo animiamo (scene, sottotitoli, voce del browser).
// Alla fine il Boss approva o propone modifiche: la decisione va a verbale (della Direzione o della riunione in corso)
// e diventa operativa solo quando il Boss la seleziona.
import { portrait, portraitLarge } from './chibi-portraits.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FEMALE = new Set(['SECRETARY', 'PM-001', 'LEG-001', 'DB-001', 'QA-001', 'UX-001', 'SKL-001', 'MKT-001', 'COM-001', 'OFF-001']);
const F_VOICE = /isabella|elsa|paola|alice|federica|lucia|bianca|carla|gianna|irene|palmira|fiamma|imelda|pierina|elena/i;
const M_VOICE = /diego|giuseppe|cosimo|benigno|calimero|gianni|lisandro|luca|rinaldo|alessio|marco/i;
const ICON = { cover: '🎬', points: '📌', numbers: '📊', steps: '🧭', quote: '💬', ask: '✋' };
const wordsOf = s => String(s ?? '').split(/\s+/).filter(Boolean).length;
const estimate = s => 700 + wordsOf(s) / 2.5 * 1000;                    // durata stimata di una frase detta a voce
const splitSentences = s => (String(s ?? '').match(/[^.!?…]+[.!?…]+["»”]?|[^.!?…]+$/g) ?? []).map(x => x.trim()).filter(Boolean);
const hasSpeech = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? data.message ?? 'Operazione non riuscita');
  return data;
}

// ---------- struttura del lettore ----------
let root, stage, sceneHost, sub, presenter, bar, segs, loading, decide, hideTimer;
function ensure() {
  if (root) return;
  root = document.createElement('div');
  root.className = 'vo'; root.hidden = true;
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Video di consegna');
  root.innerHTML = `<div class="vo__stage">
      <div class="vo__bg"><i class="vo__blob vo__blob--a"></i><i class="vo__blob vo__blob--b"></i><i class="vo__blob vo__blob--c"></i><i class="vo__blob vo__blob--d"></i></div>
      <div class="vo__brand">Facil<b>IT</b>y <span>video di consegna</span></div>
      <div class="vo__scenes"></div>
      <div class="vo__presenter"><span class="vo__face"></span><span class="vo__wave"><i></i><i></i><i></i><i></i></span><span class="vo__who"><b></b><small></small></span></div>
      <p class="vo__sub" aria-live="polite"></p>
      <div class="vo__loading" hidden></div>
      <div class="vo__decide" hidden></div>
    </div>
    <div class="vo__bar">
      <button type="button" data-vo="prev" title="Scena precedente (←)">⏮</button>
      <button type="button" data-vo="play" title="Pausa / riprendi (spazio)">⏸</button>
      <button type="button" data-vo="next" title="Scena successiva (→)">⏭</button>
      <div class="vo__segs"></div>
      <button type="button" data-vo="mute" title="Voce sì / no (M)">🔊</button>
      <button type="button" data-vo="decide" class="vo__bar-decide" title="Vai alla decisione">✋ Decidi</button>
      <button type="button" data-vo="doc" title="Apri il documento">📄</button>
      <button type="button" data-vo="full" title="Schermo intero (F)">⛶</button>
      <button type="button" data-vo="close" title="Chiudi (Esc)">✕</button>
    </div>`;
  document.body.append(root);
  stage = root.querySelector('.vo__stage'); sceneHost = root.querySelector('.vo__scenes'); sub = root.querySelector('.vo__sub');
  presenter = root.querySelector('.vo__presenter'); bar = root.querySelector('.vo__bar'); segs = root.querySelector('.vo__segs');
  loading = root.querySelector('.vo__loading'); decide = root.querySelector('.vo__decide');
  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('pointermove', wake);
  document.addEventListener('fullscreenchange', () => root.querySelector('[data-vo=full]').classList.toggle('is-on', document.fullscreenElement === root));
  // mentre il video è aperto i tasti servono al lettore, non alla camminata nel campus
  window.addEventListener('keydown', onKey, true);
  if (hasSpeech()) speechSynthesis.addEventListener?.('voiceschanged', () => { if (state && !state.voice) state.voice = pickVoice(state.video?.presenter?.code); });
}
function wake() { root.classList.add('is-awake'); clearTimeout(hideTimer); hideTimer = setTimeout(() => state?.playing && root.classList.remove('is-awake'), 2600); }

// ---------- voce ----------
function pickVoice(code) {
  if (!hasSpeech()) return null;
  const it = speechSynthesis.getVoices().filter(v => /^it([-_]|$)/i.test(v.lang));
  if (!it.length) return null;
  const female = FEMALE.has(code), mine = female ? F_VOICE : M_VOICE, other = female ? M_VOICE : F_VOICE;
  const score = v => (/natural|online|neural/i.test(v.name) ? 4 : 0) + (mine.test(v.name) ? 3 : 0) - (other.test(v.name) ? 6 : 0);
  return [...it].sort((a, b) => score(b) - score(a))[0];
}
const pitchOf = code => 0.94 + ([...String(code)].reduce((a, c) => a + c.charCodeAt(0), 0) % 13) / 100;
function silence() { if (!state) return; state.token++; clearTimeout(state.guard); if (hasSpeech()) speechSynthesis.cancel(); talking(false); }
function talking(on) { presenter?.classList.toggle('is-talking', !!on); }
function say(text, after) {
  if (!state || state.muted || !state.voice) { after?.(); return; }
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { lang: 'it-IT', voice: state.voice, rate: 1.03, pitch: pitchOf(state.video.presenter.code) });
  u.onend = u.onerror = () => { talking(false); after?.(); };
  speechSynthesis.cancel(); speechSynthesis.speak(u); talking(true);
}

// ---------- riproduzione ----------
let state = null;
function speakNext() {
  if (!state) return;
  const token = ++state.token;
  const sentence = state.sentences[state.sIdx];
  if (sentence == null) { state.speechDone = true; state.doneAt = state.elapsed; talking(false); return; }
  sub.textContent = sentence;
  if (state.muted || !state.voice) { state.silentUntil = state.elapsed + estimate(sentence); return; }
  state.silentUntil = null;
  const u = new SpeechSynthesisUtterance(sentence);
  Object.assign(u, { lang: 'it-IT', voice: state.voice, rate: 1.03, pitch: pitchOf(state.video.presenter.code) });
  const done = () => { if (!state || token !== state.token) return; clearTimeout(state.guard); talking(false); state.sIdx++; if (state.playing) speakNext(); };
  u.onstart = () => token === state?.token && talking(true);
  u.onend = done; u.onerror = done;
  state.guard = setTimeout(done, estimate(sentence) * 2.2 + 4000);   // se la voce si blocca, il video va avanti comunque
  speechSynthesis.speak(u);
}
function playScene(i) {
  if (!state) return;
  silence();
  const scene = state.video.scenes[i];
  Object.assign(state, { index: i, elapsed: 0, sIdx: 0, speechDone: false, doneAt: null, silentUntil: null, ended: false, sentences: splitSentences(scene.narration), duration: estimate(scene.narration) });
  decide.hidden = true; root.classList.remove('is-deciding');
  renderScene(scene);
  segs.querySelectorAll('.vo__seg').forEach((s, k) => { s.classList.toggle('is-done', k < i); s.classList.toggle('is-now', k === i); s.firstElementChild.style.setProperty('--p', k < i ? '1' : '0'); });
  window.dispatchEvent(new CustomEvent('facility-video-scene', { detail: { scene, index: i, total: state.video.scenes.length, presenter: state.video.presenter, title: state.video.title } }));
  if (state.playing) speakNext();
}
let looping = false;
function startLoop() { if (looping) return; looping = true; requestAnimationFrame(loop); }
function loop(t) {
  if (!state) { looping = false; return; }
  const dt = Math.min(1000, t - (state.last ?? t)); state.last = t;
  if (state.playing && !state.ended && state.sentences) {
    state.elapsed += dt;
    if (state.silentUntil != null && state.elapsed >= state.silentUntil) { state.silentUntil = null; state.sIdx++; speakNext(); }
    const items = sceneHost.querySelectorAll('.vo-scene.is-in [data-step]');
    const span = Math.max(1, state.duration * .78 / Math.max(1, items.length));
    items.forEach((el, k) => { if (state.speechDone || state.elapsed >= 450 + k * span) el.classList.add('is-on'); });
    const seg = segs.children[state.index]?.firstElementChild;
    seg?.style.setProperty('--p', String(state.speechDone ? 1 : Math.min(.97, state.elapsed / state.duration)));
    if (state.speechDone && state.elapsed >= state.doneAt + 900) {
      if (state.index < state.video.scenes.length - 1) playScene(state.index + 1); else showDecision();
    }
  }
  requestAnimationFrame(loop);
}
function setPlaying(on) {
  if (!state) return;
  state.playing = on;
  root.querySelector('[data-vo=play]').textContent = on ? '⏸' : '▶';
  root.classList.toggle('is-paused', !on);
  if (on) { if (state.ended) return playScene(0); speakNext(); wake(); } else silence();
}

// ---------- scene ----------
function countUp(el) {
  const m = String(el.dataset.value).match(/^(\D*)(\d{1,6})(\D*)$/);
  if (!m) return;
  const target = Number(m[2]), start = performance.now();
  const step = now => { const k = Math.min(1, (now - start) / 1100); el.textContent = `${m[1]}${Math.round(target * (1 - Math.pow(1 - k, 3)))}${m[3]}`; if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function sceneHtml(s) {
  const title = `<h2 class="vo-title">${esc(s.title)}</h2>`;
  const p = state.video.presenter;
  switch (s.type) {
    case 'cover': return `<div class="vo-cover"><div><p class="vo-eyebrow">${ICON.cover} ${esc(p.name)} ti presenta${state.video.version ? ` · versione ${esc(state.video.version)}` : ''}</p>
      <h1 class="vo-hero">${esc(s.title || state.video.title).split(' ').map((w, k) => `<span class="vo-word" data-k="${k}">${w}</span>`).join(' ')}</h1>
      ${s.subtitle ? `<p class="vo-lead" data-step>${esc(s.subtitle)}</p>` : ''}</div>
      <div class="vo-cover__face">${portraitLarge(p.code) ? `<img src="${portraitLarge(p.code)}" alt="">` : ''}<span>${esc(p.role ?? '')}</span></div></div>`;
    case 'points': return `${title}<ul class="vo-points">${s.items.map((x, k) => `<li data-step><b>${k + 1}</b><span>${esc(x)}</span></li>`).join('')}</ul>`;
    case 'steps': return `${title}<ol class="vo-steps">${s.items.map((x, k) => `<li data-step><b>${k + 1}</b><span>${esc(x)}</span></li>`).join('')}</ol>`;
    case 'numbers': return `${title}<div class="vo-stats">${s.stats.map(x => `<div data-step><b class="vo-count" data-value="${esc(x.value)}">${esc(x.value)}</b><span>${esc(x.label)}</span></div>`).join('')}</div>`;
    case 'quote': return `${title}<blockquote class="vo-quote" data-step><span>“</span>${esc(s.text || s.items?.[0] || '')}</blockquote>`;
    case 'ask': return `${title}<div class="vo-ask">${(s.items?.length ? s.items : ['Approvare', 'Proporre modifiche']).map(x => `<span data-step>${esc(x)}</span>`).join('')}</div>`;
    default: return title;
  }
}
function renderScene(s) {
  const old = sceneHost.querySelector('.vo-scene.is-in');
  if (old) { old.classList.replace('is-in', 'is-out'); setTimeout(() => old.remove(), 650); }
  const el = document.createElement('section');
  el.className = `vo-scene vo-scene--${s.type}`;
  el.innerHTML = sceneHtml(s);
  el.querySelectorAll('.vo-word').forEach(w => w.style.setProperty('--k', w.dataset.k));
  sceneHost.append(el);
  void el.offsetWidth;            // fa partire la transizione subito, anche se il browser disegna pochi fotogrammi
  el.classList.add('is-in');
  el.querySelectorAll('.vo-count').forEach(countUp);
}

// ---------- decisione ----------
function decisionHtml() {
  const d = state.document, p = state.video.presenter, title = esc(d.heading ?? d.title);
  const face = portrait(p.code) ? `<img src="${portrait(p.code)}" alt="">` : '';
  if (d.status !== 'review') return `<div class="vo-card">${face}<h2>Fine del video</h2><p>"${title}" è ${esc(d.statusLabel)}: non serve una tua decisione.</p>
    <div class="vo-links"><button type="button" data-vo="replay">⟲ Rivedi</button><button type="button" data-vo="close">Chiudi</button></div></div>`;
  return `<div class="vo-card">${face}<h2>Cosa decidi su "${title}"?</h2>
    <p>${state.meetingId ? 'La decisione va nel verbale della riunione e parte quando la chiudi.' : 'Con un tocco la decisione va a verbale e diventa subito operativa.'}</p>
    <div class="vo-choices"><button type="button" class="vo-btn vo-btn--ok" data-vo="approve">✅ Approvo</button><button type="button" class="vo-btn vo-btn--coral" data-vo="changes">✏️ Propongo modifiche</button></div>
    <form class="vo-changes" hidden><label>Cosa vuoi cambiare? Scrivilo come lo diresti a ${esc(p.name)}<textarea name="text" rows="4" maxlength="1200" required></textarea></label>
      <button type="submit" class="vo-btn vo-btn--coral">${state.meetingId ? '📝 Metti a verbale' : '✏️ Invia le modifiche'}</button></form>
    <div class="vo-links"><button type="button" data-vo="replay">⟲ Rivedi il video</button><button type="button" data-vo="close">Decido dopo</button></div></div>`;
}
function showDecision() {
  if (!state) return;
  silence(); state.ended = true;
  segs.querySelectorAll('.vo__seg').forEach(s => { s.classList.add('is-done'); s.firstElementChild.style.setProperty('--p', '1'); });
  sub.textContent = '';
  decide.innerHTML = decisionHtml(); decide.hidden = false; root.classList.add('is-deciding', 'is-awake');
}
async function record(kind, text = '') {
  const d = state.document, p = state.video.presenter, title = d.heading ?? d.title;
  // in Direzione un tocco: a verbale e subito operativa; in riunione parte alla chiusura
  const body = { executionId: d.execution_id, kind, text, enact: !state.meetingId };
  if (state.meetingId) Object.assign(body, { meetingId: state.meetingId, owner: p.code,
    text: kind === 'approvazione' ? `Approvo "${title}" di ${p.name}` : `Modifiche a "${title}" di ${p.name}: ${text}` });
  decide.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try {
    const r = await api('/api/verbale', body);
    say(state.meetingId ? (kind === 'approvazione' ? 'Grazie Boss! È a verbale.' : 'Ricevuto, è a verbale.')
      : (kind === 'approvazione' ? 'Grazie Boss! Approvata.' : 'Ricevuto, mi metto subito al lavoro sulle modifiche.'));
    window.dispatchEvent(new CustomEvent('facility-verbale-changed', { detail: r }));
    state.onDecision?.(r);
    if (r.where === 'riunione') {
      decide.innerHTML = `<div class="vo-card"><h2>📝 A verbale della riunione</h2><p>${esc(r.decision.text)}</p><p class="vo-note">Nel riepilogo di chiusura la trovi selezionata: parte quando chiudi la riunione.</p>
        <div class="vo-links"><button type="button" data-vo="close">Torna alla riunione</button></div></div>`;
    } else if (r.enacted) {
      const e = r.entry;
      decide.innerHTML = `<div class="vo-card vo-card--wide"><h2>${kind === 'approvazione' ? '✅ Approvata' : '✏️ Modifiche inviate'}</h2><ul class="vo-results"><li><b>${STATE_LABEL[e.status] ?? esc(e.status)}</b><span>${KIND[e.kind] ?? ''} · ${esc(e.ownerName)} — ${esc(e.title)}</span>${e.reason ? `<small>${esc(e.reason)}</small>` : ''}</li></ul>
        <p class="vo-note">È registrata anche nel verbale della Direzione.</p><div class="vo-links"><button type="button" data-vo="close">Chiudi</button></div></div>`;
    } else showVerbale(r.verbale, r.entry.id);
  } catch (error) {
    decide.querySelectorAll('button').forEach(b => { b.disabled = false; });
    decide.querySelector('.vo-card')?.insertAdjacentHTML('beforeend', `<p class="vo-error">${esc(error.message)}</p>`);
  }
}
const KIND = { approvazione: '✅ Approvazione', modifiche: '✏️ Modifiche', incarico: '▶ Incarico' };
function showVerbale(list, selectedId) {
  const pending = list.filter(e => e.status === 'a verbale');
  decide.innerHTML = `<div class="vo-card vo-card--wide"><h2>📝 Messo a verbale</h2><p>Seleziona le decisioni da rendere operative adesso. Le altre restano a verbale nella Plancia.</p>
    <form class="vo-verbale">${pending.map(e => `<label class="vo-entry"><input type="checkbox" name="id" value="${esc(e.id)}" ${e.id === selectedId ? 'checked' : ''}>
      <span><b>${KIND[e.kind] ?? esc(e.kind)} · ${esc(e.ownerName)}</b><small>${esc(e.title)}${e.version ? ` · versione ${esc(e.version)}` : ''}</small>${e.kind === 'modifiche' ? `<em>${esc(e.text)}</em>` : ''}</span></label>`).join('')}
      <button type="submit" class="vo-btn vo-btn--ok">⚡ Rendi operative le selezionate</button></form>
    <div class="vo-links"><button type="button" data-vo="close">Lo faccio dopo dalla Plancia</button></div></div>`;
}
const STATE_LABEL = { fatta: '✓ fatta', avviata: '▶ avviata', 'in coda': '⏳ in coda', 'correzioni richieste': '⏳ correzioni richieste', 'non eseguibile': '⚠ non eseguibile' };
async function enact(ids) {
  decide.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try {
    const r = await api('/api/verbale/enact', { ids });
    window.dispatchEvent(new CustomEvent('facility-verbale-changed', { detail: r }));
    decide.innerHTML = `<div class="vo-card vo-card--wide"><h2>⚡ Operative</h2><ul class="vo-results">${r.enacted.map(e => `<li><b>${STATE_LABEL[e.status] ?? esc(e.status)}</b><span>${KIND[e.kind] ?? ''} · ${esc(e.ownerName)} — ${esc(e.title)}</span>${e.reason ? `<small>${esc(e.reason)}</small>` : ''}</li>`).join('')}</ul>
      <div class="vo-links"><button type="button" data-vo="close">Chiudi</button></div></div>`;
  } catch (error) {
    decide.querySelectorAll('button').forEach(b => { b.disabled = false; });
    decide.querySelector('.vo-card')?.insertAdjacentHTML('beforeend', `<p class="vo-error">${esc(error.message)}</p>`);
  }
}

// ---------- eventi ----------
function onClick(e) {
  const b = e.target.closest('[data-vo]'); if (!b || !state) return;
  wake();
  const act = b.dataset.vo;
  if (act === 'close') return close();
  if (act === 'full') return toggleFull();
  if (act === 'play') return setPlaying(!state.playing);
  if (act === 'prev') return state.video && playScene(Math.max(0, (state.ended ? state.video.scenes.length : state.index) - 1));
  if (act === 'next') return state.video && (state.index < state.video.scenes.length - 1 ? playScene(state.index + 1) : showDecision());
  if (act === 'mute') { state.muted = !state.muted; b.textContent = state.muted ? '🔇' : '🔊'; if (state.playing && !state.ended) { silence(); speakNext(); } return; }
  if (act === 'decide') return state.video && showDecision();
  if (act === 'doc') return window.open(`/document.html?execution=${encodeURIComponent(state.id)}`, '_blank', 'noopener');
  if (act === 'replay') { state.playing = true; root.querySelector('[data-vo=play]').textContent = '⏸'; return playScene(0); }
  if (act === 'approve') return record('approvazione');
  if (act === 'changes') { decide.querySelector('.vo-changes').hidden = false; decide.querySelector('.vo-choices').hidden = true; decide.querySelector('textarea').focus(); return; }
  if (act === 'quick') return requestVideo({ fallback: true });
}
function onSubmit(e) {
  e.preventDefault();
  if (e.target.matches('.vo-changes')) { const text = e.target.text.value.trim(); if (text) record('modifiche', text); return; }
  if (e.target.matches('.vo-verbale')) { const ids = [...e.target.querySelectorAll('input[name=id]:checked')].map(i => i.value); if (ids.length) enact(ids); }
}
function onKey(e) {
  if (!state || root.hidden) return;
  const typing = /^(TEXTAREA|INPUT)$/.test(e.target.tagName);
  e.stopImmediatePropagation();
  if (typing) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); setPlaying(!state.playing); }
  else if (k === 'arrowright') root.querySelector('[data-vo=next]').click();
  else if (k === 'arrowleft') root.querySelector('[data-vo=prev]').click();
  else if (k === 'f') toggleFull();
  else if (k === 'm') root.querySelector('[data-vo=mute]').click();
  else if (k === 'escape' && !document.fullscreenElement) close();
}
function toggleFull() { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { }); else root.requestFullscreen?.().catch(() => { }); }

// ---------- apertura ----------
function showLoading(doc, slow) {
  const code = doc?.employee_code, name = doc?.employee_name ?? 'La squadra';
  loading.innerHTML = `<div class="vo-card">${portrait(code) ? `<img src="${portrait(code)}" alt="">` : ''}<h2>🎬 ${esc(name)} sta montando il video…</h2>
    <p>${esc(doc?.heading ?? doc?.title ?? '')}</p><div class="vo-dots"><i></i><i></i><i></i></div><p class="vo-note">Di solito ci vuole meno di un minuto.</p>
    ${slow ? '<button type="button" class="vo-btn" data-vo="quick">Guardalo subito in versione rapida</button>' : ''}</div>`;
  loading.hidden = false;
}
async function requestVideo(options = {}) {
  const my = state; if (!my) return;
  try {
    let r = await api(`/api/documents/${encodeURIComponent(my.id)}/video`);
    if (r.status !== 'ready' || options.fallback) r = await api(`/api/documents/${encodeURIComponent(my.id)}/video`, options);
    const started = Date.now();
    while (state === my && r.status !== 'ready') {
      showLoading(r.document, Date.now() - started > 8000);
      await new Promise(res => setTimeout(res, 2500));
      if (state !== my) return;
      r = await api(`/api/documents/${encodeURIComponent(my.id)}/video`);
      if (r.status === 'missing') r = await api(`/api/documents/${encodeURIComponent(my.id)}/video`, {});
      if (r.status !== 'ready' && Date.now() - started > 240000) r = await api(`/api/documents/${encodeURIComponent(my.id)}/video`, { fallback: true });
    }
    if (state === my) start(r.video, r.document);
  } catch (error) {
    if (state !== my) return;
    loading.innerHTML = `<div class="vo-card"><h2>Video non disponibile</h2><p class="vo-error">${esc(error.message)}</p><div class="vo-links"><button type="button" data-vo="close">Chiudi</button></div></div>`;
    loading.hidden = false;
  }
}
async function start(video, document_) {
  Object.assign(state, { video, document: document_, playing: true, muted: false, token: 0 });
  loading.hidden = true;
  const p = video.presenter;
  presenter.querySelector('.vo__face').innerHTML = portraitLarge(p.code) ? `<img src="${portraitLarge(p.code)}" alt="">` : '';
  presenter.querySelector('b').textContent = p.name; presenter.querySelector('small').textContent = p.role ?? '';
  segs.innerHTML = video.scenes.map((s, k) => `<span class="vo__seg" title="${esc(s.title)}"><i></i></span>`).join('');
  if (hasSpeech() && !speechSynthesis.getVoices().length) await new Promise(res => setTimeout(res, 900));
  state.voice = pickVoice(p.code);
  root.querySelector('[data-vo=mute]').title = state.voice ? `Voce: ${state.voice.name} (M per toglierla)` : 'Nessuna voce italiana nel browser: solo sottotitoli';
  root.querySelector('[data-vo=play]').textContent = '⏸';
  playScene(0);
  startLoop();
}
export function open(executionId, { meetingId = null, onDecision = null } = {}) {
  ensure();
  if (state) silence();
  state = { id: String(executionId), meetingId, onDecision, playing: false, token: 0 };
  sceneHost.innerHTML = ''; sub.textContent = ''; decide.hidden = true; segs.innerHTML = '';
  presenter.querySelector('.vo__face').innerHTML = ''; presenter.querySelector('b').textContent = ''; presenter.querySelector('small').textContent = '';
  root.classList.remove('is-deciding', 'is-paused'); root.classList.add('is-awake');
  root.hidden = false;
  document.documentElement.dataset.video = '1';
  root.requestFullscreen?.().catch(() => { });   // "possibilmente a schermo pieno" (serve il clic del Boss: siamo ancora nel suo gesto)
  showLoading(null, false);
  requestVideo();
}
export function close() {
  if (!root || !state) return;
  silence(); state = null;
  if (document.fullscreenElement === root) document.exitFullscreen?.().catch(() => { });
  root.hidden = true;
  delete document.documentElement.dataset.video;
  window.dispatchEvent(new CustomEvent('facility-video-closed'));
}
window.facilityVideo = { open, close, get state() { return state && { id: state.id, index: state.index, ended: !!state.ended, playing: state.playing, voice: state.voice?.name ?? null, scenes: state.video?.scenes.length ?? 0 }; } };
