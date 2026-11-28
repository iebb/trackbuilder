import { state, formatLapTime, showToast } from './state.js';
import { getSplinePointAtS, findClosestSplinePoint } from './spline.js';
import { updateEngineAudio } from './audio.js';

export const keys = { up: false, down: false, left: false, right: false, brake: false };
export let playerCar = null;
export let aiCars = [];
export let skidMarks = [];
export let dustParticles = [];

export const F1_ROSTER = [
  { code: 'VER', name: 'Verstappen', team: 'Red Bull', color: '#3671C6', tyre: 'M', skill: 1.00 },
  { code: 'NOR', name: 'Norris', team: 'McLaren', color: '#FF8000', tyre: 'M', skill: 0.992 },
  { code: 'LEC', name: 'Leclerc', team: 'Ferrari', color: '#E8002D', tyre: 'S', skill: 0.986 },
  { code: 'PIA', name: 'Piastri', team: 'McLaren', color: '#FF8000', tyre: 'M', skill: 0.981 },
  { code: 'HAM', name: 'Hamilton', team: 'Ferrari', color: '#E8002D', tyre: 'H', skill: 0.976 },
  { code: 'RUS', name: 'Russell', team: 'Mercedes', color: '#27F4D2', tyre: 'M', skill: 0.971 },
  { code: 'SAI', name: 'Sainz', team: 'Williams', color: '#64C4FF', tyre: 'S', skill: 0.962 },
  { code: 'ALO', name: 'Alonso', team: 'Aston Martin', color: '#229971', tyre: 'H', skill: 0.956 },
  { code: 'GAS', name: 'Gasly', team: 'Alpine', color: '#FF87BC', tyre: 'M', skill: 0.948 },
  { code: 'TSU', name: 'Tsunoda', team: 'RB', color: '#6692FF', tyre: 'S', skill: 0.942 }
];

export let overallBestSectors = [null, null, null];
export let overallBestLap = null;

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

function makeDriverTelemetry(now, initialLap = 1, initialDist = 0) {
  return {
    lap: initialLap,
    totalDist: initialDist,
    lapStart: now,
    sectorStart: now,
    currentSector: 0,
    lastS: 0,
    bestLap: null,
    lastLap: null,
    bestSectors: [null, null, null],
    sectorStates: ['', '', ''], // 'purple' | 'green' | 'yellow' | ''
    gapSec: 0,
    intervalSec: 0
  };
}

