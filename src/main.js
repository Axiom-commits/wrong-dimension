import * as THREE from 'three';
import { QUALITY, WORLD_SEED, DAY_SECONDS } from './config.js';
import { readSave, writeSave, clearSave, readSettings, writeSettings } from './save.js';
import { createTerrain, makeDetailTexture, heightAt } from './terrain.js';
import { groundMaps, rockMaps, concreteMaps } from './textures.js';
import { createPostFX } from './postfx.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { CLEARCOAT } from './vehicle.js';
import { buildVegetation } from './vegetation.js';
import { createEnvironment } from './environment.js';
import { createCharacter, CharacterAnimator, DEFAULT_APPEARANCE } from './character.js';
import { Player } from './player.js';
import { ThirdPersonCamera } from './camera.js';
import { Input } from './input.js';
import { createCollectibles, updateCollectibles, makeShard } from './collectibles.js';
import { Ambience } from './audio.js';
import { buildSkyIslands, addIslandShards } from './platforms.js';
import { buildCity } from './city.js';
import { Vehicle, VEHICLE_TYPES, PAINTS } from './vehicle.js';
import { MISSIONS, FREE_ROAM } from './missions.js';
import { Minimap } from './minimap.js';
import { rng } from './noise.js';
import { Economy, SHOPS, ITEMS } from './economy.js';
import { ACHIEVEMENTS, checkAchievements } from './achievements.js';
import { Weather } from './weather.js';
import { NpcSystem, QuestLog, NPC_LINE } from './npc.js';
import { OPTIONS, sanitizeLook, cycle } from './customize.js';

const $ = (id) => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (k) => k * k * (3 - 2 * k);

// ---------- Renderer and world ----------
const settings = readSettings();
const q = QUALITY[settings.quality] || QUALITY.medium;
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = q.shadows;
// Soft shadows: VSM blurs the shadow map (see environment.js). Low uses hard PCF to save GPU time.
renderer.shadowMap.type = q.shadowSoft ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1600);
const env = createEnvironment(scene, q);
// Post-processing: ambient occlusion, volumetric fog, motion blur, bloom and ACES output (see postfx.js).
const fx = createPostFX(renderer, scene, camera, q);
const windU = { value: 0 };
const useTex = q.textures !== false;
const gSurf = useTex ? groundMaps() : null;
const rSurf = useTex ? rockMaps() : null;
const cSurf = useTex ? concreteMaps() : null;
scene.add(createTerrain(Math.round(q.segments * q.detailScale), gSurf ? gSurf.map : makeDetailTexture(), gSurf));
CLEARCOAT.value = q.clearCoat;
const veg = buildVegetation(scene, q, WORLD_SEED, windU, rSurf);
const shards = createCollectibles(scene, 36, WORLD_SEED);
const plat = buildSkyIslands(scene);
addIslandShards(scene, plat, shards.length, shards);
const city = buildCity(scene, q, WORLD_SEED, cSurf);
// Planar reflection on the plaza's wet stone (Reflector renders the scene mirrored into a texture).
if (q.reflect) {
  const pl = new Reflector(new THREE.CircleGeometry(8.6, 40), { color: 0x6a7480, textureWidth: q.reflect, textureHeight: q.reflect, clipBias: 0.003, multisample: 0 });
  pl.rotation.x = -Math.PI / 2;
  pl.position.set(city.plaza.x, city.plaza.groundY + 0.12, city.plaza.z);
  scene.add(pl);
}
city.shardSpots.forEach((s) => shards.push(makeShard(scene, shards.length, s.x, s.y, s.z)));
const statics = [...veg.colliders, ...city.colliders];

