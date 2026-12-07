import { esc, markdown } from './document-render.js';
const $ = selector => document.querySelector(selector), execution = new URLSearchParams(location.search).get('execution'); let model = null;
const status = value => ({ revision_requested: 'Revisione richiesta', revision_in_progress: 'Revisione in corso', revision_delivered: 'Revisione consegnata', approved: 'Approvato', review: 'Da esaminare', archived: 'Approvato e archiviato' })[value] ?? value;

// Lavoro senza documento: spiegazione semplice e, se c'è, la strada verso la versione buona
function showMissing(body) {
  const box = $('#viewer-error'), alt = body?.alternative;
  box.hidden = false;
  box.innerHTML = `<h2>Qui non c’è un documento</h2><p>${esc(body?.error ?? 'Documento non disponibile.')}</p>` +
    (alt ? `<p>La versione buona di questo lavoro è pronta:</p><a class="good-version" href="${esc(alt.url)}">Apri la versione ${esc(alt.version)}${alt.summary ? ` · ${esc(alt.summary)}` : ''}</a>` : '<p>Quando ci sarà una versione pronta la troverai qui, nello storico delle versioni dell’incarico.</p>');
  $('#viewer-title').textContent = 'Documento non disponibile'; $('#viewer-subtitle').textContent = 'Archivio aziendale protetto';
  for (const id of ['#comparison', '.history']) $(id).hidden = true;
  for (const id of ['#copy-document', '#download-document', '#pdf-document', '#print-document']) $(id).hidden = true;
}

async function load() {
  try {
    if (!execution) return showMissing({ error: 'Nessun documento indicato: apri il documento dalla scheda dell’incarico.' });
    const response = await fetch(`/api/results/${encodeURIComponent(execution)}/content`), body = await response.json().catch(() => null);
    if (!response.ok) return showMissing(body);
    model = body;
    document.title = `${body.summary} · FacilITy`;
    $('#viewer-title').textContent = body.summary; $('#viewer-subtitle').textContent = `${body.employee_name} · ${body.employee_role}`;
    $('#current-label').textContent = `Versione ${body.version} · ${status(body.revision_status)}`;
    $('#document-content').innerHTML = markdown(body.content);
    $('#download-document').href = body.downloadUrl; $('#pdf-document').href = `/api/results/${encodeURIComponent(execution)}/pdf?download=1`;
    $('#document-meta').innerHTML = `<span><b>Responsabile</b> ${esc(body.employee_name)}</span><span><b>Progetto</b> ${esc(body.project_code)}</span><span><b>Incarico</b> ${esc(body.task_code)}</span><span class="status-${esc(body.revision_status)}"><b>Stato</b> ${esc(status(body.revision_status))}</span>`;
    if (body.previous) { $('#compare-document').hidden = false; $('#previous-label').textContent = `Versione ${body.previous.version} · precedente`; $('#previous-content').innerHTML = markdown(body.previous.content); }
    $('#version-history').innerHTML = body.history.map(row => `<a class="${row.executionId === execution ? 'current' : ''}" href="/document.html?execution=${encodeURIComponent(row.executionId)}">Versione ${row.version} · ${esc(status(row.status))}</a>`).join('');
  } catch { showMissing({ error: 'Non riesco a raggiungere l’archivio in questo momento. Riprova tra poco.' }); }
}
$('#copy-document').addEventListener('click', async () => { if (model) await navigator.clipboard.writeText(model.content); });
$('#print-document').addEventListener('click', () => print());
$('#compare-document').addEventListener('click', () => { const panel = $('#previous-panel'), show = panel.hidden; panel.hidden = !show; $('#comparison').classList.toggle('comparing', show); $('#compare-document').textContent = show ? 'Nascondi confronto' : 'Confronta'; });
load();
