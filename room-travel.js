// «Vai a…»: il Boss sceglie una stanza e il suo avatar ci cammina (decisione del 1 dicembre).
// Qui solo calcoli puri (niente three.js, niente DOM): menu, camera d'insieme, tempi e nomi leggibili.
// Il viaggio è solo navigazione: non avvia, non ferma e non interrompe i lavori degli agenti.

export const MIN_ROOM_PX = 64;      // una stanza deve occupare almeno questi pixel perché il suo nome resti leggibile
export const LABEL_GAP = 6;         // spazio minimo fra due nomi di stanza sullo schermo (px)
export const VIEW_DIR = Object.freeze(norm([0.62, 0.78, 0.7]));   // la torre si guarda dall'alto, di tre quarti

/** Voci del menu: solo stanze presenti nel modello e con un nome, in ordine alfabetico italiano. */
export function travelRooms(zones, roomName = id => id, current = null) {
  const seen = new Set();
  return zones
    .filter(z => z?.id && !seen.has(z.id) && seen.add(z.id))
    .map(z => ({ id: z.id, name: roomName(z.id) || z.id, here: z.id === current }))
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/**
 * Camera durante lo spostamento.
 * box: {min:[x,y,z], max:[x,y,z]} di tutta la struttura (tutti i piani: più piani = box più alto).
 * Se per vedere tutto bisognerebbe allontanarsi tanto da rendere illeggibili i nomi, la camera segue l'avatar
 * alla distanza massima leggibile invece di allontanarsi.
 */
export function travelCamera(box, { fovDeg = 38, aspect = 16 / 9, viewportHeight = 768, minRoomSize = 6, dir = VIEW_DIR, far = 260 } = {}) {
  const center = box.min.map((v, i) => (v + box.max[i]) / 2);
  const half = box.min.map((v, i) => (box.max[i] - v) / 2);
  const tanV = Math.tan(fovDeg * Math.PI / 360), tanH = tanV * aspect;
  // assi della camera che guarda lungo -dir
  const right = norm(cross([0, 1, 0], dir)), up = cross(dir, right);
  const extent = axis => axis.reduce((s, a, i) => s + Math.abs(a * half[i]), 0);
  const depth = extent(dir);
  const fit = (Math.max(extent(right) / tanH, extent(up) / tanV) + depth) * 1.08;
  const readable = Math.min(minRoomSize * viewportHeight / (2 * tanV * MIN_ROOM_PX), far * 0.8);
  const follow = fit > readable;
  const distance = follow ? readable : fit;
  return { center, distance, follow, position: center.map((c, i) => c + dir[i] * distance) };
}

/** Velocità e tempi: viaggi brevi a passo normale, lunghi un po' più svelti; meno animazioni = tutto più rapido e senza voli di camera. */
export function travelTiming(pathLength, { reduced = false } = {}) {
  const speed = reduced ? 7 : Math.min(5.2, Math.max(2.6, pathLength / 7));
  return { speed, overview: reduced ? 0 : 0.9, arrive: reduced ? 0 : 1.4, highlight: reduced ? 2.5 : 4, pulse: !reduced };
}

export const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function prefersReducedMotion(win = globalThis) {
  try { return !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** Lunghezza di un percorso [{x,z}, …] partendo da `from`. */
export function pathLength(from, points) {
  let len = 0, prev = from;
  for (const p of points) { len += Math.hypot(p.x - prev.x, p.z - prev.z); prev = p; }
  return len;
}

/**
 * Nomi delle stanze sullo schermo senza sovrapposizioni: prima la stanza d'arrivo, poi le più vicine alla camera.
 * items: [{id, x, y, w, h, depth, target}] in pixel (x,y = centro). Restituisce gli id da mostrare.
 */
export function placeLabels(items, { width, height, gap = LABEL_GAP } = {}) {
  const order = [...items].filter(i => i.depth > 0 && i.x >= 0 && i.x <= width && i.y >= 0 && i.y <= height)
    .sort((a, b) => (b.target ? 1 : 0) - (a.target ? 1 : 0) || a.depth - b.depth);
  const placed = [];
  for (const it of order) {
    const r = { l: it.x - it.w / 2 - gap, r: it.x + it.w / 2 + gap, t: it.y - it.h / 2 - gap, b: it.y + it.h / 2 + gap };
    if (placed.some(p => r.l < p.r && r.r > p.l && r.t < p.b && r.b > p.t)) continue;
    placed.push({ ...r, id: it.id });
  }
  return placed.map(p => p.id);
}

function norm(v) { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