export function initRaceCars() {
  if (!state.spline.length) return;
  const now = performance.now();
  const startPt = state.spline[0];
  const angle = Math.atan2(startPt.ty, startPt.tx);

  overallBestSectors = [null, null, null];
  overallBestLap = null;

  const isLive = state.mode === 'live';

  if (isLive) {
    // Spawn full 10-car F1 Live Timing grid already at racing speed, staggered cleanly
    playerCar = null;
    aiCars = [];
    const spacing = Math.min(46, Math.max(18, state.totalLengthPx / 18));
    for (let i = 0; i < F1_ROSTER.length; i++) {
      const drv = F1_ROSTER[i];
      const startOffset = (state.totalLengthPx - i * spacing) % state.totalLengthPx;
      const sp = getSplinePointAtS(startOffset);
      const lat = (i % 2 === 0 ? -1 : 1) * Math.min(3.5, sp.w * 0.22);
      const car = {
        code: drv.code,
        name: drv.name,
        team: drv.team,
        tyre: drv.tyre,
        x: sp.x + sp.nx * lat,
        y: sp.y + sp.ny * lat,
        angle: Math.atan2(sp.ty, sp.tx),
        speed: sp.v * 1.15 * drv.skill,
        drsOpen: Boolean(sp.isDrs),
        aiS: startOffset,
        aiLat: lat,
        aiSkill: drv.skill + (Math.random() - 0.5) * 0.012,
        color: drv.color,
        accent: '#f8fafc',
        isAI: true,
        timing: makeDriverTelemetry(now, 1, -i * spacing)
      };
      car.timing.lastS = startOffset;
      car.timing.currentSector = sp.sector;
      aiCars.push(car);
    }
    if (state.selectedDriver && !aiCars.some(c => c.code === state.selectedDriver)) {
      state.selectedDriver = null;
    }
  } else {
    playerCar = {
      code: 'YOU',
      name: 'Player',
      team: 'Custom',
      tyre: 'S',
      x: startPt.x - startPt.tx * 12,
      y: startPt.y - startPt.ty * 12,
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
      aiS: Math.max(0, state.totalLengthPx - 12),
      aiLat: 0,
      aiSkill: 0.985,
      timing: makeDriverTelemetry(now, 1, -12)
    };

    aiCars = [];
    const count = state.options.aiCount;
    for (let i = 0; i < count; i++) {
      const drv = F1_ROSTER[i % F1_ROSTER.length];
      const gridBack = 28 + i * 18;
      const gridLat = (i % 2 === 0 ? -1 : 1) * Math.min(4, startPt.w * 0.25);
      const sp = getSplinePointAtS(state.totalLengthPx - gridBack);
      const car = {
        code: drv.code,
        name: drv.name,
        team: drv.team,
        tyre: drv.tyre,
        x: sp.x + sp.nx * gridLat,
        y: sp.y + sp.ny * gridLat,
        angle: Math.atan2(sp.ty, sp.tx),
        speed: 0,
        drsOpen: false,
        aiS: (state.totalLengthPx - gridBack + state.totalLengthPx) % state.totalLengthPx,
        aiLat: gridLat,
        aiSkill: drv.skill - 0.04 + Math.random() * 0.06,
        color: drv.color,
        accent: '#f8fafc',
        isAI: true,
        timing: makeDriverTelemetry(now, 1, -gridBack)
      };
      car.timing.lastS = car.aiS;
      car.timing.currentSector = sp.sector;
      aiCars.push(car);
    }
  }

  skidMarks = [];
  dustParticles = [];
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

function updateCarLiveTiming(car, currS, currSector, now) {
  const t = car.timing;
  if (!t) return;
  let ds = currS - t.lastS;
  if (ds < -state.totalLengthPx * 0.5) {
    // Crossed Start/Finish line
    ds += state.totalLengthPx;
    const lapSec = (now - t.lapStart) / 1000;
    if (lapSec > 3) {
      // Complete S3
      const s3Time = (now - t.sectorStart) / 1000;
      recordSector(t, 2, s3Time);
      t.lastLap = lapSec;
      if (t.bestLap === null || lapSec < t.bestLap) t.bestLap = lapSec;
      if (overallBestLap === null || lapSec < overallBestLap) overallBestLap = lapSec;
      t.lap++;
      t.lapStart = now;
      t.sectorStart = now;
      t.currentSector = 0;
    }
  } else if (ds > state.totalLengthPx * 0.5) {
    ds -= state.totalLengthPx;
  }
  t.totalDist += Math.max(0, ds);

  if (currSector !== t.currentSector && currSector > t.currentSector) {
    const secTime = (now - t.sectorStart) / 1000;
    recordSector(t, t.currentSector, secTime);
    t.sectorStart = now;
    t.currentSector = currSector;
  }
  t.lastS = currS;
}

function recordSector(t, secIdx, secTime) {
  if (secTime < 0.5) return;
  if (overallBestSectors[secIdx] === null || secTime < overallBestSectors[secIdx]) {
    overallBestSectors[secIdx] = secTime;
    t.bestSectors[secIdx] = secTime;
    t.sectorStates[secIdx] = 'purple';
  } else if (t.bestSectors[secIdx] === null || secTime < t.bestSectors[secIdx]) {
    t.bestSectors[secIdx] = secTime;
    t.sectorStates[secIdx] = 'green';
  } else {
    t.sectorStates[secIdx] = 'yellow';
  }
}

function stepAICar(car, dt, now) {
  const lookAhead = getSplinePointAtS(car.aiS + 26);
  const currPt = getSplinePointAtS(car.aiS);
  if (!currPt || !lookAhead) return;

  car.drsOpen = Boolean(currPt.isDrs);
  const drsMult = car.drsOpen ? 1.12 : 1.0;
  // Subtle organic pace variation so F1 Live Timing battles feel dynamic
  const paceWave = 1 + Math.sin(now * 0.00045 + car.aiSkill * 40) * 0.018;
  const targetSpd = lookAhead.v * 1.42 * car.aiSkill * drsMult * paceWave;

  if (car.speed < targetSpd) car.speed = Math.min(targetSpd, car.speed + 98 * drsMult * dt);
  else car.speed = Math.max(targetSpd, car.speed - 195 * dt);

  car.aiS = (car.aiS + car.speed * dt) % state.totalLengthPx;
  const apexOffset = Math.max(-1, Math.min(1, lookAhead.v < 65 ? (state.spline[lookAhead.idx].k * 40) : 0)) * (currPt.w * 0.25);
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

  updateCarLiveTiming(car, car.aiS, nextPt.sector, now);
}

export function getSortedLiveStandings() {
  const all = [];
  if (playerCar) all.push(playerCar);
  for (const c of aiCars) all.push(c);
  all.sort((a, b) => (b.timing?.totalDist ?? 0) - (a.timing?.totalDist ?? 0));

  const leader = all[0];
  const leaderDist = leader?.timing?.totalDist ?? 0;
  const avgSpeedPx = Math.max(40, (state.totalLengthPx / Math.max(10, state.stats.estLap || 90)));

  for (let i = 0; i < all.length; i++) {
    const c = all[i];
    if (!c.timing) continue;
    const prev = i > 0 ? all[i - 1] : c;
    c.timing.gapSec = Math.max(0, (leaderDist - c.timing.totalDist) / avgSpeedPx);
    c.timing.intervalSec = Math.max(0, ((prev.timing?.totalDist ?? 0) - c.timing.totalDist) / avgSpeedPx);
  }
  return all;
}

export function stepPhysics(dt) {
  const now = performance.now();

  if (playerCar) {
    if (playerCar.isAI) {
      stepAICar(playerCar, dt, now);
      updateTimingForCar(playerCar);
    } else {
      const closest = findClosestSplinePoint(playerCar.x, playerCar.y, playerCar.hintIdx);
      if (closest) {
        playerCar.hintIdx = closest.idx;
        playerCar.offTrack = closest.dist > Math.max(9, closest.pt.w * 0.68);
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
          x: playerCar.x - nfx * 4,
          y: playerCar.y - nfy * 4,
          nx: nrx * 2.2,
          ny: nry * 2.2
        });
        if (skidMarks.length > 260) skidMarks.shift();
      }
      if (playerCar.offTrack && playerCar.speed > 18 && Math.random() < 0.6) {
        dustParticles.push({
          x: playerCar.x - nfx * 5 + (Math.random() - 0.5) * 4,
          y: playerCar.y - nfy * 5 + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 14,
          vy: (Math.random() - 0.5) * 14,
          life: 0.45,
          size: 2.2 + Math.random() * 2.2
        });
      }

      updateTimingForCar(playerCar);
      if (closest) updateCarLiveTiming(playerCar, closest.pt.s, closest.pt.sector, now);
    }
  }

  for (const c of aiCars) stepAICar(c, dt, now);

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

