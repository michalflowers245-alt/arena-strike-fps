import * as THREE from 'three';
import './style.css';

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────
const MATCH_TIME = 180;
const PLAYER_SPEED = 9;
const SPRINT_MULT = 1.55;
const JUMP_FORCE = 9.5;
const GRAVITY = 22;
const PLAYER_HEIGHT = 1.7;
const PLAYER_RADIUS = 0.35;
const MAG_SIZE = 30;
const RESERVE_MAX = 90;
const FIRE_RATE = 0.1;
const RELOAD_TIME = 1.6;
const DAMAGE = 28;
const HEADSHOT_MULT = 2.2;
const ENEMY_COUNT = 5;
const ENEMY_HP = 100;
const ENEMY_SPEED = 4.2;
const ENEMY_DAMAGE = 12;
const ENEMY_FIRE_RATE = 0.55;
const ENEMY_RANGE = 28;
const touchControlsEnabled = window.matchMedia('(pointer: coarse)').matches;

// ─────────────────────────────────────────────
// DOM
// ─────────────────────────────────────────────
const el = {
  kills: document.getElementById('kills'),
  deaths: document.getElementById('deaths'),
  timer: document.getElementById('timer'),
  hpFill: document.getElementById('hp-fill'),
  hpText: document.getElementById('hp-text'),
  ammo: document.getElementById('ammo'),
  reserve: document.getElementById('reserve'),
  hitmarker: document.getElementById('hitmarker'),
  vignette: document.getElementById('damage-vignette'),
  killfeed: document.getElementById('killfeed'),
  menu: document.getElementById('menu'),
  pause: document.getElementById('pause'),
  end: document.getElementById('end'),
  endTitle: document.getElementById('end-title'),
  endStats: document.getElementById('end-stats'),
  startBtn: document.getElementById('start-btn'),
  resumeBtn: document.getElementById('resume-btn'),
  restartBtn: document.getElementById('restart-btn'),
};

// ─────────────────────────────────────────────
// Scene setup
// ─────────────────────────────────────────────
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a2332);
scene.fog = new THREE.Fog(0x1a2332, 35, 90);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 120);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (error) {
  const fatal = document.getElementById('fatal-error');
  fatal.hidden = false;
  fatal.textContent = '当前浏览器无法启动 WebGL。请更新浏览器、开启硬件加速后重试。';
  console.error('Arena Strike could not initialize WebGL.', error);
  throw error;
}
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, touchControlsEnabled ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.getElementById('app').appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xb8c8e0, 0x3a2a1a, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d0, 1.1);
sun.position.set(20, 40, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 80;
sun.shadow.camera.left = -40;
sun.shadow.camera.right = 40;
sun.shadow.camera.top = 40;
sun.shadow.camera.bottom = -40;
scene.add(sun);

// ─────────────────────────────────────────────
// Map
// ─────────────────────────────────────────────
const colliders = []; // { min, max } AABB for walls/boxes
const spawnPoints = [];

function addBox(x, y, z, w, h, d, color, options = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.85,
    metalness: options.metalness ?? 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  if (options.collide !== false) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    colliders.push({
      min: new THREE.Vector3(x - hw, y - hh, z - hd),
      max: new THREE.Vector3(x + hw, y + hh, z + hd),
    });
  }
  return mesh;
}

