// Campus (prima tappa del percorso del Boss): testi semplici per il pannello a destra.
// Funzioni pure, senza DOM: le usa public/app.js e le prova test/campus-home.test.js.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeText = value => String(value ?? '').replace(/[&<>"']/g, c => ESC[c]);

// Stati operativi detti come si direbbero a voce
const NOW = {
  executing_real: 'sta lavorando a un incarico',
  running: 'sta lavorando a un incarico',
  assigned: 'ha un incarico che aspetta di partire',
  awaiting_start: 'ha un incarico che aspetta di partire',
  awaiting_approval: 'aspetta il tuo ok',
  review: 'ha una consegna da farti vedere',
  awaiting_information: 'aspetta delle informazioni',
  meeting: 'è in riunione',
  error_blocked: 'è bloccato: serve una mano',
  simulated_break: 'è in pausa',
  powered_off: 'non è in servizio',
  moving_to_workstation: 'sta andando alla sua scrivania',
  employee_waiting: 'aspetta il suo turno',
  revision_requested: 'sta preparando le correzioni',
  available: 'è libero'
};
export const nowInWords = state => NOW[state] ?? 'è al suo posto';

export const panelToggleLabel = closed => (closed ? 'Apri pannello' : 'Chiudi pannello');

export function roomPanelHtml(room = {}) {
  const dept = String(room.dept ?? '').trim();
  return `<div class="eyebrow">Stanza</div><h2>${escapeText(room.name || 'Stanza')}</h2>`
    + (dept ? `<p>${escapeText(dept)}.</p>` : '')
    + '<p class="cozy-hint">Premi «Avvicinati» per vederla da vicino.</p>';
}

export function employeePanelHtml(employee = {}) {
  const role = String(employee.role ?? '').trim();
  const personality = String(employee.personality ?? '').trim();
  return `<div class="eyebrow">${escapeText(role || 'Persona del team')}</div><h2>${escapeText(employee.name || 'Persona')}</h2>`
    + `<p class="cozy-now">Adesso ${escapeText(nowInWords(employee.operationalState))}.</p>`
    + (personality ? `<p>${escapeText(personality)}.</p>` : '');
}

// Legenda dei pallini colorati sopra le persone nel campus (classi state-* invariate)
export const STATE_LEGEND = [
  ['state-real', 'Lavora'], ['state-wait', 'Aspetta'], ['state-break', 'In pausa'],
  ['state-meeting', 'In riunione'], ['state-error', 'Bloccato'], ['state-idle', 'Libero']
];
export const stateLegendHtml = () => `<div class="state-legend" aria-label="Cosa vogliono dire i colori">${STATE_LEGEND.map(([cls, label]) => `<span><i class="${cls}"></i>${label}</span>`).join('')}</div>`;
