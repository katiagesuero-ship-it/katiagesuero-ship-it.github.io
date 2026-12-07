// Modalità "Entra come Boss": il Boss cammina nel Campus in terza persona, entra nel suo ufficio,
// si siede alla scrivania e usa il PC (Direzione Rapida reale in un iframe dello stesso server).
// Nessuna azione aziendale viene avviata da questo modulo: è solo navigazione e interfaccia.
import * as THREE from 'three';
import { createChibi, TEAM_LOOKS } from './chibi-character.js';
import { createNavigator } from './campus-navigation.js';
import { createBossPc } from './boss-pc.js';
import { SECRETARY_AHEAD, OFFICE_REACH } from './office-layout.js';
import { travelRooms, travelCamera, travelTiming, easeInOut, prefersReducedMotion, pathLength, placeLabels } from './room-travel.js';

const RADIUS = 0.32;          // ingombro del Boss sul pavimento (m)
const WALK = 2.6, RUN = 5.2;  // velocità (m/s)
const DOOR_TRIGGER = 2.4;     // distanza a cui le porte si aprono
const CELL = 4;               // griglia spaziale per le collisioni

export function createBossWalkMode({ scene, camera, renderer, controls, model, host, roomName = id => id, onUpdate }) {
  model.updateMatrixWorld(true);
  const world = buildWorld(model);
  const boss = createBossAvatar();
  boss.visible = false;
  scene.add(boss);
  const ui = createUi(host);
  const desk = findDesk(model);
  const secretary = desk ? createSecretary(scene, world, desk) : null;
  const navigator = createNavigator(world.colliders);
  let talkTargets = () => [], doorOpeners = () => [];
  if (desk) addDeskScreens(scene, desk);

  const state = {
    active: false, mode: 'walk', // walk | sitting
    yaw: 0, pitch: 0.34, distance: 5.4,
    keys: new Set(), phase: 0, prompt: null, room: null,
    cameraTween: null, savedCamera: null,
    travel: null, // viaggio «Vai a…» in corso (mode = 'travel')
  };
  const travelFx = createTravelFx(scene, ui, world, roomName);
  const tmp = new THREE.Vector3(), head = new THREE.Vector3(), desired = new THREE.Vector3(), look = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();

  // ---------- input ----------
  const isTyping = e => e.target instanceof HTMLElement && (e.target.closest('input,textarea,select,[contenteditable]'));
  const onKeyDown = e => {
    if (!state.active || isTyping(e)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && !ui.gotoMenu.hidden) { e.preventDefault(); closeTravelMenu(true); return; }
    if (state.mode === 'travel') {
      if (k === 'escape') { e.preventDefault(); cancelTravel(); return; }
      if (k === 'e') return; // in cammino non si apre nulla per sbaglio
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) cancelTravel(); // il Boss riprende il comando
    }
    if (state.mode === 'screen' && (k === 'escape' || ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k))) { e.preventDefault(); leaveScreen(); return; }
    if (k === 'escape') { e.preventDefault(); if (pc.isOpen) pc.close(); else if (state.mode === 'sitting') standUp(); else exit(); return; }
    if (k === 'e' && !e.repeat) { e.preventDefault(); interact(); return; }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { state.keys.add(k); e.preventDefault(); }
  };
  const onKeyUp = e => state.keys.delete(e.key.toLowerCase());
  let drag = null;
  const onPointerDown = e => { if (state.active && state.mode === 'walk') drag = { x: e.clientX, y: e.clientY }; };
  const onPointerMove = e => {
    if (!drag) return;
    state.yaw -= (e.clientX - drag.x) * 0.005;
    state.pitch = THREE.MathUtils.clamp(state.pitch + (e.clientY - drag.y) * 0.004, 0.05, 1.25);
    drag = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = () => { drag = null; };
  const onWheel = e => {
    if (!state.active || state.mode !== 'walk') return;
    e.preventDefault();
    state.distance = THREE.MathUtils.clamp(state.distance + Math.sign(e.deltaY) * 0.6, 1.6, 9);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => state.keys.clear());
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  ui.exitButton.addEventListener('click', () => exit());
  ui.gotoButton.addEventListener('click', () => ui.gotoMenu.hidden ? openTravelMenu() : closeTravelMenu(true));
  ui.gotoMenu.addEventListener('click', e => { const id = e.target.closest('[data-room-id]')?.dataset.roomId; if (id) travelTo(id); });
  // visitatori nell'ufficio (convocati, in piedi di fronte alla scrivania: la seconda fila è a ~4.4 m) e PC del Boss
  const officeVisitors = () => desk ? talkTargets().filter(t => t.position.distanceTo(desk.seat) < OFFICE_REACH).map(t => ({ ...t, arrived: !window.facilityTeam?.missions().find(m => m.code === t.code && !m.arrived) })) : [];
  const pc = createBossPc(host.closest('.view') ?? host.parentElement, {
    onOff: () => pc.close(),
    onStand: opts => { standUp(); if (opts?.toDashboard) { exit(); document.querySelector('[data-view="dashboard"]')?.click(); } },
    visitors: officeVisitors,
  });
  ui.desktop = pc.el;
  ui.seated.addEventListener('click', e => {
    const act = e.target.closest('[data-seat]')?.dataset.seat;
    if (act === 'pc') pc.open();
    if (act === 'stand') standUp();
    const code = e.target.closest('[data-talk]')?.dataset.talk;
    if (code) code === 'SECRETARY' ? window.facilityClaudia?.open() : window.facilityTeamTalk?.open(code);
  });
  let seatedKey = '';
  function renderSeated() {
    const list = officeVisitors(), key = list.map(v => v.code + v.arrived).join();
    if (key === seatedKey && ui.seated.dataset.ready) return;
    seatedKey = key; ui.seated.dataset.ready = '1';
    ui.seated.querySelector('[data-visitors]').innerHTML = [{ code: 'SECRETARY', name: 'Claudia', arrived: true }, ...list]
      .map(v => `<button type="button" data-talk="${v.code}">💬 ${v.name}${v.arrived ? '' : ' (arriva)'}</button>`).join('');
  }

  // ---------- modalità ----------
  function enter() {
    if (state.active) return;
    state.active = true; state.mode = 'walk';
    state.savedCamera = { position: camera.position.clone(), target: controls.target.clone() };
    controls.enabled = false;
    boss.position.copy(world.spawn.position);
    boss.rotation.y = world.spawn.rotation;
    state.yaw = world.spawn.rotation + Math.PI;
    boss.visible = true;
    host.closest('.view')?.classList.add('walk-mode');
    ui.hud.hidden = false;
    renderer.domElement.focus?.();
    window.dispatchEvent(new CustomEvent('facility-walk', { detail: { active: true } }));
  }
  function exit() {
    if (!state.active) return;
    cancelTravel(); closeTravelMenu(); travelFx.clear();
    leaveScreen();
    if (state.mode === 'sitting') standUp();
    pc.close(); ui.seated.hidden = true;
    state.active = false; state.mode = 'walk'; state.keys.clear();
    boss.visible = false;
    for (const door of world.doors) setDoor(door, 0);
    host.closest('.view')?.classList.remove('walk-mode');
    ui.hud.hidden = true; ui.prompt.hidden = true;
    if (state.savedCamera) { camera.position.copy(state.savedCamera.position); controls.target.copy(state.savedCamera.target); }
    controls.enabled = true;
    window.dispatchEvent(new CustomEvent('facility-walk', { detail: { active: false } }));
  }
  function interact() {
    if (state.mode === 'sitting') { if (!pc.isOpen) pc.open(); return; }
    if (state.prompt?.action === 'sit') sitDown();
    if (state.prompt?.action === 'talk') { state.keys.clear(); window.facilityClaudia?.open(); }
    if (state.prompt?.action === 'meeting') { state.keys.clear(); window.facilityTeamTalk?.resume(); }
    if (state.prompt?.action === 'talk-employee') { state.keys.clear(); window.facilityTeamTalk?.open(state.prompt.code); }
  }
  function sitDown() {
    if (!desk) return;
    state.mode = 'sitting'; state.keys.clear();
    boss.position.set(desk.seat.x, 0, desk.seat.z);
    boss.rotation.y = desk.facing;
    poseSitting(boss);
    // vista in prima persona: il Boss vede la scrivania e chi è in ufficio
    const eye = desk.seat.clone().add(new THREE.Vector3(0, 1.92, 0)).addScaledVector(desk.back, 0.35);
    const across = desk.seat.clone().add(new THREE.Vector3(0, 1.15, 0)).addScaledVector(desk.back, -2.6);
    boss.visible = false;
    state.cameraTween = { from: camera.position.clone(), to: eye, lookFrom: currentLook(), lookTo: across, t: 0 };
    state.savedFov ??= camera.fov; camera.fov = 64; camera.updateProjectionMatrix();
    ui.prompt.hidden = true; ui.seated.hidden = false; seatedKey = ''; renderSeated();
  }
  function standUp() {
    if (state.mode !== 'sitting') return;
    pc.close(); ui.seated.hidden = true; boss.visible = true;
    if (state.savedFov) { camera.fov = state.savedFov; camera.updateProjectionMatrix(); state.savedFov = null; }
    state.mode = 'walk';
    boss.position.copy(desk.seat).addScaledVector(desk.back, 0.9);
    boss.position.y = 0;
    boss.rotation.y = desk.facing + Math.PI;
    state.yaw = desk.facing; // la camera guarda verso la scrivania alle spalle del Boss
    poseStanding(boss);
  }
  const currentLook = () => camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(3).add(camera.position);

  // ---------- «Vai a…»: il Boss sceglie una stanza e il suo avatar ci cammina ----------
  // Solo navigazione: nessuna chiamata al server, nessun agente fermato o avviato.
  function openTravelMenu() {
    if (!state.active) enter();
    const items = travelRooms(world.zones, roomName, state.room);
    ui.gotoMenu.innerHTML = `<p>Dove andiamo?</p><ul>${items.map(r =>
      `<li><button type="button" data-room-id="${r.id}"${r.here ? ' aria-current="true"' : ''}>${escapeHtml(r.name)}${r.here ? ' <small>sei qui</small>' : ''}</button></li>`).join('')}</ul>`;
    ui.gotoMenu.hidden = false; ui.gotoButton.setAttribute('aria-expanded', 'true');
    ui.gotoMenu.querySelector('button:not([aria-current])')?.focus({ preventScroll: true });
  }
  function closeTravelMenu(refocus = false) {
    if (ui.gotoMenu.hidden) return;
    ui.gotoMenu.hidden = true; ui.gotoButton.setAttribute('aria-expanded', 'false');
    if (refocus) renderer.domElement.focus?.();
  }
  function travelTo(id) {
    const zone = world.zones.find(z => z.id === id);
    if (!zone) return false;
    if (!state.active) enter();
    closeTravelMenu(true); cancelTravel(); leaveScreen();
    if (state.mode === 'sitting') standUp();
    pc.close();
    const goal = zone.box.getCenter(new THREE.Vector3()); goal.y = 0;
    const path = navigator.findPath(boss.position, goal);
    if (!path) return false;
    const reduced = prefersReducedMotion(window);
    const timing = travelTiming(pathLength(boss.position, path), { reduced });
    const w = renderer.domElement.clientWidth || innerWidth, h = renderer.domElement.clientHeight || innerHeight;
    const view = travelCamera(world.structure, { fovDeg: camera.fov, aspect: w / h, viewportHeight: h, minRoomSize: world.minRoomSize, far: camera.far });
    state.keys.clear(); state.mode = 'travel'; state.prompt = null; ui.prompt.hidden = true;
    state.travel = {
      id, path, index: 0, timing, phase: 'go', t: 0, reduced,
      view: { ...view, center: new THREE.Vector3(...view.center), dir: new THREE.Vector3(...view.position).sub(new THREE.Vector3(...view.center)).normalize() },
      from: camera.position.clone(), lookFrom: currentLook(), look: currentLook(),
    };
    travelFx.show(zone, timing);
    ui.room.textContent = `Verso ${roomName(id)}`;
    ui.hud.classList.add('walk-hud--travel');
    window.dispatchEvent(new CustomEvent('facility-room-travel', { detail: { room: id, state: 'start', follow: view.follow } }));
    return true;
  }
  function cancelTravel() {
    if (state.mode !== 'travel') return;
    state.mode = 'walk'; state.travel = null; state.room = undefined;
    ui.hud.classList.remove('walk-hud--travel');
    travelFx.fade();
  }
  function updateTravel(dt) {
    const tr = state.travel, v = tr.view;
    tr.t += dt;
    if (tr.phase === 'go') {
      let step = tr.timing.speed * dt, heading = null;
      while (step > 1e-6 && tr.index < tr.path.length) {
        const p = tr.path[tr.index], dx = p.x - boss.position.x, dz = p.z - boss.position.z, d = Math.hypot(dx, dz);
        if (d > 1e-4) heading = Math.atan2(dx, dz);
        if (d <= step) { boss.position.x = p.x; boss.position.z = p.z; step -= d; tr.index++; }
        else { boss.position.x += dx / d * step; boss.position.z += dz / d * step; step = 0; }
      }
      if (heading !== null) boss.rotation.y += shortestAngle(boss.rotation.y, heading) * Math.min(1, dt * 10);
      poseWalking(boss, 1, tr.timing.speed > 4);
      // vista a torre: tutta la struttura, oppure (torre troppo grande) la camera segue l'avatar senza allontanarsi
      const lookAt = v.follow ? tmp.copy(boss.position) : v.center;
      desired.copy(lookAt).addScaledVector(v.dir, v.distance);
      const e = tr.timing.overview ? easeInOut(Math.min(1, tr.t / tr.timing.overview)) : 1;
      camera.position.lerpVectors(tr.from, desired, e);
      tr.look.lerpVectors(tr.lookFrom, lookAt, e);
      camera.lookAt(tr.look);
      if (tr.index >= tr.path.length) {
        // arrivo: la camera si avvicina dolcemente alle spalle del Boss, nella stanza evidenziata
        poseWalking(boss, 0);
        state.yaw = boss.rotation.y + Math.PI; state.pitch = 0.42; state.distance = 5.4;
        Object.assign(tr, { phase: 'arrive', t: 0, from: camera.position.clone(), lookFrom: tr.look.clone() });
        travelFx.arrive();
      }
      return;
    }
    const target = thirdPersonCamera(), lookTo = look.set(head.x, head.y + 0.45, head.z);
    const e = tr.timing.arrive ? easeInOut(Math.min(1, tr.t / tr.timing.arrive)) : 1;
    camera.position.lerpVectors(tr.from, target, e);
    camera.lookAt(tr.look.lerpVectors(tr.lookFrom, lookTo, e));
    if (e >= 1) {
      const id = tr.id;
      cancelTravel();
      window.dispatchEvent(new CustomEvent('facility-room-travel', { detail: { room: id, state: 'arrived' } }));
    }
  }
  // posizione della camera in terza persona, accorciata se un muro si mette in mezzo (aggiorna `head`)
  function thirdPersonCamera() {
    head.copy(boss.position).y += 1.55;
    desired.set(
      Math.sin(state.yaw) * Math.cos(state.pitch),
      Math.sin(state.pitch),
      Math.cos(state.yaw) * Math.cos(state.pitch),
    );
    let dist = state.distance;
    raycaster.set(head, desired);
    raycaster.far = dist;
    const hit = raycaster.intersectObjects(world.cameraBlockers, false)[0];
    if (hit) dist = Math.max(0.6, hit.distance - 0.25);
    return tmp.copy(head).addScaledVector(desired, dist);
  }

  // ---------- aggiornamento per frame ----------
// ---------- vista ravvicinata del maxischermo (proiezioni in riunione) ----------
  function viewScreen(frame, { panelPx = 0 } = {}) {
    if (!frame || state.mode === 'sitting') return;
    state.mode = 'screen'; state.keys.clear(); ui.prompt.hidden = true;
    const w = renderer.domElement.clientWidth || innerWidth, h = renderer.domElement.clientHeight || innerHeight;
    const usable = Math.max(.35, (w - panelPx) / w);
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * (w / h);
    const d = Math.max(frame.width * .53 / (tanH * usable), frame.height * .58 / tanV);
    camera.position.copy(frame.center).addScaledVector(frame.normal, d);
    camera.lookAt(frame.center);
    camera.setViewOffset(w, h, panelPx / 2, 0, w, h);   // lo schermo resta al centro della parte libera, non sotto la finestra
    camera.updateProjectionMatrix();
    ui.hud.classList.add('walk-hud--screen');
    window.dispatchEvent(new CustomEvent('facility-screen-view', { detail: { active: true } }));
  }
  function leaveScreen() {
    if (state.mode !== 'screen') return;
    state.mode = 'walk'; camera.clearViewOffset(); camera.updateProjectionMatrix();
    ui.hud.classList.remove('walk-hud--screen');
    window.dispatchEvent(new CustomEvent('facility-screen-view', { detail: { active: false } }));
  }

  function update(dt) {
    if (!state.active) return;
    updateDoors(dt);
    onUpdate?.(boss.position);
    boss.userData.chibi.animate(boss.userData.pose, dt);
    secretary?.update(dt, boss.position);
    travelFx.update(dt, camera, renderer.domElement);
    if (state.mode === 'travel') { updateTravel(dt); return; }
    if (state.mode === 'sitting') { updateSittingCamera(dt); renderSeated(); pc.refreshVisitors(); return; }
    if (state.mode === 'screen') return;   // camera ferma sul maxischermo

    // movimento relativo alla camera
    const k = state.keys;
    const fwd = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const side = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const moving = fwd !== 0 || side !== 0;
    if (moving) {
      const forward = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
      const right = new THREE.Vector3(-forward.z, 0, forward.x);
      const dir = forward.multiplyScalar(fwd).add(right.multiplyScalar(side)).normalize();
      const speed = k.has('shift') ? RUN : WALK;
      const next = boss.position.clone().addScaledVector(dir, speed * dt);
      resolveCollisions(world, next);
      boss.position.copy(next);
      const target = Math.atan2(dir.x, dir.z);
      boss.rotation.y += shortestAngle(boss.rotation.y, target) * Math.min(1, dt * 12);
      state.phase += dt * (k.has('shift') ? 13 : 8.5);
      poseWalking(boss, 1, k.has('shift'));
    } else {
      state.phase = 0;
      poseWalking(boss, 0);
    }

    // camera in terza persona, accorciata se un muro si mette in mezzo
    camera.position.lerp(thirdPersonCamera(), Math.min(1, dt * 10));
    camera.lookAt(look.set(head.x, head.y + 0.45, head.z));

    // stanza attuale e interazioni vicine
    const room = world.roomAt(boss.position);
    if (room !== state.room) { state.room = room; ui.room.textContent = room ? roomName(room) : 'Corridoio'; }
    state.prompt = null;
    if (desk && boss.position.distanceTo(desk.seat) < 1.5) state.prompt = { action: 'sit', label: 'Siediti alla tua scrivania' };
    if (secretary && boss.position.distanceTo(secretary.position) < 2.2 && !window.facilityClaudia?.isOpen) state.prompt = { action: 'talk', label: 'Parla con Claudia' };
    if (!state.prompt && state.room === 'FORUM' && window.facilityTeamTalk?.hasActiveMeeting && !window.facilityTeamTalk.isOpen) state.prompt = { action: 'meeting', label: 'Continua la riunione' };
    if (!state.prompt && !window.facilityTeamTalk?.isOpen) {
      let best = null;
      for (const t of talkTargets()) { const d = boss.position.distanceTo(t.position); if (d < 1.9 && (!best || d < best.d)) best = { ...t, d }; }
      if (best) state.prompt = { action: 'talk-employee', code: best.code, label: `Parla con ${best.name}` };
    }
    ui.prompt.hidden = !state.prompt;
    if (state.prompt) ui.promptText.textContent = state.prompt.label;
  }
  function updateSittingCamera(dt) {
    const tw = state.cameraTween;
    if (!tw) return;
    tw.t = Math.min(1, tw.t + dt / 0.85);
    const e = 1 - Math.pow(1 - tw.t, 3);
    camera.position.lerpVectors(tw.from, tw.to, e);
    camera.lookAt(tmp.lerpVectors(tw.lookFrom, tw.lookTo, e));
  }
  function updateDoors(dt) {
    for (const door of world.doors) {
      const near = (state.active && door.center.distanceTo(tmp.set(boss.position.x, door.center.y, boss.position.z)) < DOOR_TRIGGER)
        || doorOpeners().some(p => Math.hypot(p.x - door.center.x, p.z - door.center.z) < DOOR_TRIGGER);
      const target = near ? 1 : 0;
      if (door.open !== target) setDoor(door, THREE.MathUtils.clamp(door.open + Math.sign(target - door.open) * dt * 2.5, 0, 1));
    }
  }

  // API per test e integrazione
  const api = {
    enter, exit, update, sitDown, standUp,
    travelTo, cancelTravel, openTravelMenu, closeTravelMenu,
    get rooms() { return travelRooms(world.zones, roomName, state.room); },
    get travel() { const t = state.travel; return t ? { room: t.id, phase: t.phase, follow: t.view.follow, reduced: t.reduced, left: t.path.length - t.index } : null; },
    // vita del Campus quando il Boss non sta camminando (la segretaria resta animata)
    tick(dt) { if (!state.active) { secretary?.update(dt, null); updateDoors(dt); } },
    findPath: (from, to) => navigator.findPath(from, to),
    setTalkTargets(fn) { talkTargets = fn; },
    setDoorOpeners(fn) { doorOpeners = fn; },
    get bossPosition() { return state.active ? boss.position.clone() : null; },
    get secretary() { return secretary?.snapshot() ?? null; },
    get active() { return state.active; },
    snapshot: () => ({
      active: state.active, mode: state.mode, room: state.room,
      position: boss.position.toArray().map(v => +v.toFixed(2)),
      prompt: state.prompt?.action ?? null, desktopOpen: !ui.desktop.hidden,
      doorsOpen: world.doors.filter(d => d.open > 0.5).map(d => d.id),
      colliders: world.colliderCount,
      travel: state.travel?.id ?? null, highlight: travelFx.highlighted,
    }),
    // movimento scriptato per i collaudi automatici
    simulate(keys, seconds, step = 1 / 30) {
      state.keys = new Set(keys);
      for (let t = 0; t < seconds; t += step) update(step);
      state.keys.clear();
      update(step);
      return api.snapshot();
    },
    setView(yaw, pitch = state.pitch) { state.yaw = yaw; state.pitch = pitch; },
    // posiziona il Boss (per foto e collaudi); la camera si assesta al frame successivo
    viewScreen, leaveScreen, get viewingScreen() { return state.mode === 'screen'; },
    place(x, z, yaw = state.yaw, pitch = state.pitch, distance = state.distance) {
      leaveScreen(); boss.position.set(x, 0, z); boss.rotation.y = yaw + Math.PI; state.yaw = yaw; state.pitch = pitch; state.distance = distance;
      for (let i = 0; i < 40; i++) update(1 / 30);
      return api.snapshot();
    },
  };
  return api;
}

