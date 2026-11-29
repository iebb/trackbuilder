import { state, formatLapTime } from './state.js';
import { getCarProfile, solveProfileOnSpline } from '../data/profiles.js';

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
      w: (a.w || 12) + ((b.w || 12) - (a.w || 12)) * f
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
    w: (p1.w || 12) + ((p2.w || 12) - (p1.w || 12)) * t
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
    const steps = Math.max(12, Math.min(48, Math.round(segLen / 5)));

    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      let pt;
      if (segMode === 'straight') {
        pt = {
          x: p1.x + (p2.x - p1.x) * t,
          y: p1.y + (p2.y - p1.y) * t,
          w: (p1.w || 12) + ((p2.w || 12) - (p1.w || 12)) * t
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
        w: pt.w || 12,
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

  // Smooth centerline curvature for kerb/turn detection
  const smoothK = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    let sum = 0;
    for (let d = -4; d <= 4; d++) sum += samples[(i + d + M) % M].k;
    smoothK[i] = sum / 9;
  }
  for (let i = 0; i < M; i++) samples[i].k = smoothK[i];

  // =========================================================================
  // MINIMUM-CURVATURE OPTIMAL RACING LINE SOLVER (4th-Order Biharmonic)
  // Minimizes ∫ κ² ds inside the corridor [-0.38*w, +0.38*w]:
  // Using the cubic/biharmonic stencil (-P_{i-2s} + 4P_{i-s} + 4P_{i+s} - P_{i+2s})/6
  // naturally swings WIDE on entry -> clips INSIDE APEX -> tracks WIDE on exit!
  // =========================================================================
  const alpha = new Float32Array(M);
  const px = new Float32Array(M);
  const py = new Float32Array(M);
  const halfBound = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    px[i] = samples[i].x;
    py[i] = samples[i].y;
    halfBound[i] = Math.max(1.2, samples[i].w * 0.36);
  }

  // Multi-scale biharmonic relaxation (coarse strides propagate wide entry/exit arcs,
  // fine strides lock smooth C2 apexes with zero oscillation)
  const strideList = [10, 5, 2, 1];
  for (const st of strideList) {
    const iters = st === 1 ? 40 : 22;
    const damp = st >= 5 ? 0.32 : 0.28;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < M; i++) {
        const im2 = (i - 2 * st + M) % M;
        const im1 = (i - st + M) % M;
        const ip1 = (i + st) % M;
        const ip2 = (i + 2 * st) % M;
        // 4th-order minimum-curvature target (small 12% 2nd-order regularization for stability)
        const bx = (4 * (px[im1] + px[ip1]) - (px[im2] + px[ip2])) / 6;
        const by = (4 * (py[im1] + py[ip1]) - (py[im2] + py[ip2])) / 6;
        const lx = 0.5 * (px[im1] + px[ip1]);
        const ly = 0.5 * (py[im1] + py[ip1]);
        const tx = bx * 0.88 + lx * 0.12;
        const ty = by * 0.88 + ly * 0.12;

        const s = samples[i];
        const proj = (tx - s.x) * s.nx + (ty - s.y) * s.ny;
        const clamped = Math.max(-halfBound[i], Math.min(halfBound[i], proj));
        const nextA = alpha[i] + (clamped - alpha[i]) * damp;
        alpha[i] = nextA;
        px[i] = s.x + s.nx * nextA;
        py[i] = s.y + s.ny * nextA;
      }
    }
  }

  // Final light smoothing pass on alpha so transitions are silky C2-smooth
  for (let pass = 0; pass < 2; pass++) {
    const nextA = new Float32Array(M);
    for (let i = 0; i < M; i++) {
      const a = (alpha[(i - 2 + M) % M] + 2 * alpha[(i - 1 + M) % M] + 4 * alpha[i] + 2 * alpha[(i + 1) % M] + alpha[(i + 2) % M]) / 10;
      nextA[i] = Math.max(-halfBound[i], Math.min(halfBound[i], a));
    }
    for (let i = 0; i < M; i++) {
      alpha[i] = nextA[i];
      px[i] = samples[i].x + samples[i].nx * alpha[i];
      py[i] = samples[i].y + samples[i].ny * alpha[i];
    }
  }

  // Compute macro-scale curvature directly on the optimal racing line (~30m chord eliminates GPS node C2 spikes!)
  const avgStepPx = state.totalLengthPx / Math.max(1, M);
  const kSpan = Math.max(3, Math.min(14, Math.round(14 / Math.max(0.5, avgStepPx))));
  const rawRlK = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    const im = (i - kSpan + M) % M;
    const ip = (i + kSpan) % M;
    const ax = px[i] - px[im], ay = py[i] - py[im];
    const bx = px[ip] - px[i], by = py[ip] - py[i];
    const cx = px[ip] - px[im], cy = py[ip] - py[im];
    const cross = ax * by - ay * bx;
    const denom = Math.max(1e-4, Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy));
    rawRlK[i] = (2 * cross) / denom;
  }

  // 2-pass Gaussian smoothing on racing-line curvature so speed profile is silky-smooth with zero node flickers
  let kBuf = rawRlK;
  for (let pass = 0; pass < 2; pass++) {
    const nextK = new Float32Array(M);
    for (let i = 0; i < M; i++) {
      let sum = 0;
      for (let d = -4; d <= 4; d++) sum += kBuf[(i + d + M) % M];
      nextK[i] = sum / 9;
    }
    kBuf = nextK;
  }
  for (let i = 0; i < M; i++) {
    samples[i].rlOff = alpha[i];
    samples[i].rlX = px[i];
    samples[i].rlY = py[i];
    samples[i].rlK = kBuf[i];
  }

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

  // Physics speed profile for active Car Profile on the optimal racing line
  const pxToMeters = state.osm.metersPerPx || 2.6;
  const activeProfile = getCarProfile(state.activeProfileId);
  const solved = solveProfileOnSpline(samples, pxToMeters, activeProfile);
  for (let i = 0; i < M; i++) {
    samples[i].v = solved.vArr[i];
    samples[i].vMax = activeProfile.hasDrs && samples[i].isDrs ? activeProfile.drsMaxV : activeProfile.baseMaxV;
    samples[i].braking = solved.brakeArr[i];
    samples[i].throttleState = solved.throttleArr[i];
  }
  const { estLapSec, vMaxSeen, flatOutDist } = solved;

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
