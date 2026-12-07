// Impaginazione dei documenti per la pagina «Documento»: Markdown -> HTML sicuro.
// I blocchi ```facility-artifact (JSON) diventano testo, elenchi e tabelle, mai codice su fondo scuro.
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const safeLink = value => /^(https:\/\/|\/)/i.test(value), safeMedia = value => /^(\/|data:image\/)/i.test(value);
export const inline = value => esc(value)
  .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (all, alt, src) => safeMedia(src) ? `<img src="${src}" alt="${alt}">` : alt)
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (all, label, href) => safeLink(href) ? `<a href="${href}" target="_blank" rel="noopener">${label}</a>` : label)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\[\[([^\]\n]{1,120})\]\]/g, '<span class="blank-chip" title="Da compilare nel PDF">$1</span>');

// ---------- blocchi facility-artifact ----------
const LABELS = { title: 'Titolo', name: 'Nome', description: 'Descrizione', summary: 'In breve', items: 'Punti', notes: 'Note', status: 'Stato', price: 'Prezzo', cost: 'Costo', date: 'Data', owner: 'Responsabile', steps: 'Passi', sections: 'Sezioni', floors: 'Piani', rooms: 'Stanze', style: 'Stile', colors: 'Colori', materials: 'Materiali', features: 'Caratteristiche', pros: 'Pro', cons: 'Contro', risks: 'Rischi', next: 'Prossimi passi', label: 'Etichetta', value: 'Valore', type: 'Tipo', version: 'Versione' };
const SKIP = new Set(['product', 'kind', 'format', 'schema', 'id']);
export const label = key => LABELS[key] ?? String(key).replace(/[_-]+/g, ' ').replace(/([a-zà-ù])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const scalar = value => value === null || ['string', 'number', 'boolean'].includes(typeof value);
const text = value => typeof value === 'boolean' ? (value ? 'Sì' : 'No') : String(value ?? '');
const cell = value => scalar(value) ? inline(text(value)) : Array.isArray(value) && value.every(scalar) ? value.map(v => inline(text(v))).join(', ') : inline(Object.entries(value ?? {}).map(([k, v]) => `${label(k)}: ${scalar(v) ? text(v) : JSON.stringify(v)}`).join(' · '));
const table = (headers, rows) => `<div class="doc-table"><table><thead><tr>${headers.map(h => `<th>${inline(text(h))}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${headers.map((h, i) => `<td>${cell(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

function list(values, depth) {
  if (values.every(scalar)) return `<ul>${values.map(v => `<li>${inline(text(v))}</li>`).join('')}</ul>`;
  if (values.every(isRecord)) {
    const keys = [...new Set(values.flatMap(Object.keys))].filter(k => !SKIP.has(k));
    // oggetti semplici e simili tra loro -> tabella; altrimenti una scheda per voce
    if (keys.length <= 6 && values.every(v => Object.values(v).every(x => scalar(x) || (Array.isArray(x) && x.every(scalar))))) return table(keys.map(label), values.map(v => keys.map(k => v[k] ?? '')));
    return values.map(v => `<section class="doc-card">${record(v, depth + 1)}</section>`).join('');
  }
  return `<ul>${values.map(v => `<li>${scalar(v) ? inline(text(v)) : value(v, depth + 1)}</li>`).join('')}</ul>`;
}
function value(v, depth) { return scalar(v) ? `<p>${inline(text(v))}</p>` : Array.isArray(v) ? list(v, depth) : record(v, depth); }
function record(obj, depth = 0) {
  const level = Math.min(2 + depth, 4), out = [], facts = [];
  const flush = () => { if (facts.length) { out.push(`<dl class="doc-facts">${facts.join('')}</dl>`); facts.length = 0; } };
  const title = obj.title ?? obj.name;
  if (scalar(title) && title !== '') out.push(`<h${level}>${inline(text(title))}</h${level}>`);
  for (const [key, v] of Object.entries(obj)) {
    if (SKIP.has(key) || ((key === 'title' || key === 'name') && scalar(v))) continue;
    if (key === 'source' && typeof v === 'string') { flush(); out.push('<p class="doc-note">Qui c’era un prototipo tecnico: il codice non viene mostrato nel documento.</p>'); continue; }
    if (['description', 'summary', 'intro', 'text', 'body'].includes(key) && typeof v === 'string') { flush(); out.push(markdown(v)); continue; }
    if (scalar(v)) { facts.push(`<dt>${esc(label(key))}</dt><dd>${inline(text(v))}</dd>`); continue; }
    flush();
    if (Array.isArray(v) && v.length === 0) continue;
    const sub = Math.min(level + 1, 4);
    out.push(`<h${sub}>${esc(label(key))}</h${sub}>${value(v, depth + 1)}`);
  }
  flush(); return out.join('');
}
export function renderArtifact(source) {
  let spec;
  try { spec = JSON.parse(source); } catch { return `<div class="doc-plain">${String(source).trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div>`; }
  if (isRecord(spec) && Array.isArray(spec.headers) && Array.isArray(spec.rows)) return `<div class="doc-artifact">${scalar(spec.title) && spec.title ? `<h2>${inline(text(spec.title))}</h2>` : ''}${table(spec.headers, spec.rows.map(r => Array.isArray(r) ? r : [r]))}</div>`;
  if (isRecord(spec) && Array.isArray(spec.cases) && spec.operation) return `<div class="doc-artifact"><h2>Calcolo: ${esc(spec.operation)}</h2>${table(['Valori', 'Risultato atteso'], spec.cases.map(c => [c.values ?? [], c.expected ?? '']))}</div>`;
  return `<div class="doc-artifact">${value(spec, 0)}</div>`;
}

// ---------- Markdown ----------
export function markdown(source) {
  const lines = String(source ?? '').replace(/\r/g, '').split('\n'), out = [];
  let i = 0, list = null, fence = null, fenceLines = [];
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      closeList();
      if (fence !== null) { const body = fenceLines.join('\n'); out.push(fence === 'facility-artifact' || /^\s*[[{]/.test(body) && fence === 'json' ? renderArtifact(body) : `<pre class="doc-plain-code">${esc(body)}</pre>`); fenceLines = []; fence = null; }
      else fence = line.replace(/^\s*```/, '').trim().toLowerCase();
      i++; continue;
    }
    if (fence !== null) { fenceLines.push(line); i++; continue; }
    if (/^\|.+\|\s*$/.test(line) && i + 1 < lines.length && /^\|?\s*:?-+/.test(lines[i + 1])) {
      closeList(); const split = row => row.trim().split('|').slice(1, -1).map(c => c.trim()), headers = split(line), rows = []; i += 2;
      while (i < lines.length && /^\|.+\|\s*$/.test(lines[i])) { rows.push(split(lines[i])); i++; }
      out.push(`<div class="doc-table"><table><thead><tr>${headers.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) { closeList(); const level = heading[1].length; out.push(`<h${level}>${inline(heading[2])}</h${level}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { closeList(); out.push('<hr>'); i++; continue; }
    const bullet = line.match(/^\s*[-*+]\s+(.+)$/), ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (bullet || ordered) { const type = bullet ? 'ul' : 'ol'; if (list !== type) { closeList(); list = type; out.push(`<${type}>`); } out.push(`<li>${inline((bullet ?? ordered)[1])}</li>`); i++; continue; }
    closeList();
    if (/^>\s?/.test(line)) { out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`); i++; continue; }
    if (!line.trim()) { i++; continue; }
    const paragraph = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s|^\s*[-*+]\s|^\s*\d+[.)]\s|^>|^\|.+\|\s*$|^\s*```/.test(lines[i])) paragraph.push(lines[i++]);
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  if (fence !== null) out.push(fence === 'facility-artifact' ? renderArtifact(fenceLines.join('\n')) : `<pre class="doc-plain-code">${esc(fenceLines.join('\n'))}</pre>`);
  closeList(); return out.join('');
}
