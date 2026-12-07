// Aspetto "cozy" del Campus: luce calda e morbida, ambiente riflesso, occlusione ambientale (ombre di contatto),
// bagliore delle lampade, vignettatura ed effetto diorama nella vista dall'alto.
// Tutti gli effetti sono inclusi in three.js (nessun download). La qualità si adatta alla GPU:
//   alta  = ombre di contatto + bagliore + diorama   media = bagliore + diorama   bassa = rendering diretto
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';

const LEVELS = ['bassa', 'media', 'alta'];
const STORE = 'facility-campus-quality';

export function createCozyLook({ scene, camera, renderer, host, model, cozy = true, lights = {} }) {
  // ---------- luce e atmosfera ----------
  const warmSky = new THREE.Color(cozy ? 0xf4e8d8 : 0xdce3ef);
  scene.background = warmSky;
  scene.fog = new THREE.Fog(warmSky, 70, 190);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = cozy ? 0.45 : 0.35;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cozy ? 0.95 : 1.08;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene.traverse(o => { if (o.isHemisphereLight) { o.color.set(0xfff3e4); o.groundColor.set(0x9b7656); o.intensity = cozy ? 0.9 : 1.5; } });
  const sun = lights.sun;
  if (sun) {
    sun.color.set(0xffe1b8);
    sun.intensity = cozy ? 2.9 : 3.0;
    sun.position.set(-30, 38, 26);
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
    scene.add(sun.target);
  }
  if (lights.fill) { lights.fill.color.set(0xb9c9ff); lights.fill.intensity = cozy ? 0.55 : 1.0; }
  const overviewShadow = sun ? { l: sun.shadow.camera.left, r: sun.shadow.camera.right, t: sun.shadow.camera.top, b: sun.shadow.camera.bottom } : null;

  // ---------- materiali ----------
  model.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m) continue;
      if (m.transparent) { m.depthWrite = false; m.envMapIntensity = .5; o.castShadow = false; }
      if (/BULB|SKY|SCREEN/.test(m.name)) { o.castShadow = false; m.toneMapped = true; }
      if (/BULB/.test(m.name)) m.emissiveIntensity = Math.max(m.emissiveIntensity, 3);
      if (/RUG|FLOOR_ZONE|PLANK/.test(o.name)) o.castShadow = false;
    }
  });

  // lampade a sospensione vicine alla camera (in camminata coprirebbero la vista)
  const hanging = [];
  model.traverse(o => { if (o.isMesh && /_PENDANT_d+_/.test(o.name)) hanging.push({ o, p: new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()) }); });
  function hideNearLamps(walking) {
    for (const { o, p } of hanging) o.visible = !walking || p.distanceTo(camera.position) > 3.4;
  }

  // ---------- post-processing ----------
  const size = new THREE.Vector2();
  let composer = null, passes = {};
  let quality = readQuality();
  const auto = { on: quality === 'auto', frames: 0, time: 0, checked: 0 };
  let level = quality === 'auto' ? 'alta' : quality;

  function build() {
    composer?.dispose?.();
    composer = null; passes = {};
    renderer.setPixelRatio(Math.min(devicePixelRatio, level === 'alta' ? 1.25 : 1));
    renderer.getSize(size);
    if (level === 'bassa') return;
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    if (level === 'alta') {
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 0.85;
      composer.addPass(ao); passes.ao = ao;
    }
    // soglia alta: brillano solo lampadine, finestre e schermi, non le pareti chiare
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.6, 1.6);
    composer.addPass(bloom); passes.bloom = bloom;
    const h = new ShaderPass(HorizontalTiltShiftShader), v = new ShaderPass(VerticalTiltShiftShader);
    composer.addPass(h); composer.addPass(v); passes.tilt = [h, v];
    const vignette = new ShaderPass(VignetteShader);
    vignette.uniforms.offset.value = 0.95; vignette.uniforms.darkness.value = 0.55;
    composer.addPass(vignette); passes.vignette = vignette;
    applyScreenView();
    composer.addPass(new OutputPass());
    resize();
  }
  function resize() {
    renderer.getSize(size);
    if (!composer) return;
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(size.x, size.y);
  }
  function setTilt(walking) {
    if (!passes.tilt) return;
    const [h, v] = passes.tilt;
    const amount = walking ? 0 : 1.4;   // diorama solo nella vista dall'alto
    h.enabled = v.enabled = amount > 0;
    h.uniforms.h.value = amount / size.x;
    v.uniforms.v.value = amount / size.y;
    h.uniforms.r.value = v.uniforms.r.value = 0.52;
  }

  // ombre nitide vicino al Boss quando cammina
  function followShadow(p) {
    if (!sun) return;
    const s = sun.shadow.camera;
    if (s.left !== -14) { s.left = -14; s.right = 14; s.top = 14; s.bottom = -14; s.updateProjectionMatrix(); }
    sun.target.position.set(p.x, 0, p.z);
    sun.position.set(p.x - 30, 38, p.z + 26);
  }
  function overviewShadows() {
    if (!sun || sun.shadow.camera.left === overviewShadow.l) return;
    Object.assign(sun.shadow.camera, { left: overviewShadow.l, right: overviewShadow.r, top: overviewShadow.t, bottom: overviewShadow.b });
    sun.shadow.camera.updateProjectionMatrix();
    sun.target.position.set(0, 0, 0); sun.position.set(-30, 38, 26);
  }

  // abbassa la qualità se la GPU fatica (misura per 3 s, poi ricontrolla ogni 10 s per 2 volte)
  function autoTune(dt) {
    if (!auto.on || auto.checked >= 3) return;
    auto.frames++; auto.time += dt;
    const window = auto.checked === 0 ? 3 : 10;
    if (auto.time < window) return;
    const fps = auto.frames / auto.time;
    auto.frames = 0; auto.time = 0; auto.checked++;
    const i = LEVELS.indexOf(level);
    if (fps < 24 && i > 0) { level = LEVELS[i - 1]; build(); console.info(`Campus: ${Math.round(fps)} fps, qualità ${level}`); }
  }

  // guardando il maxischermo: niente ombre di contatto, bagliore e vignettatura (lo schermo resta nitido e bianco)
  let screenView = false;
  function applyScreenView() { for (const p of [passes.ao, passes.bloom, passes.vignette]) if (p) p.enabled = !screenView; }
  window.addEventListener('facility-screen-view', e => { screenView = !!e.detail?.active; applyScreenView(); });
  build();
  let walkingBefore = null;
  return {
    get quality() { return quality === 'auto' ? `auto (${level})` : quality; },
    resize,
    followShadow,
    render(dt, { walking = false } = {}) {
      if (walking !== walkingBefore) { setTilt(walking); if (!walking) overviewShadows(); walkingBefore = walking; }
      if (walking || walkingBefore) hideNearLamps(walking);
      autoTune(dt);
      if (composer) composer.render(dt); else renderer.render(scene, camera);
    },
    setQuality(q) {
      quality = q; auto.on = q === 'auto'; auto.checked = 0; auto.frames = 0; auto.time = 0;
      level = q === 'auto' ? 'alta' : q;
      try { localStorage.setItem(STORE, q); } catch { }
      build(); walkingBefore = null;
      return this.quality;
    },
  };
}
function readQuality() {
  try { const q = localStorage.getItem(STORE); if (q === 'auto' || LEVELS.includes(q)) return q; } catch { }
  return 'auto';
}