// Waypoint beacon for the current mission.
const beacon = new THREE.Mesh(
  new THREE.CylinderGeometry(0.6, 0.6, 90, 14, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
);
beacon.visible = false;
scene.add(beacon);

// ---------- Vehicles ----------
const vehicles = [];
{
  const pr = rng(WORLD_SEED + 500);
  const types = Object.keys(VEHICLE_TYPES).filter((t) => t !== 'bike');
  for (const s of city.parking.slice(0, 12)) {
    vehicles.push(new Vehicle(scene, types[Math.floor(pr() * types.length)], {
      x: s.x, z: s.z, theta: s.theta, color: PAINTS[Math.floor(pr() * PAINTS.length)],
    }));
  }
}
let owned = null; // the player's own garage car

function setOwned(type, colour, damage, pos) {
  const g = city.garage;
  const at = pos || { x: g.fx, z: g.fz, theta: Math.PI / 2 };
  if (owned) { vehicles.splice(vehicles.indexOf(owned), 1); owned.dispose(); }
  owned = new Vehicle(scene, type, { owned: true, color: colour, damage, x: at.x, z: at.z, theta: at.theta });
  vehicles.push(owned);
}

// ---------- Player and save ----------
const save = readSave();
let look = sanitizeLook(save?.look);
const collected = new Set(save?.collected || []);
const player = new Player(scene, createCharacter({ ...DEFAULT_APPEARANCE, ...look }), statics, plat);
player.vehicles = vehicles;
let hour = save?.hour ?? 9;
const tpc = new ThirdPersonCamera(camera);
tpc.yaw = save?.yaw ?? 0;
let missionIdx = Math.min(MISSIONS.length, save?.mission ?? 0);
let missionDist = save?.missionDist ?? 0;
const economy = new Economy(save?.economy || {});
const quests = new QuestLog(save?.quests || {});
const unlocked = Array.isArray(save?.achievements) ? [...save.achievements] : [];
const weather = new Weather(WORLD_SEED);
weather.load(save?.weather);
let islandsVisited = save?.islandsVisited || 0;
let shardsEver = save?.shardsEver || 0;
let crashCount = economy.stats.crashes || 0;
let driveCount = save?.drives || 0;
const npcs = new NpcSystem(scene, (x, z) => heightAt(x, z));
if (save?.owned && VEHICLE_TYPES[save.owned.type]) {
  setOwned(save.owned.type, save.owned.color, save.owned.damage || 0,
    { x: save.owned.x, z: save.owned.z, theta: save.owned.theta });
}
if (save) player.teleport(save.x, save.z, save.y ?? null);
else player.teleport(0, 0);
for (const s of shards) s.mesh.visible = !collected.has(s.id);

const input = new Input();
const ambience = new Ambience(!settings.muted);
const minimap = new Minimap($('minimap'));

// state: 'title' | 'play' | 'menu' | 'garage'.  mode: 'foot' | 'enter' | 'drive' | 'exit'.
let state = 'title';
let mode = 'foot';
let activeCar = null;
let trans = null;
let resetArmed = false;
let resetTimer = 0;
let toastT = 0;
let autosaveT = 10;
let hudT = 0;

// ---------- Helpers ----------
function focusXYZ() {
  if (mode === 'drive' && activeCar) return { x: activeCar.x, y: activeCar.y, z: activeCar.z };
  const p = player.root.position;
  return { x: p.x, y: p.y, z: p.z };
}

// Where the player stands when they get out. Tries the left, right and rear sides of the car.
function isFree(x, z, self = null) {
  for (const o of statics) {
    if (o.box) {
      if (Math.abs(x - o.x) < o.hx + 0.4 && Math.abs(z - o.z) < o.hz + 0.4) return false;
    } else if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 0.4) ** 2) return false;
  }
  for (const v of vehicles) {
    if (v === self) continue;
    for (const c of v.circles()) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + 0.4) ** 2) return false;
  }
  return true;
}

function exitPointFor(car) {
  const s = Math.sin(car.theta), c = Math.cos(car.theta);
  const d = car.type === 'bike' ? 1.0 : Math.max(1.6, car.spec.radius + 1.1);
  const cands = [
    { x: car.x - c * d, z: car.z + s * d },
    { x: car.x + c * d, z: car.z - s * d },
    { x: car.x - s * (car.spec.half + 1.5), z: car.z - c * (car.spec.half + 1.5) },
  ];
  const p = cands.find((k) => isFree(k.x, k.z, car)) || cands[0];
  return { x: p.x, y: heightAt(p.x, p.z), z: p.z };
}