function buildMap() {
  // Floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0x3d4a3a, roughness: 0.95 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Outer walls
  const wallH = 5;
  addBox(0, wallH / 2, -40, 80, wallH, 1.2, 0x4a5568);
  addBox(0, wallH / 2, 40, 80, wallH, 1.2, 0x4a5568);
  addBox(-40, wallH / 2, 0, 1.2, wallH, 80, 0x4a5568);
  addBox(40, wallH / 2, 0, 1.2, wallH, 80, 0x4a5568);

  // Mid covers / crates
  const crateColor = 0x6b5b4a;
  const concrete = 0x5a6570;
  addBox(-12, 1, -8, 4, 2, 4, crateColor);
  addBox(10, 1, -12, 3, 2, 5, crateColor);
  addBox(-8, 1.25, 10, 5, 2.5, 3, concrete);
  addBox(14, 1, 8, 4, 2, 4, crateColor);
  addBox(0, 1.5, 0, 6, 3, 1.5, concrete); // mid wall
  addBox(-18, 1, 0, 2, 2, 8, concrete);
  addBox(18, 1, -4, 2, 2, 10, concrete);
  addBox(-4, 0.75, -18, 8, 1.5, 2, crateColor);
  addBox(6, 0.75, 18, 10, 1.5, 2, crateColor);
  addBox(-22, 1.5, 16, 4, 3, 4, 0x556070);
  addBox(22, 1.5, -18, 4, 3, 4, 0x556070);
  addBox(-28, 1, -20, 3, 2, 3, crateColor);
  addBox(26, 1, 14, 3, 2, 3, crateColor);

  // Ramp-like platforms (visual only boxes)
  addBox(-30, 0.5, 5, 6, 1, 4, 0x4e5a48);
  addBox(30, 0.5, -8, 6, 1, 4, 0x4e5a48);

  // Spawn points for player & enemies
  spawnPoints.push(
    new THREE.Vector3(0, 0, 30),
    new THREE.Vector3(-25, 0, 25),
    new THREE.Vector3(25, 0, 25),
    new THREE.Vector3(-25, 0, -25),
    new THREE.Vector3(25, 0, -25),
    new THREE.Vector3(0, 0, -30),
    new THREE.Vector3(-15, 0, 0),
    new THREE.Vector3(15, 0, 0),
  );
}

buildMap();

// ─────────────────────────────────────────────
// Weapon viewmodel
// ─────────────────────────────────────────────
const weaponGroup = new THREE.Group();
camera.add(weaponGroup);
scene.add(camera);

function buildGun() {
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.14, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x1a1e24, metalness: 0.6, roughness: 0.35 })
  );
  body.position.set(0.22, -0.22, -0.45);
  weaponGroup.add(body);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.35, 8),
    new THREE.MeshStandardMaterial({ color: 0x2c3138, metalness: 0.8, roughness: 0.25 })
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.22, -0.18, -0.78);
  weaponGroup.add(barrel);

  const stock = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.12, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x2a2218, roughness: 0.9 })
  );
  stock.position.set(0.22, -0.24, -0.12);
  weaponGroup.add(stock);

  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.18, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x111418, metalness: 0.4, roughness: 0.4 })
  );
  mag.position.set(0.22, -0.34, -0.4);
  weaponGroup.add(mag);
}
buildGun();

const muzzleFlash = new THREE.PointLight(0xffaa44, 0, 4);
muzzleFlash.position.set(0.22, -0.18, -0.95);
weaponGroup.add(muzzleFlash);

// ─────────────────────────────────────────────
// Input
// ─────────────────────────────────────────────
const keys = {};
let pointerLocked = false;
let mouseDX = 0, mouseDY = 0;
let shooting = false;

function requestMouseLock() {
  try {
    const result = renderer.domElement.requestPointerLock();
    if (result && typeof result.catch === 'function') {
      result.catch(() => { document.getElementById('pointer-warning').hidden = false; });
    }
  } catch (error) {
    document.getElementById('pointer-warning').hidden = false;
    console.warn('Arena Strike could not lock the mouse pointer.', error);
  }
}

