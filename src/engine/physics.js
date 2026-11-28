import { state, formatLapTime, showToast } from './state.js';
import { getSplinePointAtS, findClosestSplinePoint } from './spline.js';
import { updateEngineAudio } from './audio.js';

export const keys = { up: false, down: false, left: false, right: false, brake: false };
export let playerCar = null;
export let aiCars = [];
export let skidMarks = [];
export let dustParticles = [];

export let raceTimer = {
  lap: 1,
  lapStart: 0,
  sectorStart: 0,
  bestLap: null,
  bestSectors: [null, null, null],
  lastSectorColors: ['', '', ''],
  lastS: 0,
  passedMid: false,
  currentSector: 0
};

export function initRaceCars() {
  if (!state.spline.length) return;
  const startPt = state.spline[0];
  const angle = Math.atan2(startPt.ty, startPt.tx);

  playerCar = {
    x: startPt.x - startPt.tx * 16,
    y: startPt.y - startPt.ty * 16,
    vx: 0,
    vy: 0,
    angle,
    speed: 0,
    hintIdx: 0,
    offTrack: false,
    drsOpen: false,
    color: '#e11d48',
    accent: '#ffffff',
    isAI: state.mode === 'ai',
    aiS: Math.max(0, state.totalLengthPx - 16),
    aiLat: 0,
    aiSkill: 0.96
  };

  const aiColors = ['#0ea5e9', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4'];
  aiCars = [];
  const count = state.options.aiCount;
  for (let i = 0; i < count; i++) {
    const gridBack = 42 + i * 26;
    const gridLat = (i % 2 === 0 ? -1 : 1) * 9;
    const sp = getSplinePointAtS(state.totalLengthPx - gridBack);
    aiCars.push({
      x: sp.x + sp.nx * gridLat,
      y: sp.y + sp.ny * gridLat,
      angle: Math.atan2(sp.ty, sp.tx),
      speed: 0,
      drsOpen: false,
      aiS: state.totalLengthPx - gridBack,
      aiLat: gridLat,
      aiSkill: 0.86 + Math.random() * 0.14,
      color: aiColors[i % aiColors.length],
      accent: '#f8fafc'
    });
  }

  skidMarks = [];
  dustParticles = [];
  const now = performance.now();
  raceTimer = {
    lap: 1,
    lapStart: now,
    sectorStart: now,
    bestLap: null,
    bestSectors: [null, null, null],
    lastSectorColors: ['', '', ''],
    lastS: startPt.s,
    passedMid: false,
    currentSector: 0
  };
  updateRaceHUD(now);
}

function stepAICar(car, dt) {
  const lookAhead = getSplinePointAtS(car.aiS + 28);
  const currPt = getSplinePointAtS(car.aiS);
  if (!currPt || !lookAhead) return;

  car.drsOpen = Boolean(currPt.isDrs);
  const drsMult = car.drsOpen ? 1.12 : 1.0;
  const targetSpd = lookAhead.v * 1.48 * car.aiSkill * drsMult;

  if (car.speed < targetSpd) car.speed = Math.min(targetSpd, car.speed + 98 * drsMult * dt);
  else car.speed = Math.max(targetSpd, car.speed - 195 * dt);

  car.aiS = (car.aiS + car.speed * dt) % state.totalLengthPx;
  const apexOffset = Math.max(-1, Math.min(1, lookAhead.v < 65 ? (state.spline[lookAhead.idx].k * 45) : 0)) * (currPt.w * 0.30);
  car.aiLat += (apexOffset - car.aiLat) * Math.min(1, dt * 2.5);

  const nextPt = getSplinePointAtS(car.aiS);
  const nx = nextPt.x + nextPt.nx * car.aiLat;
  const ny = nextPt.y + nextPt.ny * car.aiLat;
  const targetAng = Math.atan2(ny - car.y, nx - car.x);
  let diff = targetAng - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  car.angle += diff * Math.min(1, dt * 12);
  car.x = nx;
  car.y = ny;
}

export function stepPhysics(dt) {
  if (!playerCar) return;

  if (playerCar.isAI) {
    stepAICar(playerCar, dt);
    updateTimingForCar(playerCar);
  } else {
    const closest = findClosestSplinePoint(playerCar.x, playerCar.y, playerCar.hintIdx);
    if (closest) {
      playerCar.hintIdx = closest.idx;
      playerCar.offTrack = closest.dist > closest.pt.w * 0.58;
      playerCar.drsOpen = !playerCar.offTrack && Boolean(closest.pt.isDrs) && keys.up && !keys.down;
    }

    const throttle = keys.up ? 1 : 0;
    const reverse = keys.down ? 1 : 0;
    const steerInput = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const handbrake = keys.brake;

    const fx = Math.cos(playerCar.angle);
    const fy = Math.sin(playerCar.angle);
    const rx = -fy;
    const ry = fx;

    let vFwd = playerCar.vx * fx + playerCar.vy * fy;
    let vLat = playerCar.vx * rx + playerCar.vy * ry;

    const drsBoost = playerCar.drsOpen ? 1.18 : 1.0;
    const maxSpeed = (playerCar.offTrack ? 68 : 150) * drsBoost;
    const accel = (playerCar.offTrack ? 55 : 108) * drsBoost;
    const brakePower = 188;

    if (throttle) vFwd += accel * dt;
    if (reverse) {
      if (vFwd > 8) vFwd -= brakePower * dt;
      else vFwd -= 55 * dt;
    }
    if (handbrake) vFwd *= Math.max(0, 1 - 3.2 * dt);

    const drag = playerCar.offTrack ? 2.4 : (playerCar.drsOpen ? 0.30 : 0.42);
    vFwd *= Math.max(0, 1 - drag * dt);
    vFwd = Math.max(-35, Math.min(maxSpeed, vFwd));

    const speedFactor = Math.min(1, Math.abs(vFwd) / 28);
    const highSpeedDamp = 1 / (1 + Math.abs(vFwd) * 0.0085);
    const turnRate = (handbrake ? 3.9 : 3.2) * speedFactor * highSpeedDamp;
    const dirSign = vFwd >= -1 ? 1 : -1;
    playerCar.angle += steerInput * turnRate * dirSign * dt;

    const grip = handbrake ? 2.1 : (playerCar.offTrack ? 3.5 : 8.5);
    vLat *= Math.max(0, 1 - grip * dt);

    const nfx = Math.cos(playerCar.angle);
    const nfy = Math.sin(playerCar.angle);
    const nrx = -nfy;
    const nry = nfx;
    playerCar.vx = nfx * vFwd + nrx * vLat;
    playerCar.vy = nfy * vFwd + nry * vLat;
    playerCar.x += playerCar.vx * dt;
    playerCar.y += playerCar.vy * dt;
    playerCar.speed = Math.hypot(playerCar.vx, playerCar.vy);

    const slipping = Math.abs(vLat) > 16 || (handbrake && playerCar.speed > 35) || (reverse && vFwd > 45);
    if (slipping && !playerCar.offTrack) {
      skidMarks.push({
        x: playerCar.x - nfx * 6,
        y: playerCar.y - nfy * 6,
        nx: nrx * 3.5,
        ny: nry * 3.5
      });
      if (skidMarks.length > 260) skidMarks.shift();
    }
    if (playerCar.offTrack && playerCar.speed > 18 && Math.random() < 0.6) {
      dustParticles.push({
        x: playerCar.x - nfx * 7 + (Math.random() - 0.5) * 6,
        y: playerCar.y - nfy * 7 + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14,
        life: 0.45,
        size: 3 + Math.random() * 3
      });
    }

    updateTimingForCar(playerCar);
  }

  for (const c of aiCars) stepAICar(c, dt);

  for (let i = dustParticles.length - 1; i >= 0; i--) {
    const p = dustParticles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) dustParticles.splice(i, 1);
  }
}

