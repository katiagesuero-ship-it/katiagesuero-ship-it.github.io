// Personaggi "chibi" originali di FacilITy: testa grande, occhi espressivi, vestiti nei colori del brand.
// Costruiti con forme morbide di three.js (nessun asset esterno) e animati via codice.
// Origine ai piedi, il personaggio guarda verso +Z. Pose: idle, walk, sit_type, coffee, talk, wave.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const geoCache = new Map();
const g = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
const matCache = new Map();
const m = (color, rough = .7, extra = {}) => {
  const key = color + rough + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }));
  return matCache.get(key);
};
const mesh = (geo, mat, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) => {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(...pos); o.scale.set(...scale); o.rotation.set(...rot);
  o.castShadow = true; o.receiveShadow = true;
  return o;
};
const sphere = (r, seg = 24) => g('s' + r + seg, () => new THREE.SphereGeometry(r, seg, Math.round(seg * .75)));
const capsule = (r, l) => g('c' + r + l, () => new THREE.CapsuleGeometry(r, l, 6, 16));
const rbox = (x, y, z, r) => g(`b${x}${y}${z}${r}`, () => new RoundedBoxGeometry(x, y, z, 3, r));

/* Esempio di specifica:
 { skin:'#f2c4a0', hair:'#5a3424', hairStyle:'bun', top:'#ff8a66', topStyle:'cardigan', inner:'#f6efe4',
   bottom:'#2e3450', shoes:'#f6efe4', eyes:'#2b2236', glasses:false, accessory:'badge', height:1 } */