document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR' && state.playing && !state.paused) startReload();
  if (e.code === 'Escape' && state.playing) togglePause();
});
document.addEventListener('keyup', (e) => { keys[e.code] = false; });
document.addEventListener('mousedown', (e) => {
  if (touchControlsEnabled) return;
  if (e.button === 0) {
    if (!pointerLocked && state.playing && !state.paused) {
      requestMouseLock();
    }
    shooting = true;
  }
});
document.addEventListener('mouseup', (e) => {
  if (touchControlsEnabled) return;
  if (e.button === 0) shooting = false;
});
document.addEventListener('mousemove', (e) => {
  if (touchControlsEnabled) return;
  if (!pointerLocked || state.paused) return;
  mouseDX += e.movementX;
  mouseDY += e.movementY;
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  if (pointerLocked) document.getElementById('pointer-warning').hidden = true;
  if (!pointerLocked && state.playing && !state.paused && !state.ended) {
    togglePause(true);
  }
});

let lookPointerId = null;
let lastLookX = 0;
let lastLookY = 0;
renderer.domElement.addEventListener('pointerdown', (event) => {
  if (!touchControlsEnabled || event.pointerType !== 'touch' || !state.playing || state.paused) return;
  lookPointerId = event.pointerId;
  lastLookX = event.clientX;
  lastLookY = event.clientY;
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', (event) => {
  if (event.pointerId !== lookPointerId) return;
  mouseDX += event.clientX - lastLookX;
  mouseDY += event.clientY - lastLookY;
  lastLookX = event.clientX;
  lastLookY = event.clientY;
});
const stopTouchLook = (event) => {
  if (event.pointerId === lookPointerId) lookPointerId = null;
};
renderer.domElement.addEventListener('pointerup', stopTouchLook);
renderer.domElement.addEventListener('pointercancel', stopTouchLook);

document.querySelectorAll('[data-key]').forEach((button) => {
  const key = button.dataset.key;
  const release = (event) => {
    if (event) event.preventDefault();
    keys[key] = false;
  };
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    keys[key] = true;
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
});

const fireButton = document.querySelector('[data-action="fire"]');
fireButton.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  shooting = true;
  fireButton.setPointerCapture(event.pointerId);
});
for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  fireButton.addEventListener(eventName, () => { shooting = false; });
}
document.querySelector('[data-action="reload"]').addEventListener('pointerdown', (event) => {
  event.preventDefault();
  startReload();
});
document.querySelector('[data-action="pause"]').addEventListener('click', () => togglePause());

// ─────────────────────────────────────────────
// Player state
// ─────────────────────────────────────────────
const player = {
  pos: new THREE.Vector3(0, PLAYER_HEIGHT, 28),
  vel: new THREE.Vector3(),
  yaw: Math.PI,
  pitch: 0,
  hp: 100,
  ammo: MAG_SIZE,
  reserve: RESERVE_MAX,
  reloading: false,
  reloadT: 0,
  fireCooldown: 0,
  onGround: true,
  kills: 0,
  deaths: 0,
  bobPhase: 0,
};