function updateTimingForCar(car) {
  const closest = findClosestSplinePoint(car.x, car.y, car.hintIdx);
  if (!closest) return;
  car.hintIdx = closest.idx;
  const s = closest.pt.s;
  const frac = s / Math.max(1, state.totalLengthPx);
  const now = performance.now();

  if (frac > 0.35 && frac < 0.65) raceTimer.passedMid = true;

  const newSec = closest.pt.sector;
  if (newSec !== raceTimer.currentSector && newSec > raceTimer.currentSector) {
    const secTime = (now - raceTimer.sectorStart) / 1000;
    const prevSec = raceTimer.currentSector;
    if (raceTimer.bestSectors[prevSec] === null || secTime < raceTimer.bestSectors[prevSec]) {
      raceTimer.bestSectors[prevSec] = secTime;
      raceTimer.lastSectorColors[prevSec] = 'pb';
    } else {
      raceTimer.lastSectorColors[prevSec] = '';
    }
    raceTimer.sectorStart = now;
    raceTimer.currentSector = newSec;
  }

  if (raceTimer.passedMid && raceTimer.lastS > state.totalLengthPx * 0.78 && s < state.totalLengthPx * 0.22) {
    const lapSec = (now - raceTimer.lapStart) / 1000;
    if (lapSec > 3) {
      if (raceTimer.bestLap === null || lapSec < raceTimer.bestLap) {
        raceTimer.bestLap = lapSec;
        showToast(`New Best Lap: ${formatLapTime(lapSec)}`);
      }
      raceTimer.lap++;
      raceTimer.lapStart = now;
      raceTimer.sectorStart = now;
      raceTimer.passedMid = false;
      raceTimer.currentSector = 0;
    }
  }
  raceTimer.lastS = s;
}

export function updateRaceHUD(now) {
  if (!playerCar) return;
  const kmh = Math.round(playerCar.speed * 2.25);
  const gear = kmh < 5 ? 'N' : Math.min(8, Math.max(1, Math.ceil(kmh / 44)));
  const gearMin = gear === 'N' ? 0 : (gear - 1) * 44;
  const rpmPct = gear === 'N' ? 8 : Math.min(100, Math.max(18, ((kmh - gearMin) / 46) * 100));

  document.getElementById('hud-speed').textContent = String(kmh);
  document.getElementById('hud-gear').textContent = String(gear);
  document.getElementById('hud-rpm-bar').style.width = rpmPct + '%';
  document.getElementById('hud-lap').textContent = String(raceTimer.lap);

  const drsEl = document.getElementById('hud-drs-badge');
  if (drsEl) drsEl.classList.toggle('drs-active', Boolean(playerCar.drsOpen));

  const elapsed = now ? (now - raceTimer.lapStart) / 1000 : 0;
  document.getElementById('hud-time').textContent = formatLapTime(elapsed);
  document.getElementById('hud-best').textContent = formatLapTime(raceTimer.bestLap);

  for (let i = 0; i < 3; i++) {
    const el = document.getElementById('hud-s' + (i + 1));
    if (!el) continue;
    el.className = 'sector-pill';
    if (i === raceTimer.currentSector) el.classList.add(`active-s${i + 1}`);
    else if (raceTimer.lastSectorColors[i] === 'pb') el.classList.add('pb');
  }

  updateEngineAudio(rpmPct, kmh, playerCar.drsOpen);
}