function missionTarget() {
  const m = MISSIONS[missionIdx];
  if (!m) return null;
  return m.target === 'garage' ? { x: city.garage.fx, z: city.garage.fz } : { x: city.plaza.x, z: city.plaza.z };
}

function objectiveText() {
  const m = MISSIONS[missionIdx];
  return m ? `${m.title}: ${m.text}` : FREE_ROAM;
}

function doSave() {
  const drivingOut = mode === 'drive' && activeCar ? exitPointFor(activeCar) : null;
  const p = player.root.position;
  writeSave({
    x: drivingOut ? drivingOut.x : p.x,
    y: drivingOut ? drivingOut.y : p.y,
    z: drivingOut ? drivingOut.z : p.z,
    yaw: tpc.yaw,
    hour,
    collected: [...collected],
    mission: missionIdx,
    missionDist,
    owned: owned ? { type: owned.type, color: owned.colour, damage: owned.damage, x: owned.x, z: owned.z, theta: owned.theta } : null,
    economy: { money: economy.money, xp: economy.xp, inventory: economy.inventory, stats: economy.stats },
    quests: quests.toJSON(),
    achievements: unlocked,
    weather: weather.state(),
    look,
    islandsVisited,
    shardsEver,
    drives: driveCount,
  });
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  toastT = 2.5;
}

function fmtClock(h) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function updateViewLabels() {
  $('btnView').textContent = tpc.first ? '1ST' : '3RD';
  $('mView').textContent = `View: ${tpc.first ? '1st person' : '3rd person'}`;
}

function syncPlayerVisible() {
  player.setVisible(mode !== 'drive' && !tpc.first);
}

function toggleView() {
  tpc.toggleFirst();
  updateViewLabels();
  syncPlayerVisible();
}

function advanceMission(to, msg) {
  missionIdx = to;
  missionDist = 0;
  toast(msg);
  doSave();
}

// ---------- Interaction ----------
function nearest() {
  const p = player.root.position;
  let best = null, bd = Infinity;
  for (const v of vehicles) {
    const d = Math.hypot(v.x - p.x, v.z - p.z);
    if (d < Math.max(3, v.spec.half + 1.5) && d < bd) { bd = d; best = { kind: 'vehicle', v }; }
  }
  const g = city.garage;
  const dg = Math.hypot(g.fx - p.x, g.fz - p.z);
  if (dg < 3 && dg < bd) { best = { kind: 'garage' }; bd = dg; }
  const n = npcs.near(p.x, p.z, 3);
  if (n && Math.hypot(n.x - p.x, n.z - p.z) < bd) { best = { kind: 'npc', n }; bd = Math.hypot(n.x - p.x, n.z - p.z); }
  const s = city.shop;
  const ds = Math.hypot(s.x - p.x, s.z - p.z);
  if (ds < 3 && ds < bd) best = { kind: 'shop' };
  return best;
}

function setInteract(it) {
  const b = $('btnInteract');
  b.classList.toggle('hidden', !it);
  if (it) b.textContent = it.kind === 'garage' ? 'GARAGE' : it.kind === 'npc' ? 'TALK' : it.kind === 'shop' ? 'SHOP' : 'ENTER';
}

function beginEnter(v) {
  const from = player.root.position;
  const to = { x: v.x - Math.cos(v.theta) * 0.95, z: v.z + Math.sin(v.theta) * 0.95 };
  to.y = heightAt(to.x, to.z);
  trans = { kind: 'enter', t: 0, dur: 0.5, from: { x: from.x, y: from.y, z: from.z }, to, car: v };
  activeCar = v;
  mode = 'enter';
  syncPlayerVisible();
  if (MISSIONS[missionIdx]?.id === 'car') advanceMission(1, 'Car found. Drive into the city plaza.');
}

function beginExit() {
  const car = activeCar;
  trans = { kind: 'exit', t: 0, dur: 0.5, from: { x: car.x, y: car.y, z: car.z }, to: exitPointFor(car), car };
  mode = 'exit';
  document.body.classList.remove('driving');
  ambience.engineOff();
  player.root.position.set(car.x, car.y, car.z);
  syncPlayerVisible();
}