export function createChibi(spec) {
  const s = { skin: '#f0c19c', hair: '#3b2a22', hairStyle: 'short', top: '#5c7be8', topStyle: 'tee', inner: '#f6efe4',
    bottom: '#2e3450', shoes: '#ffffff', eyes: '#2b2236', glasses: false, height: 1, ...spec };
  const skin = m(s.skin, .8), hair = m(s.hair, .75), top = m(s.top, .78), inner = m(s.inner, .8), bottom = m(s.bottom, .8),
    shoe = m(s.shoes, .6), dark = m(s.eyes, .3), white = m('#ffffff', .2), blush = m('#ff8f8f', .9, { transparent: true, opacity: .45 });

  const root = new THREE.Group(); root.name = 'CHIBI_' + (s.name ?? '');
  const body = new THREE.Group(); root.add(body);               // si abbassa quando si siede
  const hips = new THREE.Group(); hips.position.y = .44; body.add(hips);

  // gambe (pivot all'anca) con scarpe
  const leg = side => {
    const p = new THREE.Group(); p.position.set(side * .1, 0, 0);
    p.add(mesh(capsule(.075, .22), bottom, [0, -.2, 0]));
    p.add(mesh(rbox(.15, .09, .22, .04), shoe, [0, -.4, .04]));
    hips.add(p); return p;
  };
  const legL = leg(-1), legR = leg(1);
  hips.add(mesh(rbox(.36, .14, .24, .07), bottom, [0, .02, 0]));   // bacino

  // busto
  const chest = new THREE.Group(); chest.position.y = .06; hips.add(chest);
  chest.add(mesh(capsule(.19, .22), top, [0, .24, 0], [1.08, 1, .84]));
  if (s.topStyle === 'cardigan' || s.topStyle === 'blazer') {
    chest.add(mesh(rbox(.1, .3, .04, .02), inner, [0, .27, .155]));          // camicia visibile davanti
    for (const x of [-1, 1]) chest.add(mesh(rbox(.06, .2, .03, .015), top, [x * .07, .33, .16], [1, 1, 1], [0, 0, x * .35]));
    if (s.topStyle === 'blazer') chest.add(mesh(sphere(.018, 10), m('#d9a441', .3, { metalness: .6 }), [0, .2, .17]));
  }
  if (s.topStyle === 'hoodie') {
    chest.add(mesh(g('hood', () => new THREE.TorusGeometry(.13, .05, 10, 24)), top, [0, .48, -.05], [1.1, 1, 1], [Math.PI / 2.4, 0, 0]));
    chest.add(mesh(rbox(.2, .09, .04, .02), m(s.inner, .8), [0, .14, .155]));  // tasca
    for (const x of [-1, 1]) chest.add(mesh(capsule(.008, .1), white, [x * .045, .36, .165]));
  }
  if (s.topStyle === 'tee') chest.add(mesh(g('collar', () => new THREE.TorusGeometry(.075, .018, 8, 20)), inner, [0, .47, .03], [1, 1, 1], [Math.PI / 2, 0, 0]));
  if (s.accessory === 'badge') chest.add(mesh(rbox(.07, .05, .015, .008), m('#ffc83d', .5), [-.1, .33, .165]));
  if (s.accessory === 'headset') { /* aggiunto sulla testa più sotto */ }

  // braccia (pivot alla spalla) con mani
  const arm = side => {
    const p = new THREE.Group(); p.position.set(side * .25, .42, 0);
    p.add(mesh(capsule(.06, .15), top, [0, -.13, 0]));
    p.add(mesh(sphere(.065, 16), skin, [0, -.27, 0]));
    chest.add(p); return p;
  };
  const armL = arm(-1), armR = arm(1);

  // testa
  const head = new THREE.Group(); head.position.y = .5; chest.add(head);
  head.add(mesh(capsule(.05, .04), skin, [0, .02, 0]));                     // collo
  const face = new THREE.Group(); face.position.y = .3; head.add(face);
  face.add(mesh(sphere(.3, 32), skin, [0, 0, 0], [1, .93, .96]));
  for (const x of [-1, 1]) face.add(mesh(sphere(.06, 12), skin, [x * .29, -.01, 0], [.6, 1, .8]));   // orecchie
  const eyes = new THREE.Group(); face.add(eyes);
  for (const x of [-1, 1]) {
    eyes.add(mesh(sphere(.05, 16), dark, [x * .105, -.02, .262], [.85, 1.15, .45]));
    eyes.add(mesh(sphere(.016, 10), white, [x * .105 + .015, .008, .283]));                         // riflesso
    face.add(mesh(capsule(.012, .05), hair, [x * .105, .085, .265], [1, 1, 1], [0, 0, Math.PI / 2 + x * .15]));  // sopracciglia
    face.add(mesh(sphere(.045, 12), blush, [x * .17, -.085, .235], [1, .6, .3]));                     // guance
  }
  face.add(mesh(g('smile', () => new THREE.TorusGeometry(.035, .009, 8, 16, Math.PI)), m('#9b3b3b', .5), [0, -.1, .27], [1, 1, 1], [0, 0, Math.PI]));
  face.add(mesh(sphere(.022, 10), m(s.skin, .8), [0, -.04, .29], [1, .8, .7]));                       // naso
  if (s.glasses) {
    const frame = m(s.glassesColor ?? '#3a2e2a', .4);
    for (const x of [-1, 1]) face.add(mesh(g('lens', () => new THREE.TorusGeometry(.065, .01, 8, 24)), frame, [x * .105, -.015, .285]));
    face.add(mesh(capsule(.006, .05), frame, [0, -.01, .29], [1, 1, 1], [0, 0, Math.PI / 2]));
  }
  addHair(face, hair, s.hairStyle, s);
  if (s.accessory === 'headset') {
    const band = m('#2e3450', .4);
    face.add(mesh(g('band', () => new THREE.TorusGeometry(.31, .018, 8, 32, Math.PI)), band, [0, .02, 0], [1, 1.05, 1]));
    for (const x of [-1, 1]) face.add(mesh(rbox(.06, .1, .09, .025), band, [x * .31, -.02, 0]));
  }

  root.scale.setScalar(s.height ?? 1);
  root.traverse(o => { if (o.isMesh) o.userData.chibiRoot = root; });

  const parts = { body, hips, chest, head, face, eyes, legL, legR, armL, armR };
  const prop = { mug: null };
  let blink = 1.5 + Math.random() * 3, phase = Math.random() * 10;

  function holdMug(on) {
    if (on && !prop.mug) {
      prop.mug = new THREE.Group();
      prop.mug.add(mesh(g('mug', () => new THREE.CylinderGeometry(.05, .045, .1, 16)), m(s.mug ?? '#ffffff', .5), [0, 0, 0]));
      prop.mug.add(mesh(g('mugh', () => new THREE.TorusGeometry(.03, .01, 6, 12)), m(s.mug ?? '#ffffff', .5), [.055, 0, 0], [1, 1, 1], [0, 0, 0]));
      prop.mug.position.set(0, -.31, .07); armR.add(prop.mug);
    }
    if (prop.mug) prop.mug.visible = on;
  }

  // ---------- animazione ----------
  function animate(pose, dt) {
    phase += dt; blink -= dt;
    const t = phase;
    // reset
    body.position.set(0, 0, 0); body.rotation.set(0, 0, 0);
    hips.rotation.set(0, 0, 0); chest.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    for (const p of [legL, legR, armL, armR]) p.rotation.set(0, 0, 0);
    armL.rotation.z = .12; armR.rotation.z = -.12;
    holdMug(pose === 'coffee');
    const breathe = Math.sin(t * 2) * .012;
    chest.scale.set(1, 1 + breathe, 1);

    if (pose === 'walk' || pose === 'run') {
      const f = pose === 'run' ? 13 : 8.5, sw = Math.sin(t * f) * (pose === 'run' ? .75 : .55);
      legL.rotation.x = sw; legR.rotation.x = -sw;
      armL.rotation.x = -sw * .9; armR.rotation.x = sw * .9;
      body.position.y = Math.abs(Math.cos(t * f)) * .035;
      chest.rotation.y = sw * .08; head.rotation.z = sw * .04;
    } else if (pose === 'sit_type') {
      body.position.y = .08;                  // seduta (sedile a ~0,5 m)
      legL.rotation.x = legR.rotation.x = -1.45;
      armL.rotation.x = armR.rotation.x = -1.05;
      armL.rotation.z = .22; armR.rotation.z = -.22;
      armL.rotation.x += Math.sin(t * 14) * .06; armR.rotation.x += Math.sin(t * 14 + 1.7) * .06;
      head.rotation.x = .08 + Math.sin(t * .7) * .03; head.rotation.y = Math.sin(t * .4) * .12;
    } else if (pose === 'sit_talk') {
      body.position.y = .08; legL.rotation.x = legR.rotation.x = -1.45;
      armR.rotation.x = -.9 + Math.sin(t * 3) * .25; armR.rotation.z = -.3; armL.rotation.x = -.6;
      head.rotation.y = Math.sin(t * 1.3) * .18; head.rotation.x = Math.sin(t * 4) * .04;
    } else if (pose === 'sit') {
      body.position.y = .08; legL.rotation.x = legR.rotation.x = -1.45;
      armL.rotation.x = armR.rotation.x = -.5;
    } else if (pose === 'coffee') {
      const sip = (Math.sin(t * .9) + 1) / 2, lift = sip > .85 ? (sip - .85) / .15 : 0;
      armR.rotation.x = -1.2 - lift * .7; armR.rotation.z = -.35 + lift * .15;
      head.rotation.x = -lift * .15; head.rotation.z = Math.sin(t * .8) * .05;
    } else if (pose === 'talk') {
      armR.rotation.x = -.6 + Math.sin(t * 3) * .25; armR.rotation.z = -.3;
      armL.rotation.x = -.3 + Math.sin(t * 2.3) * .15;
      head.rotation.y = Math.sin(t * 1.3) * .15; head.rotation.x = Math.sin(t * 4) * .04;
      chest.rotation.y = Math.sin(t * 1.1) * .06;
    } else if (pose === 'wave') {
      armR.rotation.z = 2.6 + Math.sin(t * 7) * .25; armR.rotation.x = -.15;
      head.rotation.z = .08; chest.rotation.z = -.04;
    } else { // idle
      head.rotation.y = Math.sin(t * .5) * .2; head.rotation.z = Math.sin(t * .37) * .04;
      armL.rotation.x = Math.sin(t * 2) * .03; armR.rotation.x = -Math.sin(t * 2) * .03;
    }
    if (prop.mug?.visible) { prop.mug.rotation.x = -armR.rotation.x; prop.mug.rotation.z = -armR.rotation.z; } // tazza sempre dritta
    // sbattere le palpebre
    if (blink < 0) { eyes.scale.y = .12; if (blink < -.12) blink = 2.5 + Math.random() * 3.5; } else eyes.scale.y = 1;
  }
  return { object: root, parts, animate, spec: s };
}

