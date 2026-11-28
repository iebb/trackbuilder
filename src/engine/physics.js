import { state, formatLapTime, showToast } from './state.js';
import { CAR_PROFILES, getCarProfile, solveProfileOnSpline } from '../data/profiles.js';
import { getSplinePointAtS, findClosestSplinePoint } from './spline.js';
import { updateEngineAudio } from './audio.js';

export const keys = { up: false, down: false, left: false, right: false, brake: false };
export let playerCar = null;
export let aiCars = [];
export let skidMarks = [];
export let dustParticles = [];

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

function makeClassTelemetry(now, initialLap = 1, initialDist = 0, estLap = 0) {
  return {
    lap: initialLap,
    totalDist: initialDist,
    lapStart: now,
    sectorStart: now,
    currentSector: 0,
    lastS: 0,
    bestLap: null,
    lastLap: null,
    estLap,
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
  const pxToMeters = state.osm.metersPerPx || 2.6;

  overallBestSectors = [null, null, null];
  overallBestLap = null;

  const isLive = state.mode === 'live';

  if (isLive) {
    // Multi-Class Live Timing Simulation: every car profile runs its own true physics speed curve!
    playerCar = null;
    aiCars = [];
    const spacing = Math.min(34, Math.max(12, state.totalLengthPx / 24));
    for (let i = 0; i < CAR_PROFILES.length; i++) {
      const profile = CAR_PROFILES[i];
      const solved = solveProfileOnSpline(state.spline, pxToMeters, profile);
      const startOffset = (state.totalLengthPx - i * spacing + state.totalLengthPx) % state.totalLengthPx;
      const sp = getSplinePointAtS(startOffset);
      const lat = (i % 2 === 0 ? -1 : 1) * Math.min(2.2, sp.w * 0.25);
      const initV = solved.vArr[sp.idx] || profile.baseMaxV * 0.7;
      const car = {
        profile,
        code: profile.code,
        name: profile.name,
        color: profile.color,
        accent: '#f8fafc',
        vArr: solved.vArr,
        x: sp.x + sp.nx * lat,
        y: sp.y + sp.ny * lat,
        angle: Math.atan2(sp.ty, sp.tx),
        speedMs: initV,
        speed: initV / pxToMeters,
        drsOpen: Boolean(profile.hasDrs && sp.isDrs),
        aiS: startOffset,
        aiLat: lat,
        isAI: true,
        timing: makeClassTelemetry(now, 1, -i * spacing, solved.estLapSec)
      };
      car.timing.lastS = startOffset;
      car.timing.currentSector = sp.sector;
      aiCars.push(car);
    }
    if (state.selectedClass && !aiCars.some(c => c.code === state.selectedClass)) {
      state.selectedClass = null;
    }
  } else {
    const activeProfile = getCarProfile(state.activeProfileId);
    const activeSolved = solveProfileOnSpline(state.spline, pxToMeters, activeProfile);

    playerCar = {
      profile: activeProfile,
      code: activeProfile.code,
      name: activeProfile.name,
      color: activeProfile.color,
      accent: '#ffffff',
      vArr: activeSolved.vArr,
      x: startPt.x - startPt.tx * 10,
      y: startPt.y - startPt.ty * 10,
      vx: 0,
      vy: 0,
      angle,
      speedMs: 0,
      speed: 0,
      hintIdx: 0,
      offTrack: false,
      drsOpen: false,
      isAI: state.mode === 'ai',
      aiS: Math.max(0, state.totalLengthPx - 10),
      aiLat: 0,
      timing: makeClassTelemetry(now, 1, -10, activeSolved.estLapSec)
    };

    // AI comparison classes (distinct car profiles, no driver names)
    const comparisonPool = CAR_PROFILES.filter(p => p.id !== activeProfile.id);
    aiCars = [];
    const count = state.options.aiCount;
    for (let i = 0; i < count; i++) {
      const prof = comparisonPool[i % comparisonPool.length];
      const solved = solveProfileOnSpline(state.spline, pxToMeters, prof);
      const gridBack = 22 + i * 14;
      const gridLat = (i % 2 === 0 ? -1 : 1) * Math.min(2.5, startPt.w * 0.28);
      const sp = getSplinePointAtS(state.totalLengthPx - gridBack);
      const car = {
        profile: prof,
        code: prof.code,
        name: prof.name,
        color: prof.color,
        accent: '#f8fafc',
        vArr: solved.vArr,
        x: sp.x + sp.nx * gridLat,
        y: sp.y + sp.ny * gridLat,
        angle: Math.atan2(sp.ty, sp.tx),
        speedMs: 0,
        speed: 0,
        drsOpen: false,
        aiS: (state.totalLengthPx - gridBack + state.totalLengthPx) % state.totalLengthPx,
        aiLat: gridLat,
        isAI: true,
        timing: makeClassTelemetry(now, 1, -gridBack, solved.estLapSec)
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
    ds += state.totalLengthPx;
    const lapSec = (now - t.lapStart) / 1000;
    if (lapSec > 3) {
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
  if (secTime < 0.4) return;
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

function stepProfileCar(car, dt, now) {
  const pxToMeters = state.osm.metersPerPx || 2.6;
  const currPt = getSplinePointAtS(car.aiS);
  const lookAhead = getSplinePointAtS(car.aiS + 16);
  if (!currPt || !lookAhead) return;

  const prof = car.profile;
  car.drsOpen = Boolean(prof.hasDrs && currPt.isDrs);

  // Use each car profile's exact solved physics speed (m/s)
  const targetMs = (car.vArr && car.vArr[lookAhead.idx]) ? car.vArr[lookAhead.idx] : lookAhead.v;
  const accelMs = car.drsOpen ? prof.accelMax * 1.12 : prof.accelMax;
  const brakeMs = prof.brakeMax;

  if (car.speedMs < targetMs) {
    car.speedMs = Math.min(targetMs, car.speedMs + accelMs * 1.8 * dt);
  } else {
    car.speedMs = Math.max(targetMs, car.speedMs - brakeMs * 1.8 * dt);
  }

  // Convert m/s to world px/s (with slight visual simulation tempo 1.65x so full-track laps are engaging)
  const simTempo = state.mode === 'live' ? 1.65 : 1.35;
  car.speed = (car.speedMs / pxToMeters) * simTempo;

  car.aiS = (car.aiS + car.speed * dt) % state.totalLengthPx;
  const nextPt = getSplinePointAtS(car.aiS);
  const targetLat = state.spline[nextPt.idx]?.rlOff || 0;
  car.aiLat += (targetLat - car.aiLat) * Math.min(1, dt * 4);

  const nx = nextPt.x + nextPt.nx * car.aiLat;
  const ny = nextPt.y + nextPt.ny * car.aiLat;
  const targetAng = Math.atan2(ny - car.y, nx - car.x);
  let diff = targetAng - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  car.angle += diff * Math.min(1, dt * 14);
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
  const pxToMeters = state.osm.metersPerPx || 2.6;
  const avgSpeedPx = Math.max(30, (68 / pxToMeters) * 1.65);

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
      stepProfileCar(playerCar, dt, now);
      updateTimingForCar(playerCar);
    } else {
      const prof = playerCar.profile || getCarProfile(state.activeProfileId);
      const pxToMeters = state.osm.metersPerPx || 2.6;
      const closest = findClosestSplinePoint(playerCar.x, playerCar.y, playerCar.hintIdx);
      if (closest) {
        playerCar.hintIdx = closest.idx;
        playerCar.offTrack = closest.dist > Math.max(6, closest.pt.w * 0.75);
        playerCar.drsOpen = !playerCar.offTrack && prof.hasDrs && Boolean(closest.pt.isDrs) && keys.up && !keys.down;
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

      // Scale Drive-mode feel directly from active Car Profile characteristics
      const maxMs = playerCar.offTrack ? 28 : (playerCar.drsOpen ? prof.drsMaxV : prof.baseMaxV);
      const maxSpeed = (maxMs / pxToMeters) * 1.45;
      const accel = (playerCar.offTrack ? 12 : prof.accelMax * (playerCar.drsOpen ? 1.15 : 1.0)) * 2.4;
      const brakePower = prof.brakeMax * 2.4;

      if (throttle) vFwd += accel * dt;
      if (reverse) {
        if (vFwd > 6) vFwd -= brakePower * dt;
        else vFwd -= 24 * dt;
      }
      if (handbrake) vFwd *= Math.max(0, 1 - 3.2 * dt);

      const drag = playerCar.offTrack ? 2.4 : (playerCar.drsOpen ? 0.22 : 0.34);
      vFwd *= Math.max(0, 1 - drag * dt);
      vFwd = Math.max(-22, Math.min(maxSpeed, vFwd));

      const gripFactor = prof.latGrip / 35.0; // normalized around 1.0
      const speedFactor = Math.min(1, Math.abs(vFwd) / 14);
      const highSpeedDamp = 1 / (1 + Math.abs(vFwd) * (0.015 / Math.max(0.55, gripFactor)));
      const turnRate = (handbrake ? 3.8 : 2.9 * Math.pow(gripFactor, 0.35)) * speedFactor * highSpeedDamp;
      const dirSign = vFwd >= -1 ? 1 : -1;
      playerCar.angle += steerInput * turnRate * dirSign * dt;

      const grip = handbrake ? 2.2 : (playerCar.offTrack ? 3.5 : 7.5 * Math.pow(gripFactor, 0.5));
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
      playerCar.speedMs = (playerCar.speed / 1.45) * pxToMeters;

      const slipping = Math.abs(vLat) > 10 || (handbrake && playerCar.speed > 20) || (reverse && vFwd > 25);
      if (slipping && !playerCar.offTrack) {
        skidMarks.push({
          x: playerCar.x - nfx * 3,
          y: playerCar.y - nfy * 3,
          nx: nrx * 1.4,
          ny: nry * 1.4
        });
        if (skidMarks.length > 260) skidMarks.shift();
      }
      if (playerCar.offTrack && playerCar.speed > 10 && Math.random() < 0.6) {
        dustParticles.push({
          x: playerCar.x - nfx * 4 + (Math.random() - 0.5) * 3,
          y: playerCar.y - nfy * 4 + (Math.random() - 0.5) * 3,
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10,
          life: 0.45,
          size: 1.8 + Math.random() * 1.8
        });
      }

      updateTimingForCar(playerCar);
      if (closest) updateCarLiveTiming(playerCar, closest.pt.s, closest.pt.sector, now);
    }
  }

  for (const c of aiCars) stepProfileCar(c, dt, now);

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
  if (lapEl) lapEl.textContent = `LAP ${standings[0].timing?.lap || 1}`;

  const body = document.getElementById('f1-tower-rows');
  if (!body) return;

  let html = '';
  for (let i = 0; i < standings.length; i++) {
    const c = standings[i];
    const t = c.timing;
    const isSel = state.selectedClass === c.code;
    const gapText = i === 0 ? formatLapTime(t.estLap, 1) : `+${t.gapSec.toFixed(2)}`;
    const kmh = Math.round((c.speedMs || 0) * 3.6);
    const sDots = [0, 1, 2].map(si => {
      const st = t.sectorStates[si] || (t.currentSector === si ? 'active' : '');
      return `<span class="f1-sdot ${st}"></span>`;
    }).join('');
    html += `
      <div class="f1-row${isSel ? ' selected' : ''}" data-class="${c.code}">
        <span class="f1-pos mono">${i + 1}</span>
        <span class="f1-team-bar" style="background:${c.color}"></span>
        <span class="f1-code">${c.code}</span>
        <span class="f1-sectors">${sDots}</span>
        <span class="f1-gap mono">${gapText}</span>
        <span class="f1-drs${c.drsOpen ? ' on' : ''}">${c.profile?.hasDrs ? 'DRS' : '—'}</span>
        <span class="f1-spd mono">${kmh}</span>
      </div>`;
  }
  body.innerHTML = html;

  const footer = document.getElementById('f1-tower-footer');
  if (footer) {
    const sel = state.selectedClass ? standings.find(c => c.code === state.selectedClass) : null;
    if (sel && sel.profile) {
      const p = sel.profile;
      footer.textContent = `${p.name} • ${p.powerHp} hp • ${p.weightKg} kg • ${p.peakG} • Est ${formatLapTime(sel.timing.estLap, 1)}`;
    } else {
      footer.textContent = 'Click any car profile to inspect specs & follow';
    }
  }
}

export function updateRaceHUD(now) {
  updateLiveTimingTower(now || performance.now());

  if (!playerCar) return;
  const kmh = Math.round((playerCar.speedMs || 0) * 3.6);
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