function finishExit() {
  const car = trans.car;
  const to = trans.to;
  const g = city.garage;
  const dGarage = Math.hypot(car.x - g.fx, car.z - g.fz);
  if (MISSIONS[missionIdx]?.id === 'garage' && missionDist >= 30 && dGarage < 8 && Math.abs(car.v) < 1) {
    missionIdx = 3;
    missionDist = 0;
    toast('Mission complete: car parked at the garage. Free roam unlocked.');
  }
  car.v = 0;
  car.steer = 0;
  player.teleport(to.x, to.z);
  mode = 'foot';
  trans = null;
  activeCar = null;
  syncPlayerVisible();
  doSave();
}

// ---------- Garage ----------
const garagePanel = $('garage');

function syncGarage() {
  $('gInfo').textContent = owned
    ? `Your car: ${VEHICLE_TYPES[owned.type].name} · damage ${Math.round(owned.damage)}%`
    : 'No car yet. Choose a type below to bring one out of the garage.';
}

function openGarage() {
  state = 'garage';
  garagePanel.classList.remove('hidden');
  syncGarage();
}

function closeGarage() {
  state = 'play';
  garagePanel.classList.add('hidden');
  doSave();
}

document.querySelectorAll('[data-paint]').forEach((b) => b.addEventListener('click', () => {
  if (!owned) { toast('Choose a car type first'); return; }
  owned.setColour(b.dataset.paint);
  doSave();
  syncGarage();
}));
document.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
  const pos = owned ? { x: owned.x, z: owned.z, theta: owned.theta } : null;
  const colour = owned ? owned.colour : PAINTS[0];
  const damage = owned ? owned.damage : 0;
  setOwned(b.dataset.type, colour, damage, pos);
  doSave();
  syncGarage();
}));
$('gRepair').addEventListener('click', () => {
  if (!owned) return;
  owned.damage = 0;
  owned.refreshPaint();
  doSave();
  syncGarage();
});
$('gCall').addEventListener('click', () => {
  if (!owned) return;
  const g = city.garage;
  owned.x = g.fx;
  owned.z = g.fz;
  owned.theta = Math.PI / 2;
  owned.v = 0;
  owned.place();
  doSave();
  toast('Car brought to the garage');
});
$('gClose').addEventListener('click', closeGarage);

// ---------- NPCs, quests, shop, achievements ----------
let talkIdx = 0;
function talkTo(n) {
  const def = n.def;
  const q = def.quest;
  let line = NPC_LINE(def, talkIdx++);
  if (q && quests.offer(def.id) && !quests.active) {
    quests.start(def.id);
    line = q.text;
    toast(`New quest: ${q.title}`);
  } else if (q && quests.active?.id === q.id) {
    const step = quests.currentStep(q.id);
    if (step?.kind === 'give' && step.npc === def.id) {
      // The quest item must be carried to be handed over: buy it at the shop first.
      const need = q.steps.find((x) => x.kind === 'buy')?.item;
      if (!need || !economy.inventory[need]) {
        line = `You need a ${ITEMS[need]?.name || 'part'} first. Check the shop.`;
        toast(line);
        doSave();
        return;
      }
      economy.use(need, {});
      const r = quests.advance('give', def.id);
      if (r?.finished) {
        economy.reward(r.reward.money);
        const lv = economy.award(r.reward.xp, q.title);
        toast(`Quest done: ${q.title} · +$${r.reward.money} · +${r.reward.xp} XP${lv.levelUp ? ` · Level ${lv.levelUp}` : ''}`);
        line = "Thanks, that's exactly what I needed.";
        economy.stats.sideDone = (economy.stats.sideDone || 0) + 1;
      }
    } else {
      line = `${step ? 'Still waiting on that. ' : ''}${q.text}`;
    }
  }
  toast(`${def.name}: ${line}`);
  doSave();
}