function updateHUD() {
  el.kills.textContent = player.kills;
  el.deaths.textContent = player.deaths;
  el.hpText.textContent = Math.max(0, Math.ceil(player.hp));
  el.hpFill.style.width = `${Math.max(0, player.hp)}%`;
  el.hpFill.style.background = player.hp > 40
    ? 'linear-gradient(90deg, #2ecc71, #7bed9f)'
    : 'linear-gradient(90deg, #e74c3c, #ff7675)';
  el.ammo.textContent = player.reloading ? '···' : player.ammo;
  el.reserve.textContent = player.reserve;
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function pushFeed(text) {
  const item = document.createElement('div');
  item.className = 'feed-item';
  item.textContent = text;
  el.killfeed.prepend(item);
  setTimeout(() => item.classList.add('fade'), 2500);
  setTimeout(() => item.remove(), 3000);
  while (el.killfeed.children.length > 5) el.killfeed.lastChild.remove();
}

function showHitmarker() {
  el.hitmarker.classList.remove('show');
  void el.hitmarker.offsetWidth;
  el.hitmarker.classList.add('show');
}

function flashDamage() {
  el.vignette.style.opacity = '1';
  setTimeout(() => { el.vignette.style.opacity = '0'; }, 180);
}

// ─────────────────────────────────────────────
// Collision helpers
// ─────────────────────────────────────────────
function resolveAABB(pos, radius, height) {
  const feet = pos.y - height;
  let px = pos.x, pz = pos.z;

  for (const c of colliders) {
    const closestX = Math.max(c.min.x, Math.min(px, c.max.x));
    const closestZ = Math.max(c.min.z, Math.min(pz, c.max.z));
    // vertical overlap with player capsule approx
    const head = pos.y;
    if (head < c.min.y || feet > c.max.y) continue;

    const dx = px - closestX;
    const dz = pz - closestZ;
    const dist2 = dx * dx + dz * dz;
    if (dist2 < radius * radius && dist2 > 0) {
      const dist = Math.sqrt(dist2);
      const push = (radius - dist) / dist;
      px += dx * push;
      pz += dz * push;
    } else if (dist2 === 0 && px > c.min.x && px < c.max.x && pz > c.min.z && pz < c.max.z) {
      // stuck inside — push out via nearest face
      const left = px - c.min.x;
      const right = c.max.x - px;
      const near = pz - c.min.z;
      const far = c.max.z - pz;
      const m = Math.min(left, right, near, far);
      if (m === left) px = c.min.x - radius;
      else if (m === right) px = c.max.x + radius;
      else if (m === near) pz = c.min.z - radius;
      else pz = c.max.z + radius;
    }
  }

  // map bounds
  px = Math.max(-38.5, Math.min(38.5, px));
  pz = Math.max(-38.5, Math.min(38.5, pz));
  pos.x = px;
  pos.z = pz;
}

function losBlocked(from, to) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const dist = dir.length();
  if (dist < 0.01) return false;
  dir.normalize();
  const ray = new THREE.Raycaster(from, dir, 0, dist);
  // check against collider boxes via simple segment-AABB
  for (const c of colliders) {
    if (rayIntersectsAABB(from, dir, dist, c)) return true;
  }
  return false;
}

function rayIntersectsAABB(origin, dir, maxDist, box) {
  let tmin = 0, tmax = maxDist;
  for (const axis of ['x', 'y', 'z']) {
    const inv = 1 / (dir[axis] || 1e-8);
    let t1 = (box.min[axis] - origin[axis]) * inv;
    let t2 = (box.max[axis] - origin[axis]) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmax < tmin) return false;
  }
  return true;
}

// ─────────────────────────────────────────────
// Enemies
// ─────────────────────────────────────────────
const enemies = [];
const enemyMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.7 });
const enemyHeadMat = new THREE.MeshStandardMaterial({ color: 0xe74c3c, roughness: 0.6 });

function createEnemy(pos) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 4, 8), enemyMat);
  body.position.y = 1.0;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), enemyHeadMat);
  head.position.y = 1.75;
  head.castShadow = true;
  head.userData.isHead = true;
  group.add(head);

  const gun = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, 0.4),
    new THREE.MeshStandardMaterial({ color: 0x222 })
  );
  gun.position.set(0.35, 1.1, -0.2);
  group.add(gun);

  group.position.copy(pos);
  scene.add(group);

  const enemy = {
    mesh: group,
    body,
    head,
    hp: ENEMY_HP,
    alive: true,
    fireCooldown: Math.random() * ENEMY_FIRE_RATE,
    wanderT: 0,
    target: pos.clone(),
    vel: new THREE.Vector3(),
  };
  enemies.push(enemy);
  return enemy;
}

function respawnEnemy(enemy) {
  const sp = spawnPoints[Math.floor(Math.random() * spawnPoints.length)].clone();
  // keep away from player
  if (sp.distanceTo(player.pos) < 12) {
    sp.copy(spawnPoints[(Math.floor(Math.random() * spawnPoints.length) + 3) % spawnPoints.length]);
  }
  enemy.mesh.position.set(sp.x, 0, sp.z);
  enemy.hp = ENEMY_HP;
  enemy.alive = true;
  enemy.mesh.visible = true;
  enemy.fireCooldown = 1;
}