// ---------- mondo: collisioni, porte, stanze ----------
function buildWorld(model) {
  const box = new THREE.Box3(), size = new THREE.Vector3();
  const doorParts = new Map(), meshes = [], zones = [];
  model.traverse(o => {
    if (!o.isMesh) return;
    const door = /^([A-Z]+)_DOOR(?:_|$)/.exec(o.name);
    if (door) { if (!doorParts.has(door[1])) doorParts.set(door[1], []); doorParts.get(door[1]).push(o); return; }
    const zone = /^([A-Z]+)_FLOOR_ZONE$/.exec(o.name);
    if (zone) { zones.push({ id: zone[1], box: new THREE.Box3().setFromObject(o), mesh: o }); return; }
    meshes.push(o);
  });

  // Porte: varco nel muro + pannelli scorrevoli
  const doors = [];
  for (const [id, parts] of doorParts) {
    const main = parts.find(p => p.name === `${id}_DOOR`) ?? parts[0];
    box.setFromObject(main).getSize(size);
    const axis = size.x >= size.z ? 'x' : 'z';
    const center = box.getCenter(new THREE.Vector3());
    const half = Math.max(size.x, size.z) / 2 + 0.12;
    const gap = axis === 'x'
      ? { minX: center.x - half, maxX: center.x + half, minZ: center.z - 0.6, maxZ: center.z + 0.6 }
      : { minX: center.x - 0.6, maxX: center.x + 0.6, minZ: center.z - half, maxZ: center.z + half };
    doors.push({ id, parts: parts.map(p => ({ mesh: p, base: p.position.clone() })), axis, center, gap, open: 0, slide: half * 2 - 0.1 });
  }

  // Ostacoli: tutto ciò che sta fra caviglie e testa (muri, vetri, scrivanie, sedie, scaffali)
  const colliders = [], cameraBlockers = [];
  for (const o of meshes) {
    box.setFromObject(o);
    if (box.max.y < 0.35 || box.min.y > 1.7) continue;
    box.getSize(size);
    if (size.x * size.z < 0.004 && size.y < 1) continue;
    let rects = [{ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z }];
    for (const door of doors) {
      const next = [];
      for (const r of rects) {
        if (!overlaps(r, door.gap)) { next.push(r); continue; }
        const along = door.axis === 'x' ? r.maxX - r.minX : r.maxZ - r.minZ;
        if (along < 0.6) { if (/FRAME/.test(o.name)) o.visible = false; continue; } // montante nel varco
        next.push(...splitRect(r, door));
        if (/GLASS/.test(o.name)) splitGlassVisual(o, door);
      }
      rects = next;
    }
    colliders.push(...rects);
    if (size.y > 2 && !/GLASS/.test(o.name)) cameraBlockers.push(o);
  }

  const grid = new Map();
  for (const r of colliders) {
    for (let gx = Math.floor(r.minX / CELL); gx <= Math.floor(r.maxX / CELL); gx++)
      for (let gz = Math.floor(r.minZ / CELL); gz <= Math.floor(r.maxZ / CELL); gz++) {
        const key = gx + ',' + gz;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(r);
      }
  }

  // Punto di partenza: in reception, davanti alla porta
  const rec = doors.find(d => d.id === 'REC');
  const recZone = zones.find(z => z.id === 'REC');
  let spawn = { position: new THREE.Vector3(-25, 0, -15), rotation: 0 };
  if (rec && recZone) {
    const inside = recZone.box.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(rec.center.x - inside.x, 0, rec.center.z - inside.z);
    const along = rec.axis === 'x' ? new THREE.Vector3(0, 0, Math.sign(dir.z) || 1) : new THREE.Vector3(Math.sign(dir.x) || 1, 0, 0);
    spawn.position.set(rec.center.x, 0, rec.center.z).addScaledVector(along, -1.8);
    spawn.rotation = Math.atan2(along.x, along.z);
  }

  // Ingombro di tutta la struttura per la vista a torre: pianta delle stanze + altezza del modello
  // (con più piani la torre è più alta e la camera si adatta da sola).
  const structure = { min: [-32, 0, -20], max: [32, 6, 20] };
  if (zones.length) {
    const plan = zones.reduce((b, z) => b.union(z.box), new THREE.Box3()).expandByScalar(1.5);
    const all = new THREE.Box3().setFromObject(model);
    structure.min = [plan.min.x, Math.max(all.min.y, -1), plan.min.z];
    structure.max = [plan.max.x, Math.min(Math.max(all.max.y, 3), 200), plan.max.z];
  }
  const sides = zones.map(z => { const s = z.box.getSize(new THREE.Vector3()); return Math.min(s.x, s.z); }).sort((a, b) => a - b);
  const minRoomSize = sides.length ? sides[Math.floor(sides.length / 2)] : 6;   // stanza tipica

  return {
    doors, grid, spawn, cameraBlockers, colliders, colliderCount: colliders.length, zones, structure, minRoomSize,
    roomAt: p => zones.find(z => p.x >= z.box.min.x && p.x <= z.box.max.x && p.z >= z.box.min.z && p.z <= z.box.max.z)?.id ?? null,
  };
}
const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
function splitRect(r, door) {
  const g = door.gap, out = [];
  if (door.axis === 'x') {
    if (r.minX < g.minX) out.push({ ...r, maxX: g.minX });
    if (r.maxX > g.maxX) out.push({ ...r, minX: g.maxX });
  } else {
    if (r.minZ < g.minZ) out.push({ ...r, maxZ: g.minZ });
    if (r.maxZ > g.maxZ) out.push({ ...r, minZ: g.maxZ });
  }
  return out;
}
// Sostituisce una lastra di vetro continua con due lastre ai lati del varco della porta
function splitGlassVisual(glass, door) {
  if (glass.userData.splitFor === door.id || Math.abs(glass.rotation.y) > 1e-3) return;
  const axis = door.axis, b = new THREE.Box3().setFromObject(glass);
  const min = b.min[axis], max = b.max[axis], full = max - min;
  const gMin = axis === 'x' ? door.gap.minX : door.gap.minZ, gMax = axis === 'x' ? door.gap.maxX : door.gap.maxZ;
  for (const [a, c] of [[min, gMin], [gMax, max]]) {
    if (c - a < 0.05) continue;
    const piece = glass.clone();
    piece.scale[axis] = glass.scale[axis] * (c - a) / full;
    piece.position[axis] = (a + c) / 2;
    piece.userData.splitFor = door.id;
    glass.parent.add(piece);
  }
  glass.visible = false;
  glass.userData.splitFor = door.id;
}
function setDoor(door, open) {
  door.open = open;
  const e = open * open * (3 - 2 * open);
  for (const { mesh, base } of door.parts) {
    mesh.position.copy(base);
    mesh.position[door.axis] += e * door.slide;
  }
}
// ---------- Claudia, segretaria di direzione (avatar di Claude) ----------
// Sta nell'Ufficio Boss di fronte alla scrivania (non di fianco), rivolta verso il Boss; quando lui si avvicina lo saluta.
function createSecretary(scene, world, desk) {
  const look = TEAM_LOOKS.SECRETARY;
  const chibi = createChibi(look);
  const root = new THREE.Group(); root.name = 'SECRETARY_CLAUDIA'; root.add(chibi.object);
  // al centro, dall'altra parte della scrivania: chi parla con il Boss sta di fronte a lui (office-layout.js)
  const home = desk.seat.clone().addScaledVector(desk.back, -SECRETARY_AHEAD);
  root.position.copy(home);
  const restHeading = Math.atan2(desk.seat.x - home.x, desk.seat.z - home.z);
  root.rotation.y = restHeading;
  const label = makeNameTag(look.name, look.role);
  label.position.y = 2.0; root.add(label);
  scene.add(root);
  // ingombro per le collisioni del Boss
  const r = .3, rect = { minX: home.x - r, maxX: home.x + r, minZ: home.z - r, maxZ: home.z + r };
  const key = Math.floor(home.x / CELL) + ',' + Math.floor(home.z / CELL);
  if (!world.grid.has(key)) world.grid.set(key, []);
  world.grid.get(key).push(rect);
  let greeted = false, wave = 0, pose = 'idle', talking = 0, thinking = false;
  window.addEventListener('claudia-speaking', e => { thinking = !!e.detail?.thinking; talking = e.detail?.seconds ?? 0; });
  // durante una riunione Claudia sta in fondo al tavolo del Forum (posto libero, verificato con le collisioni) e mette a verbale
  const forum = new THREE.Vector3(-4.6, 0, -4.8), forumHeading = -Math.PI / 2;
  let atForum = false;
  window.addEventListener('facility-meeting-presence', e => {
    atForum = !!e.detail?.open;
    root.position.copy(atForum ? forum : home);
    root.rotation.y = atForum ? forumHeading : restHeading;
  });
  return {
    update(dt, bossPos) {
      const near = bossPos && bossPos.distanceTo(root.position) < 3.6;
      if (near && !greeted) { greeted = true; wave = 2.2; }
      if (!near && bossPos && bossPos.distanceTo(root.position) > 6) greeted = false;
      wave = Math.max(0, wave - dt);
      const heading = near ? Math.atan2(bossPos.x - root.position.x, bossPos.z - root.position.z) : atForum ? forumHeading : restHeading;
      root.rotation.y += shortestAngle(root.rotation.y, heading) * Math.min(1, dt * 5);
      talking = Math.max(0, talking - dt);
      pose = talking > 0 ? 'talk' : wave > 0 ? 'wave' : thinking ? 'coffee' : 'idle';
      chibi.animate(pose, dt);
      label.visible = !!near;
    },
    get position() { return root.position; },
    snapshot: () => ({ name: look.name, position: root.position.toArray().map(v => +v.toFixed(2)), pose }),
  };
}
function makeNameTag(name, role) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#fffaf2ee'; g.beginPath(); g.roundRect(2, 2, 316, 76, 38); g.fill();
  g.fillStyle = '#ff7048'; g.beginPath(); g.arc(40, 40, 12, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#202740'; g.font = '700 28px Segoe UI'; g.fillText(name, 64, 38);
  g.fillStyle = '#7a8199'; g.font = '600 16px Segoe UI'; g.fillText(role, 64, 62);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, sizeAttenuation: false }));
  sprite.scale.set(.14, .035, 1); sprite.renderOrder = 20;
  return sprite;
}
function resolveCollisions(world, p) {
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (let gx = Math.floor((p.x - RADIUS) / CELL); gx <= Math.floor((p.x + RADIUS) / CELL); gx++)
      for (let gz = Math.floor((p.z - RADIUS) / CELL); gz <= Math.floor((p.z + RADIUS) / CELL); gz++) {
        for (const r of world.grid.get(gx + ',' + gz) ?? []) {
          const cx = THREE.MathUtils.clamp(p.x, r.minX, r.maxX), cz = THREE.MathUtils.clamp(p.z, r.minZ, r.maxZ);
          let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
          if (d >= RADIUS) continue;
          if (d < 1e-6) { // centro dentro il rettangolo: esci dal lato più vicino
            const opts = [[r.minX - RADIUS - p.x, 0], [r.maxX + RADIUS - p.x, 0], [0, r.minZ - RADIUS - p.z], [0, r.maxZ + RADIUS - p.z]];
            opts.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
            p.x += opts[0][0]; p.z += opts[0][1];
          } else { p.x += dx / d * (RADIUS - d); p.z += dz / d * (RADIUS - d); }
          pushed = true;
        }
      }
    if (!pushed) break;
  }
}
const shortestAngle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// ---------- scrivania del Boss ----------
function findDesk(model) {
  let point = null, monitors = [];
  model.traverse(o => {
    if (o.name === 'DIR_WORKSTATION_01_POINT') point = o;
    if (/^DIR_WORKSTATION_01_TECH_MONITOR_\d$/.test(o.name)) monitors.push(o);
  });
  if (!point || !monitors.length) return null;
  const seat = point.getWorldPosition(new THREE.Vector3()); seat.y = 0;
  const screen = new THREE.Vector3();
  for (const m of monitors) screen.add(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()));
  screen.divideScalar(monitors.length);
  const toScreen = new THREE.Vector3(screen.x - seat.x, 0, screen.z - seat.z).normalize();
  return { seat, screen, monitors, facing: Math.atan2(toScreen.x, toScreen.z), back: toScreen.clone().negate() };
}
// Schermate accese sui due monitor (texture disegnata, solo estetica)
function addDeskScreens(scene, desk) {
  desk.monitors.forEach((m, i) => {
    const b = new THREE.Box3().setFromObject(m), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const tex = new THREE.CanvasTexture(drawScreen(i === 0 ? 'Direzione Rapida' : 'Squadra', i));
    tex.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(s.x, s.z) * 0.92, s.y * 0.88), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    plane.position.copy(c).addScaledVector(desk.back, Math.min(s.x, s.z) / 2 + 0.006);
    plane.rotation.y = desk.facing + Math.PI;
    plane.name = `DIR_SCREEN_${i}`;
    scene.add(plane);
  });
}
function drawScreen(title, i) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#171d30'; g.fillRect(0, 0, 512, 320);
  g.fillStyle = '#2448d8'; g.fillRect(0, 0, 512, 46);
  g.fillStyle = '#f5f3ee'; g.font = '300 26px Segoe UI'; g.fillText('Facil', 18, 32);
  g.fillStyle = '#ff7048'; g.font = '800 26px Segoe UI'; g.fillText('IT', 78, 32);
  g.fillStyle = '#f5f3ee'; g.font = '300 26px Segoe UI'; g.fillText('y', 106, 32);
  g.fillStyle = '#ffc83d'; g.font = '700 22px Segoe UI'; g.fillText(title.toUpperCase(), 18, 90);
  const colors = ['#2448d8', '#ff7048', '#7955d9', '#ffc83d'];
  for (let r = 0; r < 4; r++) {
    g.fillStyle = '#242c46'; g.fillRect(18, 112 + r * 48, 476, 38);
    g.fillStyle = colors[(r + i) % 4]; g.fillRect(18, 112 + r * 48, 6, 38);
    g.fillStyle = '#aeb8d4'; g.fillRect(36, 124 + r * 48, 160 + ((r * 97 + i * 53) % 200), 12);
  }
  return c;
}