function checkUnlocks() {
  const stats = {
    distanceM: economy.stats.distanceM,
    islandsVisited,
    shardsFound: collected.size,
    shardTotal: shards.length,
    drives: driveCount,
    crashes: economy.stats.crashes,
    purchases: economy.stats.purchases,
    missionsDone: missionIdx >= MISSIONS.length ? MISSIONS.length : missionIdx,
    sideDone: economy.stats.sideDone || 0,
    level: economy.level(),
  };
  const fresh = checkAchievements(unlocked, stats);
  for (const a of fresh) toast(`Achievement: ${a.name}`);
}

function openShop() {
  state = 'shop';
  $('shop').classList.remove('hidden');
  renderShop();
}

function closeShop() {
  state = 'play';
  $('shop').classList.add('hidden');
  doSave();
}

function renderShop() {
  $('shopMoney').textContent = `Money $${economy.money} · Level ${economy.level()}`;
  const list = $('shopList');
  list.innerHTML = '';
  for (const [key, shop] of Object.entries(SHOPS)) {
    const h = document.createElement('h3');
    h.textContent = shop.name;
    list.appendChild(h);
    for (const it of shop.items) {
      const row = document.createElement('div');
      row.className = 'row';
      const label = document.createElement('span');
      label.textContent = `${it.name} · $${it.price} · owned ${economy.inventory[it.id] || 0}`;
      const buy = document.createElement('button');
      buy.className = 'btn';
      buy.textContent = 'Buy';
      buy.addEventListener('click', () => {
        const r = economy.buy(it.id);
        if (!r.ok) { toast(r.reason); return; }
        const adv = quests.advance('buy', it.id);
        if (adv?.progressed) toast('Quest updated: take it back to the person who asked');
        renderShop();
        doSave();
      });
      const use = document.createElement('button');
      use.className = 'btn';
      use.textContent = 'Use';
      use.addEventListener('click', () => {
        if (it.heal) { toast('Health is not in the game yet, so food has no effect. Keep it for later.'); return; }
        const u = economy.use(it.id, {});
        if (!u.ok) { toast(u.reason); return; }
        if (u.repair && owned) { owned.damage = Math.max(0, owned.damage - u.repair); owned.refreshPaint(); }
        if (u.fuel) toast('Fuel added');
        renderShop();
        doSave();
      });
      row.append(label, buy, use);
      list.appendChild(row);
    }
  }
  const back = document.createElement('button');
  back.className = 'btn';
  back.textContent = 'Close';
  back.addEventListener('click', closeShop);
  list.appendChild(back);
}

// ---------- Appearance ----------
function openLook() {
  state = 'look';
  $('look').classList.remove('hidden');
  renderLook();
}

function closeLook() {
  state = 'play';
  $('look').classList.add('hidden');
  doSave();
}

function renderLook() {
  const list = $('lookList');
  list.innerHTML = '';
  for (const key of Object.keys(OPTIONS)) {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('span');
    label.textContent = `${key}: ${look[key]}`;
    const prev = document.createElement('button');
    prev.className = 'btn';
    prev.textContent = '◀';
    prev.addEventListener('click', () => { look = cycle(look, key, -1); applyLook(); renderLook(); });
    const next = document.createElement('button');
    next.className = 'btn';
    next.textContent = '▶';
    next.addEventListener('click', () => { look = cycle(look, key, 1); applyLook(); renderLook(); });
    row.append(label, prev, next);
    list.appendChild(row);
  }
}

// Rebuilds the player model with the saved look.
function applyLook() {
  const old = player.root;
  scene.remove(old);
  const model = createCharacter({ ...look, shoes: '#1d1c1b' });
  player.root = model.root;
  player.anim = new CharacterAnimator(model.rig);
  scene.add(model.root);
  model.root.position.copy(old.position);
  model.root.rotation.y = old.rotation.y;
  player.setVisible(mode !== 'drive' && !tpc.first);
}

