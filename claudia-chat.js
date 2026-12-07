// Chat con Claudia, segretaria di direzione (dietro c'è Claude Code con l'account del Boss).
// Si apre dalla Plancia ("Parla con Claudia") o nel Campus avvicinandosi a lei e premendo E.
import { portrait } from './chibi-portraits.js';

const STORE = 'facility-claudia-chat';
const VOICE = 'facility-claudia-voice';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) ?? '[]'); } catch { return []; } };
const save = list => { try { localStorage.setItem(STORE, JSON.stringify(list.slice(-40))); } catch { } };
const voiceOn = () => { try { return localStorage.getItem(VOICE) === '1'; } catch { return false; } };

let panel, list, input, sendBtn, micBtn, voiceBtn, statusLine, messages = load(), busy = false;

function build() {
  panel = document.createElement('aside');
  panel.className = 'claudia-chat'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Chat con Claudia');
  const img = portrait('SECRETARY');
  panel.innerHTML = `
    <header>
      ${img ? `<img src="${img}" alt="">` : '<span class="claudia-chat__noimg"></span>'}
      <div><b>Claudia</b><small data-status>Segretaria di direzione</small></div>
      <button type="button" data-act="voice" title="Leggi ad alta voce le risposte" aria-pressed="false">🔈</button>
      <button type="button" data-act="new" title="Nuova conversazione">↺</button>
      <button type="button" data-act="close" title="Chiudi (Esc)">✕</button>
    </header>
    <div class="claudia-chat__list" aria-live="polite"></div>
    <form>
      <textarea rows="1" placeholder="Scrivi a Claudia…" aria-label="Messaggio per Claudia"></textarea>
      <button type="button" data-act="mic" title="Detta il messaggio" hidden>🎙</button>
      <button type="submit" data-act="send" title="Invia">➤</button>
    </form>`;
  document.body.append(panel);
  list = panel.querySelector('.claudia-chat__list');
  input = panel.querySelector('textarea');
  sendBtn = panel.querySelector('[data-act="send"]');
  micBtn = panel.querySelector('[data-act="mic"]');
  voiceBtn = panel.querySelector('[data-act="voice"]');
  statusLine = panel.querySelector('[data-status]');
  setVoiceButton();

  panel.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    if (act === 'new') reset();
    if (act === 'voice') { try { localStorage.setItem(VOICE, voiceOn() ? '0' : '1'); } catch { } setVoiceButton(); if (!voiceOn()) speechSynthesis?.cancel(); }
    if (act === 'mic') dictate();
  });
  panel.querySelector('form').addEventListener('submit', e => { e.preventDefault(); send(); });
  list.addEventListener('click', onAction);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    e.stopPropagation();            // i tasti scritti qui non muovono il Boss nel Campus
  });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(140, input.scrollHeight) + 'px'; });
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (Recognition) micBtn.hidden = false;
  render();
}
function setVoiceButton() { voiceBtn.textContent = voiceOn() ? '🔊' : '🔈'; voiceBtn.setAttribute('aria-pressed', String(voiceOn())); }