function spawnAllEnemies() {
  enemies.forEach((e) => scene.remove(e.mesh));
  enemies.length = 0;
  for (let i = 0; i < ENEMY_COUNT; i++) {
    const sp = spawnPoints[i % spawnPoints.length].clone();
    sp.x += (Math.random() - 0.5) * 4;
    sp.z += (Math.random() - 0.5) * 4;
    createEnemy(sp);
  }
}

// ─────────────────────────────────────────────
// Combat
// ─────────────────────────────────────────────
const shootRay = new THREE.Raycaster();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function startReload() {
  if (player.reloading || player.ammo === MAG_SIZE || player.reserve <= 0) return;
  player.reloading = true;
  player.reloadT = RELOAD_TIME;
  updateHUD();
}

function finishReload() {
  const need = MAG_SIZE - player.ammo;
  const take = Math.min(need, player.reserve);
  player.ammo += take;
  player.reserve -= take;
  player.reloading = false;
  updateHUD();
}

function fireWeapon() {
  if (player.reloading || player.fireCooldown > 0 || player.hp <= 0) return;
  if (player.ammo <= 0) {
    startReload();
    return;
  }

  player.ammo--;
  player.fireCooldown = FIRE_RATE;
  muzzleFlash.intensity = 8;
  setTimeout(() => { muzzleFlash.intensity = 0; }, 40);

  // recoil kick
  player.pitch -= 0.012 + Math.random() * 0.01;
  player.yaw += (Math.random() - 0.5) * 0.012;
  weaponGroup.position.z = 0.04;

  shootRay.setFromCamera(new THREE.Vector2(0, 0), camera);

  let best = null;
  let bestDist = Infinity;
  let headshot = false;

  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const hits = shootRay.intersectObjects([enemy.head, enemy.body], false);
    if (hits.length && hits[0].distance < bestDist) {
      // wall check
      const hitPoint = hits[0].point;
      if (losBlocked(camera.position, hitPoint)) continue;
      best = enemy;
      bestDist = hits[0].distance;
      headshot = hits[0].object.userData.isHead === true;
    }
  }

  if (best) {
    const dmg = Math.round(DAMAGE * (headshot ? HEADSHOT_MULT : 1));
    best.hp -= dmg;
    showHitmarker();
    spawnSparks(shootRay.ray.at(bestDist, tmpV));
    if (best.hp <= 0) {
      best.alive = false;
      best.mesh.visible = false;
      player.kills++;
      pushFeed(`你 击杀了 敌人${headshot ? ' (爆头)' : ''}`);
      updateHUD();
      setTimeout(() => respawnEnemy(best), 2500);
    }
  } else {
    // impact on walls / floor
    const far = shootRay.ray.at(60, tmpV2);
    let hitDist = 60;
    for (const c of colliders) {
      if (rayIntersectsAABB(camera.position, shootRay.ray.direction, 60, c)) {
        // approximate impact
        hitDist = Math.min(hitDist, 20);
      }
    }
    spawnSparks(shootRay.ray.at(Math.min(hitDist, 40), tmpV));
  }

  updateHUD();
}

const sparks = [];
function spawnSparks(pos) {
  const geo = new THREE.SphereGeometry(0.05, 4, 4);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffcc66 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pos);
  scene.add(mesh);
  sparks.push({ mesh, life: 0.12 });
}