// ---------- Shards and HUD ----------
function checkShards(f) {
  for (const s of shards) {
    if (collected.has(s.id)) continue;
    const dx = s.mesh.position.x - f.x, dy = s.mesh.position.y - (f.y + 1), dz = s.mesh.position.z - f.z;
    if (dx * dx + dy * dy + dz * dz < 1.8 * 1.8) {
      collected.add(s.id);
      s.mesh.visible = false;
      toast(`Ember shard collected · ${collected.size}/${shards.length}`);
    }
  }
}

function updateHud() {
  $('money').textContent = `$${economy.money} · Lv ${economy.level()}`;
  $('weather').textContent = weather.label().replace(/^./, (c) => c.toUpperCase());
  $('shards').textContent = `Shards ${collected.size}/${shards.length}`;
  $('clock').textContent = fmtClock(hour);
}

// ---------- Menus ----------
function openMenu() {
  state = 'menu';
  $('menu').classList.remove('hidden');
  $('mSaveNote').textContent = '';
  resetArmed = false;
  $('mReset').textContent = 'New game';
}

function closeMenu() {
  state = 'play';
  $('menu').classList.add('hidden');
}

function resetWorld() {
  clearSave();
  collected.clear();
  for (const s of shards) s.mesh.visible = true;
  if (owned) { vehicles.splice(vehicles.indexOf(owned), 1); owned.dispose(); owned = null; }
  mode = 'foot';
  activeCar = null;
  trans = null;
  document.body.classList.remove('driving');
  ambience.engineOff();
  player.teleport(0, 0);
  tpc.yaw = 0;
  hour = 9;
  missionIdx = 0;
  missionDist = 0;
  syncPlayerVisible();
  doSave();
  updateHud();
}

function startGame(fresh) {
  if (fresh) resetWorld();
  $('title').classList.add('hidden');
  state = 'play';
  try { const p = document.documentElement.requestFullscreen?.(); p?.catch?.(() => {}); } catch { /* not allowed */ }
  try { const p = screen.orientation?.lock?.('landscape'); p?.catch?.(() => {}); } catch { /* not supported */ }
  ambience.start();
  syncPlayerVisible();
  updateHud();
}

function travel(x, z) {
  if (mode !== 'foot') { toast('Get out of the vehicle first'); return; }
  player.teleport(x, z);
  syncPlayerVisible();
  doSave();
  closeMenu();
  toast('Travelled');
}

// ---------- Title and menu wiring ----------
$('btnContinue').classList.toggle('hidden', !save);
$('btnContinue').addEventListener('click', () => startGame(false));
$('btnNew').addEventListener('click', () => startGame(true));
$('mResume').addEventListener('click', closeMenu);
$('mView').addEventListener('click', toggleView);
$('mLook').addEventListener('click', () => { closeMenu(); openLook(); });
$('lookClose').addEventListener('click', closeLook);
$('mAch').addEventListener('click', () => {
  const names = ACHIEVEMENTS.map((a) => `${unlocked.includes(a.id) ? '✔' : '○'} ${a.name}: ${a.text}`);
  toast(`${unlocked.length}/${ACHIEVEMENTS.length} unlocked`);
  $('mSaveNote').textContent = names.join(' · ');
});
$('ftForest').addEventListener('click', () => travel(0, 0));
$('ftCity').addEventListener('click', () => travel(city.plaza.x + 3, city.plaza.z + 3));
$('ftIslands').addEventListener('click', () => {
  const l = plat.lifts[0];
  travel(l.x, l.z);
});
$('mSens').value = settings.sensitivity;
$('mSensVal').textContent = settings.sensitivity.toFixed(1);
$('mSens').addEventListener('input', (e) => {
  settings.sensitivity = Number(e.target.value);
  $('mSensVal').textContent = settings.sensitivity.toFixed(1);
  writeSettings(settings);
});
$('mQuality').value = settings.quality;
$('mQuality').addEventListener('change', (e) => {
  settings.quality = e.target.value;
  writeSettings(settings);
  doSave();
  location.reload();
});
const soundBtn = $('mSound');
const syncSoundLabel = () => { soundBtn.textContent = `Ambient sound: ${settings.muted ? 'off' : 'on'}`; };
syncSoundLabel();
soundBtn.addEventListener('click', () => {
  settings.muted = !settings.muted;
  ambience.setEnabled(!settings.muted);
  writeSettings(settings);
  syncSoundLabel();
});
$('mSave').addEventListener('click', () => {
  doSave();
  $('mSaveNote').textContent = 'Progress saved in this browser.';
});
$('mReset').addEventListener('click', () => {
  if (!resetArmed) {
    resetArmed = true;
    $('mReset').textContent = 'Tap again to erase progress';
    resetTimer = 4;
    return;
  }
  resetArmed = false;
  resetWorld();
  $('mReset').textContent = 'New game';
  $('mSaveNote').textContent = 'Progress erased. You start at the meadow again.';
});
updateViewLabels();

