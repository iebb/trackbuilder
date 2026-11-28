import { state, formatLapTime } from './state.js';

function catmullRomPoint(p0, p1, p2, p3, t, tension = 0.5) {
  const dist = (a, b) => Math.max(1e-3, Math.hypot(b.x - a.x, b.y - a.y));
  const t0 = 0;
  const t1 = t0 + Math.pow(dist(p0, p1), tension);
  const t2 = t1 + Math.pow(dist(p1, p2), tension);
  const t3 = t2 + Math.pow(dist(p2, p3), tension);
  const tt = t1 + t * (t2 - t1);

  const lerpPt = (a, b, ta, tb) => {
    const f = (tt - ta) / Math.max(1e-5, tb - ta);
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      w: (a.w || 34) + ((b.w || 34) - (a.w || 34)) * f
    };
  };

  const A1 = lerpPt(p0, p1, t0, t1);
  const A2 = lerpPt(p1, p2, t1, t2);
  const A3 = lerpPt(p2, p3, t2, t3);
  const B1 = lerpPt(A1, A2, t0, t2);
  const B2 = lerpPt(A2, A3, t1, t3);
  return lerpPt(B1, B2, t1, t2);
}

/**
 * Hermite interpolation for street mode (low tangent magnitude = crisp corners, straight mids)
 */
function streetSegmentPoint(p0, p1, p2, p3, t) {
  const mScale = 0.22; // tight cornering radius for street intersections
  const m1x = (p2.x - p0.x) * mScale;
  const m1y = (p2.y - p0.y) * mScale;
  const m2x = (p3.x - p1.x) * mScale;
  const m2y = (p3.y - p1.y) * mScale;

  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return {
    x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
    y: h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y,
    w: (p1.w || 34) + ((p2.w || 34) - (p1.w || 34)) * t
  };
}