function render() {
  if (!messages.length) {
    list.innerHTML = `<div class="claudia-chat__hello"><p>Ciao Boss! Sono Claudia 👋</p><p>Chiedimi com'è la situazione, cosa sta facendo la squadra o raccontami un'idea di progetto.</p>
      <div>${['Com\'è la situazione oggi?', 'Chi sta lavorando a cosa?', 'Ho un\'idea per una nuova app'].map(q => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`;
    list.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.q; send(); }));
  } else {
    list.innerHTML = messages.map((m, i) => `<div class="claudia-msg claudia-msg--${m.from}${m.error ? ' claudia-msg--error' : ''}">${format(m.text)}</div>${actionsHtml(m, i)}`).join('');
  }
  if (busy) list.insertAdjacentHTML('beforeend', '<div class="claudia-msg claudia-msg--claudia claudia-msg--typing"><i></i><i></i><i></i></div>');
  list.scrollTop = list.scrollHeight;
}
// azioni proposte da Claudia: partono solo con il tuo «Conferma»; «Da fare con Claude sul PC» si copia e si incolla
function actionsHtml(m, i) {
  if (!m.actions?.length) return '';
  return `<div class="claudia-acts">${m.actions.map((a, k) => {
    const key = `${i}:${k}`;
    if (a.tipo === 'per_claude') return `<div class="claudia-act claudia-act--claude"><b>💻 Da fare con Claude sul PC</b><small>Qui in FacilITy non riesco: apri Claude Code sul computer e incolla questo testo.</small>
      <pre>${esc(a.params?.testo)}</pre><button type="button" data-copy="${key}">${a.state === 'copiato' ? '✓ Copiato' : '📋 Copia il testo'}</button></div>`;
    const tail = !a.valid ? `<small class="claudia-act__err">⚠ ${esc(a.error)}</small>`
      : a.state === 'fatta' ? `<small class="claudia-act__ok">✓ ${esc(a.message ?? 'Fatto')}</small>`
      : a.state === 'annullata' ? '<small>Annullata</small>'
      : a.state === 'errore' ? `<small class="claudia-act__err">⚠ ${esc(a.message)}</small>`
      : a.ui ? `<button type="button" class="claudia-act__go" data-ui="${key}">${a.tipo === 'a_verbale' ? '✅ Rivedi e approva' : a.tipo === 'convoca' ? '📣 Convoca' : 'Apri'}</button>`
      : `<button type="button" class="claudia-act__go" data-confirm="${key}">✅ Conferma</button><button type="button" data-dismiss="${key}">No</button>`;
    return `<div class="claudia-act claudia-act--${a.valid ? a.state ?? 'proposta' : 'errore'}"><span>${esc(a.label)}</span><div>${tail}</div></div>`;
  }).join('')}</div>`;
}
async function onAction(e) {
  const b = e.target.closest('[data-confirm],[data-dismiss],[data-ui],[data-copy]'); if (!b) return;
  const [i, k] = (b.dataset.confirm ?? b.dataset.dismiss ?? b.dataset.ui ?? b.dataset.copy).split(':').map(Number);
  const a = messages[i]?.actions?.[k]; if (!a) return;
  if (b.dataset.copy !== undefined) { try { await navigator.clipboard.writeText(a.params?.testo ?? ''); a.state = 'copiato'; } catch { } return done(); }
  if (b.dataset.dismiss !== undefined) { a.state = 'annullata'; return done(); }
  if (b.dataset.ui !== undefined) {
    const p = a.params ?? {};
    if (a.tipo === 'apri_documento') window.open(`/document.html?execution=${encodeURIComponent(p.consegna)}`, '_blank', 'noopener');
    else { close(); if (a.tipo === 'apri_video') window.facilityVideo?.open(p.consegna); if (a.tipo === 'convoca') { if (p.dipendenti?.length) window.facilityTeamTalk?.convene(p.dipendenti, p.argomento); else window.facilityTeamTalk?.summon(p.dipendente); a.state = 'fatta'; a.message = 'Convocazione partita'; save(messages); render(); } if (a.tipo === 'a_verbale') window.facilityNotifications?.open(); if (a.tipo === 'apri_scheda') import('./work-sheet.js').then(m => m.openWorkSheet(p.incarico)); }
    return;
  }
  b.disabled = true;
  try {
    const r = await fetch(`/api/claudia/actions/${encodeURIComponent(a.id)}/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error ?? 'Non è andata');
    Object.assign(a, { state: 'fatta', message: data.message });
    window.dispatchEvent(new CustomEvent('facility-verbale-changed', { detail: data }));
  } catch (error) { Object.assign(a, { state: 'errore', message: error.message }); }
  done();
  function done() { save(messages); render(); }
}

// formattazione minima: grassetto **x**, elenchi "- ", a capo
function format(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split(/\n/).map(l => /^\s*[-•]\s+/.test(l) ? `<span class="claudia-li">${l.replace(/^\s*[-•]\s+/, '')}</span>` : l).join('<br>');
}

async function send() {
  const text = input.value.trim();
  if (!text || busy) return;
  input.value = ''; input.style.height = 'auto';
  messages.push({ from: 'boss', text }); busy = true; sendBtn.disabled = true; statusLine.textContent = 'sta scrivendo…'; render(); save(messages);
  window.dispatchEvent(new CustomEvent('claudia-speaking', { detail: { thinking: true } }));
  try {
    const response = await fetch('/api/claudia/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || /Boss non configurata/i.test(data.error ?? '')) throw new Error('Per parlare con me devi essere entrato come Boss: apri Direzione Rapida, fai l\'accesso e torna qui.');
    if (!response.ok) throw new Error(data.error ?? data.message ?? 'Non riesco a rispondere adesso, riprova tra poco.');
    messages.push({ from: 'claudia', text: data.reply, actions: (data.actions ?? []).map(a => ({ ...a, state: 'proposta' })) });
    speak(data.reply);
    window.dispatchEvent(new CustomEvent('claudia-speaking', { detail: { seconds: Math.min(12, 2 + data.reply.length / 18) } }));
  } catch (error) {
    messages.push({ from: 'claudia', text: error.message, error: true });
    window.dispatchEvent(new CustomEvent('claudia-speaking', { detail: { seconds: 0 } }));
  } finally {
    busy = false; sendBtn.disabled = false; statusLine.textContent = 'Segretaria di direzione'; render(); save(messages); input.focus();
  }
}
async function reset() {
  if (busy) return;
  try { await fetch('/api/claudia/reset', { method: 'POST' }); } catch { }
  messages = []; save(messages); speechSynthesis?.cancel(); render();
}
function speak(text) {
  if (!voiceOn() || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ''));
  u.lang = 'it-IT';
  const voices = speechSynthesis.getVoices().filter(v => v.lang?.startsWith('it'));
  u.voice = voices.find(v => /Elsa|Isabella|Natural|Online/i.test(v.name)) ?? voices[0] ?? null;
  u.rate = 1.05;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function dictate() {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognition) return;
  const rec = new Recognition(); rec.lang = 'it-IT'; rec.interimResults = true;
  micBtn.classList.add('active'); statusLine.textContent = 'ti ascolto…';
  rec.onresult = e => { input.value = [...e.results].map(r => r[0].transcript).join(''); };
  rec.onend = () => { micBtn.classList.remove('active'); statusLine.textContent = 'Segretaria di direzione'; if (input.value.trim()) send(); };
  rec.onerror = () => { micBtn.classList.remove('active'); statusLine.textContent = 'microfono non disponibile'; };
  rec.start();
}
function open() {
  if (!panel) build();
  panel.hidden = false; document.body.classList.add('claudia-open');
  setTimeout(() => input.focus(), 50);
  window.dispatchEvent(new CustomEvent('claudia-chat', { detail: { open: true } }));
}
function close() {
  if (!panel) return;
  panel.hidden = true; document.body.classList.remove('claudia-open');
  window.dispatchEvent(new CustomEvent('claudia-chat', { detail: { open: false } }));
}

window.facilityClaudia = { open, close, get isOpen() { return !!panel && !panel.hidden; } };
