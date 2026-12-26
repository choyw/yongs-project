// The viewer: renderer, camera modes (outside, dollhouse, top, walk, auto tour), panel and plan upload.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SAMPLE_PLAN, normalizePlan, formatPlan, PLAN_PROMPT } from './plan.js';
import { buildHouse, buildSite } from './build.js';

const $ = id => document.getElementById(id);
const canvas = $('scene');
const EYE = 1.55;

// ---------- renderer ----------

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbcd3e6);
scene.fog = new THREE.Fog(0xbcd3e6, 60, 160);
const camera = new THREE.PerspectiveCamera(60, 1, 0.08, 400);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI / 2 - 0.03;

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);

// ---------- state ----------

const state = {
  raw: SAMPLE_PLAN, isSample: true,
  built: null, site: null,
  mode: 'exterior',
  walk: { x: 0, z: 0, yaw: 0, pitch: 0 },
  keys: new Set(), pad: new Set(),
  tour: null,
};

function dispose(root) {
  root.traverse(o => {
    o.geometry?.dispose();
    if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); }
  });
  scene.remove(root);
}

function loadPlan(raw, isSample) {
  const plan = normalizePlan(raw); // throws before anything is torn down
  if (state.built) { dispose(state.built.house); dispose(state.site); }
  state.raw = raw;
  state.isSample = isSample;
  state.built = buildHouse(plan);
  state.site = buildSite(state.built.center, state.built.size);
  scene.add(state.built.house, state.site);
  $('plan-name').textContent = plan.name;
  $('sample-badge').hidden = !isSample;
  $('plan-json').value = formatPlan(raw);
  renderQuantities(plan);
  setMode('exterior');
}

// ---------- quantities panel ----------

const fmt = v => v.toFixed(1);
function renderQuantities(plan) {
  const body = $('rooms-body');
  body.replaceChildren();
  let area = 0, wall = 0;
  for (const q of state.built.quantities) {
    area += q.area; wall += q.wallArea;
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'room-link';
    go.textContent = q.name;
    go.title = `${q.name}(으)로 들어가기`;
    go.addEventListener('click', () => enterRoom(q));
    name.append(go);
    const a = document.createElement('td'), w = document.createElement('td');
    a.textContent = fmt(q.area);
    w.textContent = fmt(q.wallArea);
    tr.append(name, a, w);
    body.append(tr);
  }
  $('total-area').textContent = fmt(area);
  $('total-wall').textContent = fmt(wall);
  $('plan-size').textContent = `${fmt(plan.width)} m × ${fmt(plan.depth)} m, 천장고 ${plan.wallHeight.toFixed(2)} m`;
}

// ---------- camera modes ----------

const MODES = ['exterior', 'doll', 'top', 'walk', 'tour'];
const HINTS = {
  exterior: '드래그로 회전, 휠이나 두 손가락으로 확대',
  doll: '지붕을 걷어낸 모습입니다. 드래그로 회전',
  top: '위에서 내려다본 평면입니다',
  walk: '드래그로 둘러보기, W A S D 또는 방향키로 이동 (Shift: 빠르게)',
  tour: '자동 투어 중입니다. 다른 보기를 누르면 멈춥니다',
};