// ---------- acconciature ----------
function addHair(face, mat, style, s) {
  const add = (geo, pos, scale = [1, 1, 1], rot = [0, 0, 0]) => face.add(mesh(geo, mat, pos, scale, rot));
  const cap = (theta = .55, tilt = -.35) => add(g('cap' + theta, () => new THREE.SphereGeometry(.318, 32, 20, 0, Math.PI * 2, 0, Math.PI * theta)), [0, .015, -.01], [1, .96, 1], [tilt, 0, 0]);
  const fringe = (n = 5, y = .17) => { for (let i = 0; i < n; i++) { const a = (i / (n - 1) - .5) * 1.6; add(sphere(.09, 14), [Math.sin(a) * .22, y - Math.abs(a) * .06, Math.cos(a) * .2], [1.1, .7, .7], [0, a, (i - (n - 1) / 2) * .2]); } };
  switch (style) {
    case 'bun': cap(.58); fringe(4, .19); add(sphere(.13, 20), [0, .3, -.12]); add(g('bunring', () => new THREE.TorusGeometry(.09, .025, 8, 20)), [0, .25, -.1], [1, 1, 1], [1.1, 0, 0]); break;
    case 'bob': cap(.62, -.2); fringe(5, .17); for (const x of [-1, 1]) add(capsule(.11, .18), [x * .25, -.08, -.03], [1, 1, .9]); add(capsule(.15, .16), [0, -.05, -.16], [1.4, 1, .8]); break;
    case 'long': cap(.6, -.2); fringe(5, .17); add(capsule(.2, .38), [0, -.22, -.14], [1.25, 1, .7]); break;
    case 'ponytail': cap(.58); fringe(4, .19); add(capsule(.08, .3), [0, .02, -.36], [1, 1, 1], [.5, 0, 0]); break;
    case 'curly': cap(.56); for (let i = 0; i < 22; i++) { const a = i * 2.4, r = .25 + (i % 3) * .03, y = .05 + (i % 5) * .05; add(sphere(.085, 12), [Math.cos(a) * r, y, Math.sin(a) * r - .02]); } break;
    case 'messy': cap(.52); for (let i = 0; i < 9; i++) { const a = (i / 8 - .5) * 2.4; add(g('spike', () => new THREE.ConeGeometry(.08, .2, 10)), [Math.sin(a) * .2, .25, Math.cos(a) * .12], [1, 1, 1], [Math.cos(a) * .7 - .2, 0, -Math.sin(a) * .7]); } break;
    case 'hood': { cap(.5); fringe(3, .2); face.add(mesh(g('hoodshell', () => new THREE.SphereGeometry(.36, 32, 20, 0, Math.PI * 2, 0, Math.PI * .62)), m(s.top, .8), [0, 0, -.04], [1, 1, 1.02], [-.55, 0, 0])); break; }
    default: cap(.5); fringe(4, .2); // short
  }
}