export function rebuildSpline() {
  const N = state.nodes.length;
  if (N < 3) {
    state.spline = [];
    state.drsZones = [];
    return;
  }

  const samples = [];
  for (let i = 0; i < N; i++) {
    const p0 = state.nodes[(i - 1 + N) % N];
    const p1 = state.nodes[i];
    const p2 = state.nodes[(i + 1) % N];
    const p3 = state.nodes[(i + 2) % N];
    const segMode = p1.mode || 'spline';
    const isDrs = Boolean(p1.drs);

    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(8, Math.min(36, Math.round(segLen / 10)));

    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      let pt;
      if (segMode === 'straight') {
        pt = {
          x: p1.x + (p2.x - p1.x) * t,
          y: p1.y + (p2.y - p1.y) * t,
          w: (p1.w || 34) + ((p2.w || 34) - (p1.w || 34)) * t
        };
      } else if (segMode === 'street') {
        pt = streetSegmentPoint(p0, p1, p2, p3, t);
      } else {
        // If neighboring segment is straight, clamp virtual endpoint to avoid wobble overshoot
        const prevMode = p0.mode || 'spline';
        const nextMode = p2.mode || 'spline';
        const vp0 = prevMode === 'straight'
          ? { x: p1.x - (p1.x - p0.x) * 0.25, y: p1.y - (p1.y - p0.y) * 0.25, w: p1.w }
          : p0;
        const vp3 = nextMode === 'straight'
          ? { x: p2.x + (p3.x - p2.x) * 0.25, y: p2.y + (p3.y - p2.y) * 0.25, w: p2.w }
          : p3;
        pt = catmullRomPoint(vp0, p1, p2, vp3, t, 0.5);
      }

      samples.push({
        x: pt.x,
        y: pt.y,
        w: pt.w || 34,
        segIdx: i,
        segMode,
        isDrs,
        t,
        tx: 1, ty: 0, nx: 0, ny: 1,
        k: 0, s: 0, sector: 0,
        vMax: 96, v: 96, braking: 0
      });
    }
  }

  const M = samples.length;
  let cumS = 0;
  for (let i = 0; i < M; i++) {
    const prev = samples[(i - 1 + M) % M];
    const curr = samples[i];
    const next = samples[(i + 1) % M];
    if (i > 0) cumS += Math.hypot(curr.x - prev.x, curr.y - prev.y);
    curr.s = cumS;

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(1e-4, Math.hypot(dx, dy));
    curr.tx = dx / len;
    curr.ty = dy / len;
    curr.nx = -curr.ty;
    curr.ny = curr.tx;

    const ax = curr.x - prev.x, ay = curr.y - prev.y;
    const bx = next.x - curr.x, by = next.y - curr.y;
    const cx = next.x - prev.x, cy = next.y - prev.y;
    const cross = ax * by - ay * bx;
    const denom = Math.max(1e-4, Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy));
    curr.k = (2 * cross) / denom;
  }

  const lastSeg = Math.hypot(samples[0].x - samples[M - 1].x, samples[0].y - samples[M - 1].y);
  state.totalLengthPx = Math.max(1, cumS + lastSeg);

  // Assign Sectors (0 = S1, 1 = S2, 2 = S3)
  const [s1Frac, s2Frac] = state.sectors;
  for (let i = 0; i < M; i++) {
    const frac = samples[i].s / state.totalLengthPx;
    samples[i].sector = frac < s1Frac ? 0 : (frac < s2Frac ? 1 : 2);
  }

  // Smooth curvature slightly
  const smoothK = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    let sum = 0;
    for (let d = -2; d <= 2; d++) sum += samples[(i + d + M) % M].k;
    smoothK[i] = sum / 5;
  }
  for (let i = 0; i < M; i++) samples[i].k = smoothK[i];

  // Collect contiguous DRS zones + detection points
  const drsZones = [];
  let inDrs = false, startIdx = 0;
  for (let i = 0; i < M; i++) {
    if (samples[i].isDrs && !inDrs) {
      inDrs = true;
      startIdx = i;
    } else if (!samples[i].isDrs && inDrs) {
      inDrs = false;
      const detectIdx = (startIdx - Math.min(24, Math.floor(M * 0.05)) + M) % M;
      drsZones.push({ startIdx, endIdx: i - 1, detectIdx });
    }
  }
  if (inDrs) {
    const detectIdx = (startIdx - Math.min(24, Math.floor(M * 0.05)) + M) % M;
    drsZones.push({ startIdx, endIdx: M - 1, detectIdx });
  }
  state.drsZones = drsZones;

  // Physics speed profile (accounts for DRS top-speed boost!)
  const pxToMeters = state.osm.metersPerPx || 2.6;
  const baseMaxV = 94;    // m/s (~338 km/h)
  const drsMaxV = 104;    // m/s (~374 km/h with DRS open)
  const latGrip = 34;     // m/s^2
  const accelMax = 14.5;
  const brakeMax = 38.0;

  for (let i = 0; i < M; i++) {
    const absK_m = Math.abs(samples[i].k) / pxToMeters;
    const localMax = samples[i].isDrs ? drsMaxV : baseMaxV;
    const vCorner = absK_m > 1e-4 ? Math.sqrt(latGrip / absK_m) : localMax;
    samples[i].vMax = Math.min(localMax, Math.max(14, vCorner));
    samples[i].v = samples[i].vMax;
  }

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < M; i++) {
      const curr = samples[i];
      const next = samples[(i + 1) % M];
      const ds = Math.hypot(next.x - curr.x, next.y - curr.y) * pxToMeters;
      const localAccel = curr.isDrs ? accelMax * 1.15 : accelMax;
      const vNext = Math.sqrt(curr.v * curr.v + 2 * localAccel * ds);
      if (vNext < next.v) next.v = vNext;
    }
    for (let i = M - 1; i >= 0; i--) {
      const curr = samples[i];
      const prev = samples[(i - 1 + M) % M];
      const ds = Math.hypot(curr.x - prev.x, curr.y - prev.y) * pxToMeters;
      const vPrev = Math.sqrt(curr.v * curr.v + 2 * brakeMax * ds);
      if (vPrev < prev.v) prev.v = vPrev;
    }
  }

  let estLapSec = 0, vMaxSeen = 0, flatOutDist = 0;
  for (let i = 0; i < M; i++) {
    const curr = samples[i];
    const next = samples[(i + 1) % M];
    const ds = Math.hypot(next.x - curr.x, next.y - curr.y) * pxToMeters;
    const dv = next.v - curr.v;
    curr.braking = dv < -0.35 ? Math.min(1, -dv / 3.5) : 0;
    estLapSec += ds / Math.max(10, curr.v);
    if (curr.v > vMaxSeen) vMaxSeen = curr.v;
    if (curr.v > 75) flatOutDist += ds;
  }

  // Distinct turn detection
  const turns = [];
  let inTurn = false, peakIdx = -1, peakK = 0;
  for (let i = 0; i < M; i++) {
    const ak = Math.abs(samples[i].k);
    if (ak > 0.0085) {
      if (!inTurn) { inTurn = true; peakIdx = i; peakK = ak; }
      else if (ak > peakK) { peakIdx = i; peakK = ak; }
    } else if (inTurn) {
      inTurn = false;
      if (peakK > 0.011) turns.push({ idx: peakIdx, k: samples[peakIdx].k });
    }
  }
  if (inTurn && peakK > 0.011) turns.push({ idx: peakIdx, k: samples[peakIdx].k });

  state.spline = samples;
  state.turns = turns;

  const lengthKm = (state.totalLengthPx * pxToMeters) / 1000;
  const flatRatio = flatOutDist / Math.max(1, state.totalLengthPx * pxToMeters);
  const streetSegs = state.nodes.filter(n => n.mode === 'street').length;

  let character = 'Balanced Grand Prix';
  if (streetSegs >= state.nodes.length * 0.45) character = 'Street Circuit';
  else if (flatRatio > 0.56) character = 'High-Speed Power Circuit';
  else if (flatRatio < 0.28 || turns.length >= 16) character = 'Technical Downforce';
  else if (lengthKm < 3.4) character = 'Compact Club Circuit';

  state.stats = {
    lengthKm,
    turnCount: turns.length,
    drsCount: drsZones.length,
    estLap: estLapSec,
    vmax: Math.round(vMaxSeen * 3.6),
    character
  };

  updateTelemetryUI();
}

