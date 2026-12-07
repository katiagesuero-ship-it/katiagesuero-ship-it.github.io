// Anteprima dei personaggi chibi: tre prototipi in pose diverse, con la stessa luce del Campus.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createChibi, TEAM_LOOKS } from './chibi-character.js';

const host = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
host.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4e8d8);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .5;
scene.add(new THREE.HemisphereLight(0xfff3e4, 0x9b7656, .9));
const sun = new THREE.DirectionalLight(0xffe1b8, 2.6); sun.position.set(-3, 6, 5); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); sun.shadow.bias = -.0005; scene.add(sun);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, .1, 100);
camera.position.set(1.2, 2.1, 6.2); camera.lookAt(0, .85, 0);

const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .75 });
let parent = scene;
const box = (x, y, z, r, c, pos) => { const o = new THREE.Mesh(new RoundedBoxGeometry(x, y, z, 3, r), mat(c)); o.position.set(...pos); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
box(9, .1, 6, .04, '#ddb07e', [0, -.05, 0]);
box(3.2, .02, 2.2, .01, '#c7d3fa', [-.1, .01, .2]);
// scrivania e sedia per Max (girate verso la camera)
const deskSet = new THREE.Group(); deskSet.rotation.y = Math.PI - .35; deskSet.position.set(0, 0, -.2); scene.add(deskSet); parent = deskSet;
box(1.5, .07, .7, .03, '#d9a066', [0, .8, -.55]);
for (const x of [-.65, .65]) for (const z of [-.82, -.28]) box(.06, .78, .06, .02, '#b47a48', [x, .39, z]);
box(.62, .38, .04, .02, '#17204a', [0, 1.1, -.75]); box(.06, .25, .05, .02, '#a9afc2', [0, .92, -.75]);
box(.5, .03, .18, .01, '#ffffff', [0, .85, -.45]);
box(.55, .1, .55, .05, '#5c7be8', [0, .46, .12]); box(.55, .6, .1, .05, '#5c7be8', [0, .8, .4]);
parent = scene;
// pianta
const pot = new THREE.Mesh(new THREE.CylinderGeometry(.22, .18, .4, 24), mat('#d9805a')); pot.position.set(2.6, .2, -1.2); pot.castShadow = true; scene.add(pot);
for (let i = 0; i < 12; i++) { const a = i * 2.4, l = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat(['#4fa36f', '#2f8a5b', '#7cc08a'][i % 3])); l.scale.set(.14, .08, .32); l.position.set(2.6 + Math.cos(a) * .12, .6 + (i % 4) * .05, -1.2 + Math.sin(a) * .12); l.rotation.set(Math.sin(a) * .7, Math.cos(a) * .7, a); l.castShadow = true; scene.add(l); }

const pose = new URLSearchParams(location.search);
const cast = [
  ['SECRETARY', [-1.75, 0, .5], .35, pose.get('segretaria') ?? 'wave'],
  ['DEV-001', [0, .04, .1], Math.PI, pose.get('max') ?? 'sit_type'],
  ['UX-001', [1.75, 0, .6], -.45, pose.get('luna') ?? 'coffee'],
].map(([key, pos, rot, p]) => { const c = createChibi(TEAM_LOOKS[key]); c.object.position.set(...pos); c.object.rotation.y = rot; (key === 'DEV-001' ? deskSet : scene).add(c.object); return { c, p }; });

// ?tutti=1 : foto di gruppo con tutta la squadra
if (pose.get('tutti')) {
  for (const { c } of cast) c.object.visible = false; deskSet.visible = false;
  const keys = Object.keys(TEAM_LOOKS);
  keys.forEach((k, i) => {
    const row = i < 9 ? 0 : 1, n = row ? keys.length - 9 : 9, col = row ? i - 9 : i;
    const c = createChibi(TEAM_LOOKS[k]); c.object.position.set((col - (n - 1) / 2) * .95, 0, row ? -1.1 : .2); scene.add(c.object);
    cast.push({ c, p: k === 'SECRETARY' ? 'wave' : ['idle', 'talk', 'coffee', 'idle'][i % 4] });
  });
  camera.position.set(0, 2.4, 8.6); camera.fov = 38; camera.updateProjectionMatrix(); camera.lookAt(0, .8, -.4);
}
const clock = new THREE.Clock(); let frames = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05);
  for (const { c, p } of cast) c.animate(p, dt);
  renderer.render(scene, camera);
  if (++frames === 3) document.documentElement.dataset.ready = '1';
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
