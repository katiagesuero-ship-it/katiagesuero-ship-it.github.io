// Maxischermo della sala riunioni (Forum): mostra la lavagna della riunione (argomento, partecipanti, punti chiave)
// oppure un video dei progressi (file in /media/). Disegnato su una texture, nessun asset esterno.
import * as THREE from 'three';
import { portrait } from './chibi-portraits.js';

const W = 1280, H = 476, SCALE = 2;   // disegno in coordinate 1280×476, texture a doppia risoluzione per testi nitidi

export function createForumScreen(scene, model) {
  let display = null;
  model.traverse(o => { if (o.isMesh && o.name === 'FORUM_SCREEN_DISPLAY') display = o; });
  if (!display) return { show() { }, showVideo() { }, idle() { }, showDocument() { return 0; }, page() { return 0; }, pages: 0 };
  const box = new THREE.Box3().setFromObject(display), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const canvas = document.createElement('canvas'); canvas.width = W * SCALE; canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  const canvasTex = new THREE.CanvasTexture(canvas); canvasTex.colorSpace = THREE.SRGBColorSpace; canvasTex.anisotropy = 8; canvasTex.generateMipmaps = false; canvasTex.minFilter = THREE.LinearFilter;   // niente mipmap: testo nitido anche rimpicciolito
  const material = new THREE.MeshBasicMaterial({ map: canvasTex, toneMapped: false });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(size.x * .98, size.y * .96), material);
  plane.position.set(center.x, center.y, box.max.z + .012);   // il display guarda verso +Z
  plane.name = 'FORUM_SCREEN_CONTENT';
  scene.add(plane);
  const images = new Map();
  const img = code => { if (!images.has(code)) { const i = new Image(); const src = portrait(code); if (src) i.src = src; i.onload = redraw; images.set(code, i); } return images.get(code); };
  let state = { mode: 'idle' }, video = null;

  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  function redraw() {
    if (state.mode === 'video') return;
    const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1c2440'); g.addColorStop(1, '#2b3560');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f5f3ee'; ctx.font = '300 34px Segoe UI'; ctx.fillText('Facil', 40, 62);
    ctx.fillStyle = '#ff7048'; ctx.font = '800 34px Segoe UI'; ctx.fillText('IT', 115, 62);
    ctx.fillStyle = '#f5f3ee'; ctx.font = '300 34px Segoe UI'; ctx.fillText('y', 152, 62);
    if (state.mode === 'document') { drawDocument(); canvasTex.needsUpdate = true; return; }
    if (state.mode === 'idle') {
      ctx.fillStyle = '#ffc83d'; ctx.font = '700 26px Segoe UI'; ctx.fillText('SALA RIUNIONI', 40, 150);
      ctx.fillStyle = '#f5f3ee'; ctx.font = '700 54px Segoe UI'; ctx.fillText('La tecnologia che semplifica la vita.', 40, 230);
      ctx.fillStyle = '#aeb8d4'; ctx.font = '400 26px Segoe UI'; ctx.fillText('Nessuna riunione in corso', 40, 290);
    } else {
      ctx.fillStyle = '#ffc83d'; ctx.font = '700 22px Segoe UI'; ctx.fillText(state.closed ? 'RIUNIONE CONCLUSA' : 'RIUNIONE IN CORSO', 40, 112);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 44px Segoe UI'; wrap(state.topic ?? '', 40, 166, 760, 50, 2);
      // partecipanti
      (state.participants ?? []).forEach((p, i) => {
        const x = 40 + i * 92, y = 300;
        ctx.save(); roundRect(x, y, 78, 78, 39); ctx.fillStyle = '#f5e9da'; ctx.fill(); ctx.clip();
        const im = img(p.code); if (im.complete && im.naturalWidth) ctx.drawImage(im, x, y, 78, 78); ctx.restore();
        if (state.speaking === p.code) { ctx.strokeStyle = '#ff7048'; ctx.lineWidth = 5; roundRect(x - 3, y - 3, 84, 84, 42); ctx.stroke(); }
        ctx.fillStyle = '#dfe5f4'; ctx.font = '600 17px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText(p.name, x + 39, y + 102); ctx.textAlign = 'left';
      });
      // punti chiave
      roundRect(850, 92, 390, 350, 22); ctx.fillStyle = '#f5f3ee'; ctx.fill();
      ctx.fillStyle = '#2448d8'; ctx.font = '800 24px Segoe UI'; ctx.fillText('Punti chiave', 878, 134);
      let y = 176;
      for (const k of (state.keyPoints ?? []).slice(0, 6)) {
        ctx.fillStyle = '#ff7048'; ctx.beginPath(); ctx.arc(886, y - 7, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#202740'; ctx.font = '500 19px Segoe UI'; y = wrap(k, 902, y, 320, 24, 2) + 14;
      }
      if (!(state.keyPoints ?? []).length) { ctx.fillStyle = '#7a8199'; ctx.font = 'italic 19px Segoe UI'; ctx.fillText('Compariranno qui man mano', 878, 176); }
    }
    canvasTex.needsUpdate = true;
  }
  function wrap(text, x, y, max, line, maxLines = 3) {
    const words = String(text).split(/\s+/); let row = '', n = 0;
    for (const w of words) {
      const test = row ? row + ' ' + w : w;
      if (ctx.measureText(test).width > max && row) { if (++n >= maxLines) { ctx.fillText(row + '…', x, y); return y + line; } ctx.fillText(row, x, y); y += line; row = w; } else row = test;
    }
    if (row) ctx.fillText(row, x, y);
    return y + line;
  }
// ---------- documento proiettato: due colonne, pagine numerate ----------
  const COL_W = 575, TOP = 96, BOTTOM = H - 18, COLS = [40, 665];
  let docPages = [];
  function clean(t) { return String(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').trim(); }
  function expandArtifacts(md) {
    const fence = /```facility-artifact\s*([\s\S]*?)```/g;
    const anyFence = /```[\s\S]*?```/g;
    return String(md).replace(fence, (all, json) => {
      try {
        const t = JSON.parse(json);
        return '\n' + (t.rows ?? []).map(r => '- **' + r[0] + '**' + (r[1] ? ' (' + r[1] + ')' : '') + ': ' + r.slice(2, 5).filter(Boolean).join(' · ')).join('\n') + '\n';
      } catch { return ''; }
    }).replace(anyFence, '');
  }
  function layoutDocument(markdown) {
    markdown = expandArtifacts(markdown);
    const rows = [];
    const push = (text, style) => {
      const font = style === 'h1' ? '800 27px Segoe UI' : style === 'h2' ? '800 23px Segoe UI' : '500 20px Segoe UI';
      const lh = style === 'h1' ? 34 : style === 'h2' ? 30 : 26, indent = style === 'li' ? 18 : 0;
      ctx.font = font;
      let line = '';
      const words = text.split(/\s+/);
      const out = [];
      for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > COL_W - indent && line) { out.push(line); line = w; } else line = t; }
      if (line) out.push(line);
      out.forEach((l, i) => rows.push({ text: l, font, lh, indent, bullet: style === 'li' && i === 0, style }));
      if (style !== 'li') rows.push({ gap: style === 'p' ? 6 : 4 });
    };
    for (const raw of String(markdown).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || /^-{3,}$/.test(line) || /^\|?\s*:?-{2,}/.test(line)) continue;
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) { push(clean(h[2]), h[1].length <= 1 ? 'h1' : 'h2'); continue; }
      const li = line.match(/^(?:[-*+]|\d+[.)])\s+(.*)$/);
      if (li) { push(clean(li[1]), 'li'); continue; }
      if (line.startsWith('|')) { push(clean(line.split('|').map(c => c.trim()).filter(Boolean).join('  ·  ')), 'p'); continue; }
      if (line.startsWith('>')) { push(clean(line.replace(/^>\s?/, '')), 'p'); continue; }
      push(clean(line), 'p');
    }
    // impagina: colonna sinistra poi destra
    const pages = []; let page = [[], []], col = 0, y = TOP;
    for (const r of rows) {
      const h = r.gap ?? r.lh;
      if (y + h > BOTTOM) { col++; y = TOP; if (col > 1) { pages.push(page); page = [[], []]; col = 0; } if (r.gap) continue; }
      page[col].push({ ...r, y }); y += h;
    }
    if (page[0].length || page[1].length) pages.push(page);
    return pages.length ? pages : [[[], []]];
  }
  function drawDocument() {
    ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#202740'; ctx.fillRect(0, 0, W, 72);
    ctx.fillStyle = '#ff7048'; ctx.fillRect(0, 72, W, 5);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 26px Segoe UI'; wrap(state.title ?? '', 40, 34, 900, 28, 1);
    ctx.fillStyle = '#c7cde0'; ctx.font = '500 17px Segoe UI'; ctx.fillText(`${state.author ?? ''}${state.status ? ' · ' + state.status : ''}`, 40, 60);
    ctx.fillStyle = '#ffc83d'; ctx.font = '800 20px Segoe UI'; ctx.textAlign = 'right'; ctx.fillText(`${(state.page ?? 0) + 1} / ${docPages.length}`, W - 40, 46); ctx.textAlign = 'left';
    const page = docPages[state.page ?? 0] ?? [[], []];
    page.forEach((col, c) => {
      for (const r of col) {
        if (r.gap) continue;
        ctx.font = r.font; ctx.fillStyle = r.style === 'h1' ? '#1f3fc4' : r.style === 'h2' ? '#5f3fc8' : '#141a2e';
        if (r.bullet) { ctx.fillStyle = '#ff7048'; ctx.beginPath(); ctx.arc(COLS[c] + 6, r.y - 6, 4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#202740'; }
        ctx.fillText(r.text, COLS[c] + r.indent, r.y);
      }
    });
    ctx.fillStyle = '#ecdcc6'; ctx.fillRect(W / 2 - 1, TOP - 10, 2, BOTTOM - TOP);
  }

  function stopVideo() { if (video) { video.pause(); video.removeAttribute('src'); video.load(); video = null; } material.map = canvasTex; material.needsUpdate = true; }

  redraw();
  window.addEventListener('facility-meeting', e => { stopVideo(); state = { mode: 'meeting', ...e.detail }; redraw(); });
  return {
    show(detail) { stopVideo(); state = { mode: 'meeting', ...detail }; redraw(); },
    idle() { stopVideo(); state = { mode: 'idle' }; redraw(); },
    /** Proietta un video (es. /media/facility-hq-3d.mp4). Ritorna una Promise che si risolve quando parte. */
    showVideo(url) {
      stopVideo(); state = { ...state, mode: 'video' };
      video = document.createElement('video'); video.src = url; video.loop = true; video.muted = true; video.playsInline = true; video.crossOrigin = 'anonymous';
      const tex = new THREE.VideoTexture(video); tex.colorSpace = THREE.SRGBColorSpace;
      material.map = tex; material.needsUpdate = true;
      return video.play();
    },
    /** Proietta un documento (Markdown). Ritorna il numero di pagine. */
    showDocument({ title, author, status, markdown, page = 0 }) {
      stopVideo(); docPages = layoutDocument(markdown);
      state = { mode: 'document', title, author, status, page: Math.min(page, docPages.length - 1) }; redraw();
      return docPages.length;
    },
    page(n) { if (state.mode !== 'document') return 0; state.page = Math.max(0, Math.min(docPages.length - 1, n)); redraw(); return state.page; },
    get pages() { return docPages.length; },
    /** Dati per inquadrare lo schermo da vicino. */
    frame: { center: new THREE.Vector3(center.x, center.y, box.max.z + .012), width: size.x, height: size.y, normal: new THREE.Vector3(0, 0, 1) },
    get mode() { return state.mode; },
  };
}
