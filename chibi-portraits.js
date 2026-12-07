// Ritratti dei personaggi chibi, disegnati una volta con three.js e riusati come immagini (data URL).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createChibi, TEAM_LOOKS } from './chibi-character.js';

// disegna i personaggi indicati alla dimensione richiesta (pixel) e li mette nella mappa
function draw(codes, size, into) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return into; }
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .6;
  scene.add(new THREE.HemisphereLight(0xfff3e4, 0x9b7656, 1.1));
  const key = new THREE.DirectionalLight(0xffe7c8, 2.2); key.position.set(1.5, 3, 4); scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 1, .1, 20);
  for (const code of codes) {
    const look = TEAM_LOOKS[code]; if (!look) continue;
    const c = createChibi(look); c.animate('idle', 0); c.parts.head.rotation.set(0, 0, 0);
    scene.add(c.object);
    const h = look.height ?? 1;
    camera.position.set(.3 * h, 1.36 * h, 1.8 * h); camera.lookAt(0, 1.22 * h, 0);
    renderer.render(scene, camera);
    into.set(code, renderer.domElement.toDataURL('image/png'));
    scene.remove(c.object);
  }
  renderer.dispose();
  return into;
}

const portraits = new Map();
export function makePortraits() { return portraits.size ? portraits : draw(Object.keys(TEAM_LOOKS), 176, portraits); }
export const portrait = code => makePortraits().get(code) ?? null;

// ritratto grande e nitido (per il video di consegna): disegnato solo quando serve
const large = new Map();
export function portraitLarge(code) {
  if (!large.has(code)) draw([code], 420, large);
  return large.get(code) ?? portrait(code);
}