function enemyShoot(enemy, dt) {
  enemy.fireCooldown -= dt;
  if (enemy.fireCooldown > 0 || !enemy.alive || player.hp <= 0) return;

  const eye = enemy.mesh.position.clone().add(new THREE.Vector3(0, 1.5, 0));
  const target = player.pos.clone();
  const dist = eye.distanceTo(target);
  if (dist > ENEMY_RANGE) return;
  if (losBlocked(eye, target)) return;

  // face player
  const dx = target.x - enemy.mesh.position.x;
  const dz = target.z - enemy.mesh.position.z;
  enemy.mesh.rotation.y = Math.atan2(dx, dz);

  enemy.fireCooldown = ENEMY_FIRE_RATE + Math.random() * 0.3;

  // hit chance based on distance
  const chance = Math.max(0.25, 1 - dist / ENEMY_RANGE);
  if (Math.random() < chance) {
    player.hp -= ENEMY_DAMAGE;
    flashDamage();
    updateHUD();
    if (player.hp <= 0) onPlayerDeath();
  }
}

function onPlayerDeath() {
  player.deaths++;
  player.hp = 0;
  updateHUD();
  pushFeed('你 被击杀了');
  setTimeout(() => {
    if (state.ended) return;
    const sp = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
    player.pos.set(sp.x, PLAYER_HEIGHT, sp.z);
    player.vel.set(0, 0, 0);
    player.hp = 100;
    player.ammo = MAG_SIZE;
    player.reserve = Math.max(player.reserve, 60);
    player.reloading = false;
    updateHUD();
  }, 1500);
}

// ─────────────────────────────────────────────
// Game state
// ─────────────────────────────────────────────
const state = {
  playing: false,
  paused: false,
  ended: false,
  timeLeft: MATCH_TIME,
};

function startMatch() {
  el.menu.classList.add('hidden');
  el.end.classList.add('hidden');
  el.pause.classList.add('hidden');
  state.playing = true;
  state.paused = false;
  state.ended = false;
  state.timeLeft = MATCH_TIME;

  player.pos.set(0, PLAYER_HEIGHT, 28);
  player.vel.set(0, 0, 0);
  player.yaw = Math.PI;
  player.pitch = 0;
  player.hp = 100;
  player.ammo = MAG_SIZE;
  player.reserve = RESERVE_MAX;
  player.reloading = false;
  player.kills = 0;
  player.deaths = 0;
  player.fireCooldown = 0;

  spawnAllEnemies();
  updateHUD();
  el.timer.textContent = formatTime(state.timeLeft);
  if (touchControlsEnabled) document.body.classList.add('touch-playing');
  else requestMouseLock();
}

function togglePause(force) {
  if (!state.playing || state.ended) return;
  state.paused = force ?? !state.paused;
  el.pause.classList.toggle('hidden', !state.paused);
  if (state.paused) {
    document.exitPointerLock();
  } else {
    if (!touchControlsEnabled) requestMouseLock();
  }
}

function endMatch() {
  state.ended = true;
  state.playing = false;
  document.exitPointerLock();
  el.end.classList.remove('hidden');
  const kd = player.deaths === 0 ? player.kills.toFixed(1) : (player.kills / player.deaths).toFixed(2);
  el.endTitle.textContent = player.kills >= 8 ? '出色表现！' : '比赛结束';
  el.endStats.textContent = `击杀 ${player.kills} · 死亡 ${player.deaths} · K/D ${kd}`;
}

el.startBtn.addEventListener('click', startMatch);
el.resumeBtn.addEventListener('click', () => togglePause(false));
el.restartBtn.addEventListener('click', startMatch);

// ─────────────────────────────────────────────
// Update loop
// ─────────────────────────────────────────────
const clock = new THREE.Timer();
clock.connect(document);