function setMode(mode) {
  const b = state.built, [cx, cz] = b.center, R = b.size * 0.9 + 4;
  state.mode = mode;
  state.tour = null;
  for (const m of MODES) $('mode-' + m).setAttribute('aria-pressed', String(m === mode));
  $('hint').textContent = HINTS[mode];
  $('pad').hidden = mode !== 'walk';
  orbit.enabled = mode === 'exterior' || mode === 'doll' || mode === 'top';
  b.roof.visible = mode === 'exterior' || mode === 'walk';
  camera.fov = mode === 'walk' || mode === 'tour' ? 72 : 55;
  camera.updateProjectionMatrix();

  if (orbit.enabled) {
    orbit.target.set(cx, mode === 'exterior' ? 1.2 : 0, cz);
    if (mode === 'exterior') camera.position.set(cx - R * 0.75, R * 0.5, cz + R * 0.95);
    if (mode === 'doll') camera.position.set(cx - R * 0.25, R * 1.0, cz + R * 0.75);
    if (mode === 'top') camera.position.set(cx, R * 1.55, cz + 0.01);
    orbit.update();
  } else if (mode === 'walk') {
    const e = b.entry;
    if (e) placeWalker(e.out[0], e.out[1], e.p[0], e.p[1]);
    else placeWalker(cx, cz + b.size, cx, cz);
  } else if (mode === 'tour') {
    startTour();
  }
}

function placeWalker(x, z, lookX, lookZ) {
  const w = state.walk;
  w.x = x; w.z = z; w.pitch = 0;
  w.yaw = Math.atan2(-(lookX - x), -(lookZ - z)); // the camera looks down its own -z
}

function enterRoom(q) {
  setMode('walk');
  const [cx, cz] = state.built.center;
  placeWalker(q.center[0], q.center[1], cx + 0.01, cz);
}

function blocked(x, z) {
  const r = 0.22;
  for (const c of state.built.colliders) {
    if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return true;
  }
  return false;
}

function updateWalk(dt) {
  const w = state.walk, k = state.keys, p = state.pad;
  const has = (...names) => names.some(n => k.has(n) || p.has(n));
  const f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0);
  const s = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0);
  const turn = (has('ArrowLeft', 'KeyQ') ? 1 : 0) - (has('ArrowRight', 'KeyE') ? 1 : 0);
  w.yaw += turn * 1.8 * dt;
  if (f || s) {
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 4.2 : 2.2) * dt / Math.hypot(f, s);
    const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw);
    const dx = (fx * f - fz * s) * speed, dz = (fz * f + fx * s) * speed;
    if (!blocked(w.x + dx, w.z)) w.x += dx;
    if (!blocked(w.x, w.z + dz)) w.z += dz;
  }
  camera.position.set(w.x, EYE, w.z);
  camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
}

// ---------- auto tour ----------

function startTour() {
  const b = state.built, [cx, cz] = b.center, R = b.size * 0.9 + 5, v = (x, y, z) => new THREE.Vector3(x, y, z);
  const steps = [];
  const mid = v(cx, 1.2, cz);

  // 1. once around the outside, 2. lift the roof and look in from above
  steps.push({ dur: 14, roof: true, at: t => {
    const a = -2.2 + t * Math.PI * 2;
    return [v(cx + Math.cos(a) * R * 1.15, R * 0.42, cz + Math.sin(a) * R * 1.15), mid];
  } });
  steps.push({ dur: 9, roof: false, at: t => {
    const a = -2.2 + t * Math.PI * 0.9;
    return [v(cx + Math.cos(a) * R * 0.45, R * 1.05, cz + Math.sin(a) * R * 0.45), v(cx, 0, cz)];
  } });

  // 3. walk the rooms: depth-first through the doorways, turning around once in each room
  const centers = new Map(b.quantities.map(q => [q.name, q.center]));
  const route = [];
  const seen = new Set();
  const visit = name => {
    seen.add(name);
    route.push({ p: centers.get(name), pan: true });
    for (const e of b.edges) {
      const next = e.a === name ? e.b : e.b === name ? e.a : null;
      if (!next || seen.has(next)) continue;
      route.push({ p: e.p });
      visit(next);
      route.push({ p: e.p }, { p: centers.get(name) });
    }
  };
  const first = b.entry?.room ?? b.quantities.slice().sort((p, q) => q.area - p.area)[0].name;
  if (b.entry) route.push({ p: b.entry.out }, { p: b.entry.p });
  visit(first);
  for (const q of b.quantities) if (!seen.has(q.name)) visit(q.name); // rooms the plan left without a door

  let dir = 0;
  for (let i = 0; i < route.length; i++) {
    const here = route[i], prev = route[i - 1];
    if (prev) {
      const [ax, az] = prev.p, [bx, bz] = here.p, len = Math.hypot(bx - ax, bz - az);
      if (len > 0.05) {
        const ux = (bx - ax) / len, uz = (bz - az) / len;
        dir = Math.atan2(uz, ux);
        steps.push({ dur: Math.max(0.6, len / 1.3), roof: true, at: t => {
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          return [v(x, EYE, z), v(x + ux * 3, EYE - 0.15, z + uz * 3)];
        } });
      }
    }
    if (here.pan) {
      const [x, z] = here.p, from = dir;
      steps.push({ dur: 6, roof: true, at: t => {
        const a = from + t * Math.PI * 2;
        return [v(x, EYE, z), v(x + Math.cos(a) * 3, EYE - 0.2, z + Math.sin(a) * 3)];
      } });
    }
  }
  steps.push({ dur: 5, roof: true, at: () => [v(cx - R * 0.75, R * 0.5, cz + R * 0.95), mid] });

  state.tour = { steps, i: 0, t: 0, fresh: true };
}