addEventListener('pagehide', () => { if (state !== 'title') doSave(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state === 'play') openMenu();
    if (state !== 'title') doSave();
  }
});
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- Per-frame game step (only while playing) ----------
function step(dt) {
  if (mode === 'foot') {
    player.update(dt, input, tpc.yaw);
    const it = nearest();
    setInteract(it);
    if (input.consumeInteract()) {
      if (it?.kind === 'vehicle') beginEnter(it.v);
      else if (it?.kind === 'garage') openGarage();
      else if (it?.kind === 'npc') talkTo(it.n);
      else if (it?.kind === 'shop') openShop();
    }
  } else {
    setInteract(null);
    input.consumeJump();
    if (mode === 'enter') {
      input.consumeInteract();
      trans.t += dt;
      const k = Math.min(1, trans.t / trans.dur);
      const s = smooth(k);
      const f = trans.from, t = trans.to;
      player.root.position.set(lerp(f.x, t.x, s), lerp(f.y, t.y, s), lerp(f.z, t.z, s));
      if (k >= 1) {
        mode = 'drive';
        trans = null;
        syncPlayerVisible();
        document.body.classList.add('driving');
        ambience.engineOn();
        toast(`Driving: ${VEHICLE_TYPES[activeCar.type].name}`);
      }
    } else if (mode === 'exit') {
      input.consumeInteract();
      trans.t += dt;
      const k = Math.min(1, trans.t / trans.dur);
      const s = smooth(k);
      const f = trans.from, t = trans.to;
      player.root.position.set(lerp(f.x, t.x, s), lerp(f.y, t.y, s), lerp(f.z, t.z, s));
      if (k >= 1) finishExit();
    } else if (mode === 'drive') {
      if (input.consumeInteract()) {
        beginExit();
      } else {
        const car = activeCar;
        const ctrl = { steer: input.move.x, gas: input.gasHeld(), brake: input.brakeHeld() };
        const others = vehicles.filter((v) => v !== car);
        const crash = car.update(dt, ctrl, statics, others);
        if (crash > 0) { ambience.thud(Math.min(1, crash / 14)); crashCount += 1; economy.stats.crashes = crashCount; }
        ambience.engineSet(Math.abs(car.v) / car.spec.maxSpeed, ctrl.gas);
        const m = MISSIONS[missionIdx];
        if (m?.id === 'plaza' && Math.hypot(car.x - city.plaza.x, car.z - city.plaza.z) < 12) {
          advanceMission(2, 'At the plaza. Drive to the garage and park by its door.');
        }
        if (MISSIONS[missionIdx]?.id === 'garage') missionDist += Math.abs(car.v) * dt;
      }
    }
  }

  hour = (hour + (dt * 24) / DAY_SECONDS) % 24;
  npcs.update(dt, hour);
  weather.update(dt);
  const f0 = focusXYZ();
  checkShards(f0);
  economy.stats.distanceM += Math.hypot(player.vel.x, player.vel.y) * dt;
  if (player.root.position.y > plat.discs[0].top + 3 || plat.nameAt(f0.x, f0.z, f0.y)) islandsVisited = Math.max(islandsVisited, 1);
  checkUnlocks();
  autosaveT -= dt;
  if (autosaveT <= 0) { autosaveT = 10; doSave(); }
}