function updatePlayer(dt) {
  if (player.hp <= 0) return;

  // look
  player.yaw -= mouseDX * 0.0022;
  player.pitch -= mouseDY * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch));
  mouseDX = 0;
  mouseDY = 0;

  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;

  // movement
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const wish = new THREE.Vector3();
  if (keys['KeyW']) wish.add(forward);
  if (keys['KeyS']) wish.sub(forward);
  if (keys['KeyD']) wish.add(right);
  if (keys['KeyA']) wish.sub(right);
  if (wish.lengthSq() > 0) wish.normalize();

  const sprinting = keys['ShiftLeft'] || keys['ShiftRight'];
  const speed = PLAYER_SPEED * (sprinting ? SPRINT_MULT : 1);
  player.vel.x = wish.x * speed;
  player.vel.z = wish.z * speed;

  if (keys['Space'] && player.onGround) {
    player.vel.y = JUMP_FORCE;
    player.onGround = false;
  }

  player.vel.y -= GRAVITY * dt;
  player.pos.x += player.vel.x * dt;
  player.pos.z += player.vel.z * dt;
  player.pos.y += player.vel.y * dt;

  if (player.pos.y <= PLAYER_HEIGHT) {
    player.pos.y = PLAYER_HEIGHT;
    player.vel.y = 0;
    player.onGround = true;
  }

  resolveAABB(player.pos, PLAYER_RADIUS, PLAYER_HEIGHT);
  camera.position.copy(player.pos);

  // head bob
  const moving = wish.lengthSq() > 0 && player.onGround;
  if (moving) {
    player.bobPhase += dt * (sprinting ? 14 : 10);
    const bob = Math.sin(player.bobPhase) * 0.025;
    camera.position.y += bob;
    weaponGroup.position.y = bob * 0.5;
    weaponGroup.position.x = Math.cos(player.bobPhase * 0.5) * 0.01;
  } else {
    weaponGroup.position.y *= 0.9;
    weaponGroup.position.x *= 0.9;
  }
  weaponGroup.position.z *= 0.85;

  // shooting / reload
  player.fireCooldown = Math.max(0, player.fireCooldown - dt);
  if (player.reloading) {
    player.reloadT -= dt;
    if (player.reloadT <= 0) finishReload();
  }
  if (shooting && (pointerLocked || touchControlsEnabled)) fireWeapon();
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    if (!enemy.alive) continue;

    const pos = enemy.mesh.position;
    const toPlayer = tmpV.subVectors(player.pos, pos);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    enemy.wanderT -= dt;
    if (enemy.wanderT <= 0) {
      enemy.wanderT = 1.5 + Math.random() * 2;
      if (dist < 22 && Math.random() > 0.3) {
        // strafe / approach
        const side = Math.random() > 0.5 ? 1 : -1;
        const dir = toPlayer.clone().normalize();
        const perp = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(side);
        enemy.target.copy(pos).add(dir.multiplyScalar(dist > 10 ? 4 : -2)).add(perp.multiplyScalar(3));
      } else {
        enemy.target.set(
          pos.x + (Math.random() - 0.5) * 10,
          0,
          pos.z + (Math.random() - 0.5) * 10
        );
      }
      enemy.target.x = Math.max(-36, Math.min(36, enemy.target.x));
      enemy.target.z = Math.max(-36, Math.min(36, enemy.target.z));
    }

    const toTarget = tmpV2.subVectors(enemy.target, pos);
    toTarget.y = 0;
    if (toTarget.length() > 0.3) {
      toTarget.normalize().multiplyScalar(ENEMY_SPEED * dt);
      pos.x += toTarget.x;
      pos.z += toTarget.z;
      resolveAABB(pos, 0.4, 1.8);
      pos.y = 0;
      enemy.mesh.rotation.y = Math.atan2(toTarget.x, toTarget.z);
    }

    if (dist < ENEMY_RANGE) {
      enemy.mesh.lookAt(player.pos.x, 0, player.pos.z);
      enemyShoot(enemy, dt);
    }
  }
}

function updateSparks(dt) {
  for (let i = sparks.length - 1; i >= 0; i--) {
    sparks[i].life -= dt;
    if (sparks[i].life <= 0) {
      scene.remove(sparks[i].mesh);
      sparks.splice(i, 1);
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.05);

  if (state.playing && !state.paused && !state.ended) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      endMatch();
    }
    el.timer.textContent = formatTime(state.timeLeft);
    updatePlayer(dt);
    updateEnemies(dt);
    updateSparks(dt);
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

updateHUD();
animate();