const tmp = new THREE.Object3D();
function updateTour(dt) {
  const tour = state.tour;
  tour.t += dt;
  while (tour.t > tour.steps[tour.i].dur) {
    tour.t -= tour.steps[tour.i].dur;
    if (++tour.i >= tour.steps.length) { setMode('exterior'); return; }
  }
  const step = tour.steps[tour.i];
  state.built.roof.visible = step.roof;
  const [pos, look] = step.at(tour.t / step.dur);
  tmp.position.copy(pos);
  tmp.lookAt(look);
  tmp.rotateY(Math.PI); // Object3D.lookAt points +z at the target; a camera looks down -z
  const k = tour.fresh ? 1 : 1 - Math.exp(-dt * 3.5);
  tour.fresh = false;
  camera.position.lerp(pos, k);
  camera.quaternion.slerp(tmp.quaternion, k);
}

// ---------- input ----------

for (const m of MODES) $('mode-' + m).addEventListener('click', () => setMode(m));

addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  state.keys.add(e.code);
  if (state.mode === 'walk' && e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => state.keys.delete(e.code));
addEventListener('blur', () => { state.keys.clear(); state.pad.clear(); });

let drag = null;
canvas.addEventListener('pointerdown', e => {
  if (state.mode !== 'walk') return;
  drag = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!drag || state.mode !== 'walk') return;
  const w = state.walk;
  w.yaw += (e.clientX - drag.x) * 0.0045;
  w.pitch = Math.max(-1.2, Math.min(1.2, w.pitch + (e.clientY - drag.y) * 0.0045));
  drag = { x: e.clientX, y: e.clientY };
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (drag = null));