// ---------- Main loop ----------
const tmpPt = new THREE.Vector3();
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  input.update();

  if (state === 'shop') {
    input.consumeLook(dt); input.consumeJump(); input.consumeView(); input.consumeInteract();
    if (input.consumeMenu()) closeShop();
  } else if (state === 'look') {
    input.consumeLook(dt); input.consumeJump(); input.consumeView(); input.consumeInteract();
    if (input.consumeMenu()) closeLook();
  } else if (state === 'play') {
    const drag = input.consumeLook(dt);
    tpc.look(drag.dx, drag.dy, settings.sensitivity);
    if (input.consumeView()) toggleView();
    if (input.consumeMenu()) openMenu();
    if (state === 'play') step(dt);
  } else if (state === 'garage') {
    input.consumeLook(dt);
    input.consumeJump();
    input.consumeView();
    input.consumeInteract();
    if (input.consumeMenu()) closeGarage();
  } else {
    // Read Escape before flushing, so a press can close the pause menu.
    const esc = input.consumeMenu();
    input.flushOneShots();
    input.consumeLook(dt);
    if (state === 'menu' && esc) closeMenu();
    if (state === 'title') tpc.yaw += dt * 0.08; // slow orbit behind the title screen
    if (resetArmed) {
      resetTimer -= dt;
      if (resetTimer <= 0) { resetArmed = false; $('mReset').textContent = 'New game'; }
    }
  }

  const f = focusXYZ();
  tmpPt.set(f.x, f.y, f.z);
  if (mode === 'drive' && activeCar) tpc.updateDrive(dt, activeCar);
  else tpc.update(dt, tmpPt);
  const dayF = env.update(hour, tmpPt, camera.position);
  city.update(dt, t, dayF);
  updateCollectibles(shards, t);
  plat.update(t);
  windU.value = t;

  const target = missionTarget();
  beacon.visible = !!target;
  if (target) {
    beacon.position.set(target.x, heightAt(target.x, target.z) + 45, target.z);
    beacon.material.opacity = 0.25 + 0.1 * Math.sin(t * 3);
  }

  if (state === 'play' || state === 'garage' || state === 'menu') {
    const heading = mode === 'drive' && activeCar ? activeCar.theta : player.facing;
    minimap.draw(f.x, f.z, heading, plat, vehicles, target, mode === 'drive');
  }

  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.2;
    updateHud();
    $('zone').textContent = plat.nameAt(f.x, f.z, f.y)
      || city.zoneName(f.x, f.z)
      || 'Forest · Prototype (not final art)';
    $('objective').textContent = objectiveText();
    const driving = mode === 'drive' && activeCar;
    $('drivehud').classList.toggle('hidden', !driving);
    if (driving) {
      $('speed').textContent = String(Math.round(Math.abs(activeCar.v) * 3.6));
      $('gear').textContent = activeCar.v < -0.3 ? 'R' : 'D';
      $('dmg').textContent = `Damage ${Math.round(activeCar.damage)}%`;
    }
  }
  if (toastT > 0) {
    toastT -= dt;
    if (toastT <= 0) $('toast').classList.remove('show');
  }

  if (fx) fx.render(dt, t, env.sunDirection(), env.sunColour(), dayF, camera.position);
  else renderer.render(scene, camera);
}

updateHud();
requestAnimationFrame(frame);

// Exposed for automated checks in the browser console.
window.__wd = {
  player, camera, tpc, collected, shards, veg, scene, plat, city, renderer, vehicles,
  beginEnter, beginExit, openGarage, closeGarage, setOwned, doSave,
  setMission(idx, dist) { missionIdx = idx; missionDist = dist; },
  get state() { return state; },
  get mode() { return mode; },
  get activeCar() { return activeCar; },
  get owned() { return owned; },
  get missionIdx() { return missionIdx; },
  get missionDist() { return missionDist; },
  get money() { return economy.money; },
  get inventory() { return economy.inventory; },
  get questActive() { return quests.active; },
  get questDone() { return quests.done; },
  get shopDoor() { return city.shop; },
  get weatherNow() { return weather.label(); },
};