// ---------- squadra FacilITy ----------
// Aspetto di ogni persona (originale). Colori dal brand: blu #5c7be8, corallo #ff8a66, giallo #ffc83d, viola #9a80e3.
export const TEAM_LOOKS = {
  BOSS:        { name: 'Boss', skin: '#ecbd98', hair: '#3b2a22', hairStyle: 'bob', top: '#2e3450', topStyle: 'blazer', inner: '#ffc83d', bottom: '#2e3450', shoes: '#ff8a66', mug: '#ffc83d', height: 1.04 },
  SECRETARY:   { name: 'Claudia', role: 'Segretaria di direzione', skin: '#f3cba8', hair: '#7a3b26', hairStyle: 'bun', top: '#ff8a66', topStyle: 'cardigan', inner: '#f6efe4', bottom: '#2e3450', shoes: '#c9603f', glasses: true, glassesColor: '#7a3b26', accessory: 'headset', mug: '#ffc83d' },
  'DIR-001':   { name: 'Alex', skin: '#d9a47e', hair: '#2b211c', hairStyle: 'short', top: '#5c7be8', topStyle: 'blazer', inner: '#f6efe4', bottom: '#2e3450', shoes: '#2e3450', height: 1.04 },
  'PM-001':    { name: 'Victoria', skin: '#f0c19c', hair: '#c98a3e', hairStyle: 'bob', top: '#ff8a66', topStyle: 'blazer', inner: '#f6efe4', bottom: '#2e3450', shoes: '#ff8a66', accessory: 'badge' },
  'FIN-001':   { name: 'Leonardo', skin: '#e3b08b', hair: '#4a3426', hairStyle: 'short', top: '#2e3450', topStyle: 'blazer', inner: '#c7d3fa', bottom: '#5a6684', shoes: '#4a3426', glasses: true, height: 1.03 },
  'LEG-001':   { name: 'Diana', skin: '#c48b66', hair: '#1f1a2e', hairStyle: 'long', top: '#9a80e3', topStyle: 'blazer', inner: '#f6efe4', bottom: '#2e3450', shoes: '#9a80e3' },
  'DEV-001':   { name: 'Max', skin: '#e0ac85', hair: '#2b211c', hairStyle: 'messy', top: '#2e3450', topStyle: 'hoodie', inner: '#5c7be8', bottom: '#5a6684', shoes: '#ff8a66', mug: '#5c7be8', height: 1.05 },
  'DB-001':    { name: 'Ada', skin: '#8e5c43', hair: '#1a1410', hairStyle: 'bun', top: '#ffc83d', topStyle: 'tee', inner: '#2e3450', bottom: '#2e3450', shoes: '#ffffff', glasses: true },
  'SEC-001':   { name: 'Ghost', skin: '#b47b5b', hair: '#171d30', hairStyle: 'hood', top: '#2e3450', topStyle: 'hoodie', inner: '#9a80e3', bottom: '#171d30', shoes: '#9a80e3', accessory: 'headset', height: 1.06 },
  'QA-001':    { name: 'Nina', skin: '#f3cba8', hair: '#e0b45c', hairStyle: 'ponytail', top: '#ff8a66', topStyle: 'tee', inner: '#ffffff', bottom: '#5c7be8', shoes: '#ffffff', glasses: true },
  'UX-001':    { name: 'Luna', skin: '#a8714f', hair: '#1f1a2e', hairStyle: 'curly', top: '#9a80e3', topStyle: 'tee', inner: '#ffc83d', bottom: '#f6efe4', shoes: '#9a80e3', mug: '#ff8a66' },
  'RND-001':   { name: 'Ethan', skin: '#f0c19c', hair: '#b5652f', hairStyle: 'messy', top: '#ffc83d', topStyle: 'hoodie', inner: '#2e3450', bottom: '#2e3450', shoes: '#5c7be8', height: 1.04 },
  'SKL-001':   { name: 'Emma', skin: '#f3cba8', hair: '#8a5a3c', hairStyle: 'long', top: '#5c7be8', topStyle: 'cardigan', inner: '#ffc83d', bottom: '#f6efe4', shoes: '#ff8a66' },
  'ARC-001':   { name: 'Oliver', skin: '#c99272', hair: '#3b2a22', hairStyle: 'short', top: '#9a80e3', topStyle: 'cardigan', inner: '#f6efe4', bottom: '#2e3450', shoes: '#3b2a22', glasses: true, height: 1.03 },
  'MKT-001':   { name: 'Maya', skin: '#8e5c43', hair: '#2b211c', hairStyle: 'curly', top: '#ff8a66', topStyle: 'tee', inner: '#9a80e3', bottom: '#ffc83d', shoes: '#ffffff' },
  'BUS-001':   { name: 'Daniel', skin: '#c48b66', hair: '#1a1410', hairStyle: 'short', top: '#ffc83d', topStyle: 'blazer', inner: '#2e3450', bottom: '#2e3450', shoes: '#2e3450', height: 1.06 },
  'COM-001':   { name: 'Sofia', skin: '#e8b591', hair: '#6b2f2a', hairStyle: 'ponytail', top: '#9a80e3', topStyle: 'cardigan', inner: '#ff8a66', bottom: '#2e3450', shoes: '#ff8a66', accessory: 'headset' },
  'OFF-001':   { name: 'Chloe', skin: '#f0c19c', hair: '#d9a441', hairStyle: 'bob', top: '#ffc83d', topStyle: 'cardigan', inner: '#ffffff', bottom: '#5c7be8', shoes: '#ffc83d', accessory: 'badge' },
};