for (const btn of document.querySelectorAll('#pad button')) {
  const code = btn.dataset.key;
  btn.addEventListener('pointerdown', e => { e.preventDefault(); state.pad.add(code); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(type, () => state.pad.delete(code));
}

$('panel-toggle').addEventListener('click', () => {
  const open = $('panel').classList.toggle('open');
  $('panel-toggle').setAttribute('aria-expanded', String(open));
});

// ---------- plan data editor ----------

$('apply-json').addEventListener('click', () => {
  const msg = $('json-msg');
  try {
    loadPlan(JSON.parse($('plan-json').value), false);
    msg.textContent = '적용했습니다.';
    msg.className = 'msg ok';
  } catch (err) {
    msg.textContent = err instanceof SyntaxError ? 'JSON 형식이 맞지 않습니다: ' + err.message : err.message;
    msg.className = 'msg bad';
  }
});
$('load-sample').addEventListener('click', () => loadPlan(SAMPLE_PLAN, true));

// ---------- plan image -> 3D, through Claude ----------

let sample = null, sampleChecked = false, canSendImages = false, running = null;
(async () => {
  try {
    sample = (await window.claude?.use?.('sample')) ?? null;
    const limits = sample ? await sample.limits().catch(() => null) : null;
    canSendImages = !!limits?.images;
  } catch { sample = null; }
  sampleChecked = true;
})();

const AI_ERRORS = {
  not_granted: 'Claude 사용을 허용하지 않아 분석하지 못했습니다.',
  sampling_disabled: '이 계정에서는 Claude 분석을 쓸 수 없습니다.',
  images_unavailable: '이 화면에서는 이미지를 Claude에 보낼 수 없습니다.',
  image_rejected: '이 이미지는 읽을 수 없습니다. JPG나 PNG로 다시 올려 주세요.',
  rate_limited: '사용 한도에 걸렸습니다. 잠시 뒤 다시 시도해 주세요.',
  session_expired: '로그인이 만료됐습니다. 다시 로그인해 주세요.',
  refused: 'Claude가 이 이미지 분석을 거절했습니다. 다른 평면도로 시도해 주세요.',
  invalid_json: '평면을 데이터로 바꾸지 못했습니다. 더 선명한 평면도로 다시 시도해 주세요.',
  cancelled: '분석을 멈췄습니다.',
};

function aiStatus(text, kind = '') {
  $('ai-msg').textContent = text;
  $('ai-msg').className = 'msg ' + kind;
}

$('upload').addEventListener('click', () => {
  if (running) { running.abort(); return; }
  $('plan-file').click();
});

$('plan-file').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  $('panel').classList.add('open');
  const thumb = $('plan-thumb');
  if (thumb.src) URL.revokeObjectURL(thumb.src);
  thumb.src = URL.createObjectURL(file);
  thumb.hidden = false;

  if (!sample || !canSendImages) {
    aiStatus(sampleChecked
      ? '이 화면에서는 Claude 분석을 쓸 수 없습니다. 아래 평면 데이터를 직접 고쳐서 적용할 수 있습니다.'
      : 'Claude 연결을 확인하는 중입니다. 잠시 뒤 다시 올려 주세요.', 'bad');
    return;
  }
  running = new AbortController();
  $('upload').textContent = '분석 멈추기';
  aiStatus('평면도를 읽는 중입니다. 1~2분 걸릴 수 있습니다.');
  try {
    const raw = await sample.json(PLAN_PROMPT, { images: [file], modelTier: 'complex', signal: running.signal, cache: false });
    loadPlan(raw, false);
    aiStatus(`방 ${state.built.quantities.length}개를 읽었습니다. 치수가 다르면 아래 평면 데이터에서 고칠 수 있습니다.`, 'ok');
  } catch (err) {
    aiStatus(AI_ERRORS[err?.code] ?? (err?.code ? '분석 중 연결이 끊겼습니다. 다시 시도해 주세요.' : '읽은 결과로 3D를 만들지 못했습니다: ' + (err?.message ?? err)), 'bad');
  } finally {
    running = null;
    $('upload').textContent = '평면도 올리기';
  }
});

// ---------- start ----------

function start(saved) {
  try {
    if (saved?.raw) loadPlan(saved.raw, !!saved.isSample);
    else loadPlan(SAMPLE_PLAN, true);
  } catch { loadPlan(SAMPLE_PLAN, true); }
  resize();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (state.mode === 'walk') updateWalk(dt);
    else if (state.mode === 'tour' && state.tour) updateTour(dt);
    else orbit.update();
    renderer.render(scene, camera);
  });
}

// keep the loaded plan across a republish of this page
window.claude?.hot?.snapshot?.(() => ({ raw: state.raw, isSample: state.isSample }));
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data ?? {});

// test hook: lets a script switch modes and place the walker
window.__viewer = { state, setMode, placeWalker, loadPlan };
