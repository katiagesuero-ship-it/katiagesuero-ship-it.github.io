// Percorsi a piedi nel Campus: griglia di 25 cm costruita dagli stessi ostacoli usati per le collisioni del Boss,
// ricerca A* (8 direzioni) e semplificazione del percorso con controllo di visibilità.
import * as THREE from 'three';

const CELL = .25, CLEARANCE = .32;

export function createNavigator(colliders, bounds = { minX: -32, maxX: 32, minZ: -20, maxZ: 20 }) {
  const W = Math.ceil((bounds.maxX - bounds.minX) / CELL), H = Math.ceil((bounds.maxZ - bounds.minZ) / CELL);
  const blocked = new Uint8Array(W * H);
  const ix = x => Math.floor((x - bounds.minX) / CELL), iz = z => Math.floor((z - bounds.minZ) / CELL);
  const cx = i => bounds.minX + (i + .5) * CELL, cz = j => bounds.minZ + (j + .5) * CELL;
  for (const r of colliders) {
    for (let i = Math.max(0, ix(r.minX - CLEARANCE)); i <= Math.min(W - 1, ix(r.maxX + CLEARANCE)); i++)
      for (let j = Math.max(0, iz(r.minZ - CLEARANCE)); j <= Math.min(H - 1, iz(r.maxZ + CLEARANCE)); j++) blocked[j * W + i] = 1;
  }
  const free = (i, j) => i >= 0 && j >= 0 && i < W && j < H && !blocked[j * W + i];

  // cella libera più vicina (per mete dentro un ostacolo, es. una sedia)
  function nearestFree(i, j) {
    if (free(i, j)) return [i, j];
    for (let r = 1; r < 16; r++) for (let di = -r; di <= r; di++) for (const dj of [-r, r]) {
      if (free(i + di, j + dj)) return [i + di, j + dj];
      if (free(i + dj, j + di)) return [i + dj, j + di];
    }
    return null;
  }
  function lineFree(a, b) {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2);
    for (let s = 0; s <= steps; s++) { const t = s / Math.max(1, steps); if (!free(Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t))) return false; }
    return true;
  }

  /** Percorso da `from` a `to` (Vector3 o {x,z}): array di Vector3 a terra, ultimo punto = meta esatta. null se irraggiungibile. */
  function findPath(from, to) {
    const s = nearestFree(ix(from.x), iz(from.z)), g = nearestFree(ix(to.x), iz(to.z));
    if (!s || !g) return null;
    const start = s[1] * W + s[0], goal = g[1] * W + g[0];
    const gScore = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), closed = new Uint8Array(W * H);
    const h = n => { const dx = Math.abs(n % W - g[0]), dz = Math.abs(Math.floor(n / W) - g[1]); return Math.max(dx, dz) + .414 * Math.min(dx, dz); };
    const open = new Heap(); gScore[start] = 0; open.push(start, h(start));
    let found = false, guard = 0;
    while (open.size && guard++ < 80000) {
      const n = open.pop();
      if (n === goal) { found = true; break; }
      if (closed[n]) continue; closed[n] = 1;
      const i = n % W, j = Math.floor(n / W);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj; if (!free(ni, nj)) continue;
        if (di && dj && (!free(i + di, j) || !free(i, j + dj))) continue;   // niente angoli tagliati
        const m = nj * W + ni, cost = gScore[n] + (di && dj ? 1.414 : 1);
        if (cost < gScore[m]) { gScore[m] = cost; came[m] = n; open.push(m, cost + h(m)); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let n = goal; n !== -1; n = came[n]) cells.push([n % W, Math.floor(n / W)]);
    cells.reverse();
    const simple = [cells[0]];
    for (let k = 1; k < cells.length; k++) if (!lineFree(simple.at(-1), cells[k])) simple.push(cells[k - 1]);
    simple.push(cells.at(-1));
    const points = simple.slice(1).map(([i, j]) => new THREE.Vector3(cx(i), 0, cz(j)));
    points.push(new THREE.Vector3(to.x, 0, to.z));
    return points;
  }
  return { findPath, size: [W, H] };
}

class Heap {
  constructor() { this.items = []; this.prio = []; }
  get size() { return this.items.length; }
  push(item, p) {
    const a = this.items, q = this.prio; a.push(item); q.push(p);
    let i = a.length - 1;
    while (i > 0) { const parent = (i - 1) >> 1; if (q[parent] <= q[i]) break; [a[i], a[parent]] = [a[parent], a[i]]; [q[i], q[parent]] = [q[parent], q[i]]; i = parent; }
  }
  pop() {
    const a = this.items, q = this.prio, top = a[0], lastA = a.pop(), lastQ = q.pop();
    if (a.length) {
      a[0] = lastA; q[0] = lastQ; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && q[l] < q[m]) m = l; if (r < a.length && q[r] < q[m]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; [q[i], q[m]] = [q[m], q[i]]; i = m; }
    }
    return top;
  }
}
