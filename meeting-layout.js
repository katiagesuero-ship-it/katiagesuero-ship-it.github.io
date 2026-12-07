// Disposizione della schermata della riunione: partecipanti, dialogo e verbale affiancati, senza coprirsi.
// Funzioni pure (niente DOM): usate da team-talk.js e verificate in test/meeting-layout.test.js.

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const SECRETARY_SEAT = { code: 'SECRETARY', name: 'Claudia', role: 'Segretaria di direzione · verbale' };

/** Colonna «Al tavolo»: volto grande, nome e ruolo di ognuno; Claudia sempre presente; chi parla è evidenziato. */
export function peopleHtml(participants, { face, speaking = null, secretary = SECRETARY_SEAT, hands = [] } = {}) {
  const raised = new Set((hands ?? []).map(h => h.code));
  const seat = (p, extra = '') => {
    const up = raised.has(p.code) && p.code !== speaking;
    return `<li class="meet-person${p.code === speaking ? ' is-speaking' : ''}${up ? ' has-hand' : ''}${extra}" data-code="${esc(p.code)}" title="${esc(p.name)} · ${esc(p.role ?? '')}">
      <span class="meet-person__face">${face(p.code)}${up ? '<i class="meet-person__hand" aria-label="mano alzata">✋</i>' : ''}</span><span class="meet-person__text"><b>${esc(p.name)}</b><small>${esc(p.role ?? '')}</small></span>${p.code === speaking ? '<em class="meet-person__talk">sta parlando</em>' : up ? '<em class="meet-person__talk meet-person__talk--hand">vuole parlare</em>' : ''}</li>`;
  };
  return `<section class="meet-people" aria-label="Partecipanti"><h4>Al tavolo <b>${(participants ?? []).length + 1}</b></h4><ul>
    ${seat(secretary, ' meet-person--secretary')}${(participants ?? []).map(p => seat(p)).join('')}</ul></section>`;
}

/** Il corpo della riunione: tre zone separate, ognuna con il suo scorrimento. */
export function meetingBody({ people, talk, verbale }) {
  return `<div class="meet-body">${people}<section class="meet-talk" aria-label="Dialogo">${talk}</section><section class="meet-verbale" aria-label="Verbale">${verbale}</section></div>`;
}

/** Barra della parola: il Boss scrive quanto vuole, poi «Ho finito»; chi ha alzato la mano aspetta che gli dia la parola. */
export function floorHtml({ hands = [], unheard = 0, asking = false, nobody = false, busy = false, face }) {
  if (asking) return '<div class="meet-floor meet-floor--wait"><span>🤔 La squadra ascolta e pensa se ha qualcosa di utile da aggiungere…</span></div>';
  if (hands.length) return `<div class="meet-floor"><span class="meet-floor__title">✋ Vogliono intervenire: dai la parola a uno alla volta</span><ul>${hands.map(h => `<li>${face(h.code)}<span><b>${esc(h.name)}</b><small>${esc(h.about)}</small></span><button type="button" data-act="floor" data-code="${esc(h.code)}" ${busy ? 'disabled' : ''}>Dai la parola</button></li>`).join('')}</ul></div>`;
  if (unheard > 0) return `<div class="meet-floor"><span>Hai scritto ${unheard} ${unheard === 1 ? 'messaggio' : 'messaggi'}: continua pure, nessuno ti interrompe.</span><button type="button" data-act="hands" class="team-primary" ${busy ? 'disabled' : ''}>✋ Ho finito: chi vuole intervenire?</button></div>`;
  if (nobody) return '<div class="meet-floor meet-floor--wait"><span>Nessuno ha da aggiungere qualcosa di utile: continua pure.</span></div>';
  return '';
}

/** Riaprendo la stessa riunione si aggiorna solo la riunione: proiezione, decisioni e stato della finestra restano. */
export function keepMeetingView(view, meeting) {
  if (view?.kind === 'meeting' && view.meeting?.id === meeting.id) return { ...view, meeting: { ...meeting, decisions: meeting.decisions ?? view.meeting.decisions ?? [] } };
  return { kind: 'meeting', meeting, video: false };
}