let lastTowerUpdate = 0;
export function updateLiveTimingTower(now) {
  const tower = document.getElementById('f1-timing-tower');
  if (!tower) return;
  const showTower = state.mode === 'live' || (state.mode !== 'build' && state.renderStyle === 'f1live');
  tower.classList.toggle('hidden', !showTower);
  if (!showTower) return;

  if (now - lastTowerUpdate < 160) return;
  lastTowerUpdate = now;

  const standings = getSortedLiveStandings();
  if (!standings.length) return;

  const lapEl = document.getElementById('f1-tower-lap');
  if (lapEl) lapEl.textContent = `LAP ${standings[0].timing?.lap || 1} / 44`;

  const body = document.getElementById('f1-tower-rows');
  if (!body) return;

  let html = '';
  for (let i = 0; i < standings.length; i++) {
    const c = standings[i];
    const t = c.timing;
    const isSel = state.selectedDriver === c.code;
    const gapText = i === 0 ? 'LEADER' : `+${t.gapSec.toFixed(3)}`;
    const sDots = [0, 1, 2].map(si => {
      const st = t.sectorStates[si] || (t.currentSector === si ? 'active' : '');
      return `<span class="f1-sdot ${st}"></span>`;
    }).join('');
    const tyreClass = c.tyre === 'S' ? 'tyre-s' : c.tyre === 'M' ? 'tyre-m' : 'tyre-h';
    html += `
      <div class="f1-row${isSel ? ' selected' : ''}" data-driver="${c.code}">
        <span class="f1-pos mono">${i + 1}</span>
        <span class="f1-team-bar" style="background:${c.color}"></span>
        <span class="f1-code">${c.code}</span>
        <span class="f1-sectors">${sDots}</span>
        <span class="f1-gap mono">${gapText}</span>
        <span class="f1-drs${c.drsOpen ? ' on' : ''}">DRS</span>
        <span class="f1-tyre ${tyreClass}">${c.tyre}</span>
      </div>`;
  }
  body.innerHTML = html;
}

export function updateRaceHUD(now) {
  updateLiveTimingTower(now || performance.now());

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