export function updateTelemetryUI() {
  const el = (id) => document.getElementById(id);
  if (el('stat-length')) el('stat-length').textContent = state.stats.lengthKm.toFixed(2) + ' km';
  if (el('stat-turns')) el('stat-turns').textContent = String(state.stats.turnCount);
  if (el('stat-drs')) el('stat-drs').textContent = String(state.stats.drsCount);
  if (el('stat-lap')) el('stat-lap').textContent = formatLapTime(state.stats.estLap, 1);
  if (el('stat-vmax')) el('stat-vmax').textContent = state.stats.vmax + ' km/h';
  if (el('stat-character')) el('stat-character').textContent = state.stats.character;
  if (el('track-name-badge')) el('track-name-badge').textContent = state.trackName;
}

export function autoDetectDrsZones() {
  const N = state.nodes.length;
  if (N < 4) return 0;
  const segs = state.nodes.map((n, i) => {
    const next = state.nodes[(i + 1) % N];
    return { i, len: Math.hypot(next.x - n.x, next.y - n.y) };
  }).sort((a, b) => b.len - a.len);

  state.nodes.forEach(n => { n.drs = false; });
  const targetCount = Math.min(3, Math.max(1, Math.floor(N / 5)));
  let assigned = 0;
  for (const s of segs) {
    if (assigned >= targetCount) break;
    if (s.len < 100 && assigned > 0) break;
    // Avoid adjacent DRS zones
    const prev = state.nodes[(s.i - 1 + N) % N];
    const next = state.nodes[(s.i + 1) % N];
    if (prev.drs || next.drs) continue;
    state.nodes[s.i].drs = true;
    assigned++;
  }
  rebuildSpline();
  return assigned;
}

export function lockLongStraights() {
  const N = state.nodes.length;
  if (N < 4) return 0;
  const lengths = state.nodes.map((n, i) => {
    const next = state.nodes[(i + 1) % N];
    return Math.hypot(next.x - n.x, next.y - n.y);
  });
  const avg = lengths.reduce((a, b) => a + b, 0) / N;
  let count = 0;
  state.nodes.forEach((n, i) => {
    if (lengths[i] > avg * 1.25) {
      n.mode = 'straight';
      count++;
    }
  });
  rebuildSpline();
  return count;
}

export function getSplinePointAtS(s) {
  const M = state.spline.length;
  if (!M) return null;
  const wrapped = ((s % state.totalLengthPx) + state.totalLengthPx) % state.totalLengthPx;
  let lo = 0, hi = M - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (state.spline[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = state.spline[lo];
  const b = state.spline[(lo + 1) % M];
  const segS = lo === M - 1 ? (state.totalLengthPx - a.s) : (b.s - a.s);
  const frac = segS > 1e-4 ? (wrapped - a.s) / segS : 0;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    tx: a.tx + (b.tx - a.tx) * frac,
    ty: a.ty + (b.ty - a.ty) * frac,
    nx: a.nx + (b.nx - a.nx) * frac,
    ny: a.ny + (b.ny - a.ny) * frac,
    w: a.w + (b.w - a.w) * frac,
    v: a.v + (b.v - a.v) * frac,
    isDrs: a.isDrs,
    sector: a.sector,
    idx: lo
  };
}

export function findClosestSplinePoint(x, y, hintIdx = -1) {
  const M = state.spline.length;
  if (!M) return null;
  let bestIdx = 0, bestD2 = Infinity;
  if (hintIdx >= 0 && hintIdx < M) {
    for (let d = -30; d <= 30; d++) {
      const i = (hintIdx + d + M) % M;
      const p = state.spline[i];
      const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
    }
    if (bestD2 < 150 * 150) return { pt: state.spline[bestIdx], idx: bestIdx, dist: Math.sqrt(bestD2) };
  }
  for (let i = 0; i < M; i++) {
    const p = state.spline[i];
    const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
  }
  return { pt: state.spline[bestIdx], idx: bestIdx, dist: Math.sqrt(bestD2) };
}