// ---------- avatar del Boss: personaggio chibi (stesso stile dei dipendenti) ----------
function createBossAvatar() {
  const chibi = createChibi(TEAM_LOOKS.BOSS);
  const root = new THREE.Group(); root.name = 'BOSS_AVATAR';
  root.add(chibi.object);
  root.userData.chibi = chibi;
  root.userData.pose = 'idle';
  return root;
}
const setPose = (root, pose) => { root.userData.pose = pose; };
function poseWalking(root, swing, running = false) { setPose(root, swing === 0 ? 'idle' : running ? 'run' : 'walk'); }
function poseSitting(root) { root.position.y = 0; setPose(root, 'sit_type'); }
function poseStanding(root) { root.position.y = 0; setPose(root, 'idle'); }

// ---------- interfaccia HTML ----------
function createUi(host) {
  const view = host.closest('.view') ?? host.parentElement;
  const hud = el('div', 'walk-hud'); hud.hidden = true;
  hud.innerHTML = `
    <div class="walk-room"><span>SEI IN</span><b data-room>Reception</b></div>
    <div class="walk-help"><kbd>W A S D</kbd> muovi · <kbd>Shift</kbd> corri · trascina: guarda · rotella: zoom · <kbd>E</kbd> interagisci · <kbd>Esc</kbd> esci</div>
    <button type="button" class="walk-exit">ESCI DAL CAMPUS</button>
    <div class="walk-goto"><button type="button" class="walk-goto__button" aria-haspopup="true" aria-expanded="false">🧭 Vai a…</button><nav class="walk-goto__menu" aria-label="Scegli la stanza" hidden></nav></div>
    <div class="travel-labels" aria-hidden="true" hidden></div>`;
  const prompt = el('div', 'walk-prompt'); prompt.hidden = true;
  prompt.innerHTML = `<kbd>E</kbd> <span data-prompt></span>`;
  const seated = el('div', 'walk-seated'); seated.hidden = true;
  seated.innerHTML = `<button type="button" data-seat="pc" class="walk-seated__pc">💻 Accendi il PC <kbd>E</kbd></button><span data-visitors></span><button type="button" data-seat="stand">Alzati <kbd>Esc</kbd></button>`;
  view.append(hud, prompt, seated);
  return {
    hud, prompt, seated, desktop: null,
    room: hud.querySelector('[data-room]'), promptText: prompt.querySelector('[data-prompt]'),
    exitButton: hud.querySelector('.walk-exit'),
    gotoButton: hud.querySelector('.walk-goto__button'), gotoMenu: hud.querySelector('.walk-goto__menu'),
    labels: hud.querySelector('.travel-labels'),
  };
}
function el(tag, className) { const e = document.createElement(tag); e.className = className; return e; }
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- «Vai a…»: stanza d'arrivo evidenziata e nomi delle stanze sempre leggibili ----------
function createTravelFx(scene, ui, world, roomName) {
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: drawHighlight(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
  }));
  glow.rotation.x = -Math.PI / 2; glow.renderOrder = 5; glow.visible = false; glow.name = 'TRAVEL_HIGHLIGHT';
  scene.add(glow);
  const labels = new Map(world.zones.map(z => {
    const span = document.createElement('span'); span.className = 'travel-label'; span.textContent = roomName(z.id);
    ui.labels.append(span);
    return [z.id, { zone: z, span, top: new THREE.Vector3(...z.box.getCenter(new THREE.Vector3()).toArray()).setY(z.box.max.y + 1.2) }];
  }));
  const p = new THREE.Vector3();
  let target = null, timing = null, life = 0, arrived = false, fading = false, showLabels = false;
  function place(zone) {
    const c = zone.box.getCenter(new THREE.Vector3()), s = zone.box.getSize(new THREE.Vector3());
    glow.position.set(c.x, zone.box.max.y + 0.04, c.z); glow.scale.set(s.x + 0.3, s.z + 0.3, 1);
  }
  return {
    get highlighted() { return glow.visible ? target : null; },
    show(zone, t) {
      for (const [id, l] of labels) { l.span.classList.toggle('is-target', id === zone.id); l.w = l.h = 0; }
      target = zone.id; timing = t; life = 0; arrived = false; fading = false; showLabels = true; place(zone); glow.visible = true; glow.material.opacity = 0.35; ui.labels.hidden = false; },
    arrive() { arrived = true; life = 0; },
    fade() { if (arrived) return; fading = true; },
    clear() { glow.visible = false; target = null; showLabels = false; ui.labels.hidden = true; },
    update(dt, camera, canvas) {
      if (!glow.visible) return;
      life += dt;
      if (arrived || fading) {
        const hold = fading ? 0.4 : timing.highlight;
        const pulse = timing.pulse && arrived ? 0.25 * (1 + Math.sin(life * 4.2)) : 0;
        glow.material.opacity = life < hold ? 0.55 + pulse : Math.max(0, 0.55 - (life - hold) * 0.9);
        if (life > hold) showLabels = false;
        if (glow.material.opacity <= 0) { this.clear(); return; }
      }
      ui.labels.hidden = !showLabels;
      if (!showLabels) return;
      const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, items = [];
      for (const [id, l] of labels) {
        p.copy(l.top).project(camera);
        const depth = p.z < 1 ? camera.position.distanceTo(l.top) : -1;
        l.w ||= l.span.offsetWidth; l.h ||= l.span.offsetHeight;
        items.push({ id, x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, w: l.w || 90, h: l.h || 24, depth, target: id === target });
      }
      const shown = new Set(placeLabels(items, { width: w, height: h }));
      for (const it of items) {
        const l = labels.get(it.id), on = shown.has(it.id);
        l.span.hidden = !on;
        if (on) l.span.style.transform = `translate(${Math.round(it.x - it.w / 2)}px,${Math.round(it.y - it.h / 2)}px)`;
      }
    },
  };
}
function drawHighlight() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc83d55'; g.beginPath(); g.roundRect(10, 10, 236, 236, 28); g.fill();
  g.strokeStyle = '#ff7048'; g.lineWidth = 14; g.beginPath(); g.roundRect(10, 10, 236, 236, 28); g.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
