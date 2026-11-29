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

  const rawM = samples.length;
  let rawCumS = 0;
  for (let i = 0; i < rawM; i++) {
    const prev = samples[(i - 1 + rawM) % rawM];
    const curr = samples[i];
    if (i > 0) rawCumS += Math.hypot(curr.x - prev.x, curr.y - prev.y);
    curr.s = rawCumS;
  }
  const rawLastSeg = Math.hypot(samples[0].x - samples[rawM - 1].x, samples[0].y - samples[rawM - 1].y);
  const totalLen = Math.max(1, rawCumS + rawLastSeg);
  state.totalLengthPx = totalLen;

  // =========================================================================
  // 1. UNIFORM ARC-LENGTH RESAMPLING
  // Ensures constant spacing ds (~5.5m) everywhere so kerbs, curvature,
  // and the minimum-curvature racing line solver have zero spacing distortion!
  // =========================================================================
  const M = Math.max(240, Math.min(1100, Math.round(totalLen / 2.2)));
  const stepS = totalLen / M;
  const uniform = new Array(M);
  let rawIdx = 0;

  for (let i = 0; i < M; i++) {
    const targetS = i * stepS;
    while (rawIdx < rawM - 1 && samples[rawIdx + 1].s <= targetS) {
      rawIdx++;
    }
    const a = samples[rawIdx];
    const b = samples[(rawIdx + 1) % rawM];
    const segS = rawIdx === rawM - 1 ? (totalLen - a.s) : (b.s - a.s);
    const f = segS > 1e-5 ? Math.max(0, Math.min(1, (targetS - a.s) / segS)) : 0;

    uniform[i] = {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      w: a.w + (b.w - a.w) * f,
      segIdx: a.segIdx,
      segMode: a.segMode,
      isDrs: a.isDrs,
      t: a.t,
      tx: 1, ty: 0, nx: 0, ny: 1,
      k: 0, s: targetS, sector: 0,
      vMax: 96, v: 96, braking: 0, throttleState: 1
    };
  }

  // Compute tangents, normals & curvature on the uniform-arc-length centerline
  for (let i = 0; i < M; i++) {
    const prev = uniform[(i - 1 + M) % M];
    const curr = uniform[i];
    const next = uniform[(i + 1) % M];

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

  // Assign Sectors (0 = S1, 1 = S2, 2 = S3)
  const [s1Frac, s2Frac] = state.sectors;
  for (let i = 0; i < M; i++) {
    const frac = uniform[i].s / totalLen;
    uniform[i].sector = frac < s1Frac ? 0 : (frac < s2Frac ? 1 : 2);
  }

  // Smooth centerline curvature for kerb/turn detection
  const smoothK = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    let sum = 0;
    for (let d = -4; d <= 4; d++) sum += uniform[(i + d + M) % M].k;
    smoothK[i] = sum / 9;
  }
  for (let i = 0; i < M; i++) uniform[i].k = smoothK[i];

  // =========================================================================
  // 2. MULTI-GRID EXACT MINIMUM-CURVATURE OPTIMAL RACING LINE SOLVER
  // Minimizes ∫ κ² ds on a uniform grid:
  //   Stage A: Solve on coarse K=128 uniform grid (350 iterations -> global optimum:
  //            wide outside braking entry -> inside apex -> wide outside exit!)
  //   Stage B: Upsample α smoothly to full M uniform grid & polish (45 iterations)
  // =========================================================================
  const K = Math.min(140, Math.max(64, Math.round(M / 5)));
  const cX = new Float32Array(K);
  const cY = new Float32Array(K);
  const cNx = new Float32Array(K);
  const cNy = new Float32Array(K);
  const cBound = new Float32Array(K);
  const cAlpha = new Float32Array(K);
  const cPx = new Float32Array(K);
  const cPy = new Float32Array(K);

  for (let j = 0; j < K; j++) {
    const uIdx = Math.floor((j / K) * M) % M;
    const s = uniform[uIdx];
    cX[j] = s.x; cY[j] = s.y;
    cNx[j] = s.nx; cNy[j] = s.ny;
    cBound[j] = Math.max(1.2, s.w * 0.38);
    cPx[j] = s.x; cPy[j] = s.y;
  }

  // Stage A: Coarse-grid global minimum-curvature solve (pure 4th-order biharmonic stencil)
  for (let it = 0; it < 360; it++) {
    for (let j = 0; j < K; j++) {
      const jm2 = (j - 2 + K) % K;
      const jm1 = (j - 1 + K) % K;
      const jp1 = (j + 1) % K;
      const jp2 = (j + 2) % K;
      const tx = (4 * (cPx[jm1] + cPx[jp1]) - (cPx[jm2] + cPx[jp2])) / 6;
      const ty = (4 * (cPy[jm1] + cPy[jp1]) - (cPy[jm2] + cPy[jp2])) / 6;
      const proj = (tx - cX[j]) * cNx[j] + (ty - cY[j]) * cNy[j];
      const clamped = Math.max(-cBound[j], Math.min(cBound[j], proj));
      cAlpha[j] += (clamped - cAlpha[j]) * 0.45;
      cPx[j] = cX[j] + cNx[j] * cAlpha[j];
      cPy[j] = cY[j] + cNy[j] * cAlpha[j];
    }
  }

  // Stage B: Upsample coarse α smoothly onto the full uniform M-point grid
  const alpha = new Float32Array(M);
  const px = new Float32Array(M);
  const py = new Float32Array(M);
  const halfBound = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    const fPos = (i / M) * K;
    const j0 = Math.floor(fPos) % K;
    const j1 = (j0 + 1) % K;
    const frac = fPos - Math.floor(fPos);
    const s = uniform[i];
    halfBound[i] = Math.max(1.2, s.w * 0.38);
    const aInit = cAlpha[j0] * (1 - frac) + cAlpha[j1] * frac;
    alpha[i] = Math.max(-halfBound[i], Math.min(halfBound[i], aInit));
    px[i] = s.x + s.nx * alpha[i];
    py[i] = s.y + s.ny * alpha[i];
  }

  // Fine-grid polish (stride 2 then stride 1) to align tightly with sharp apexes
  for (const st of [2, 1]) {
    const iters = st === 1 ? 30 : 20;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < M; i++) {
        const im2 = (i - 2 * st + M) % M;
        const im1 = (i - st + M) % M;
        const ip1 = (i + st) % M;
        const ip2 = (i + 2 * st) % M;
        const tx = (4 * (px[im1] + px[ip1]) - (px[im2] + px[ip2])) / 6;
        const ty = (4 * (py[im1] + py[ip1]) - (py[im2] + py[ip2])) / 6;
        const s = uniform[i];
        const proj = (tx - s.x) * s.nx + (ty - s.y) * s.ny;
        const clamped = Math.max(-halfBound[i], Math.min(halfBound[i], proj));
        alpha[i] += (clamped - alpha[i]) * 0.35;
        px[i] = s.x + s.nx * alpha[i];
        py[i] = s.y + s.ny * alpha[i];
      }
    }
  }

  // Final light C2 smoothing pass on α
  for (let pass = 0; pass < 2; pass++) {
    const nextA = new Float32Array(M);
    for (let i = 0; i < M; i++) {
      const a = (alpha[(i - 2 + M) % M] + 2 * alpha[(i - 1 + M) % M] + 4 * alpha[i] + 2 * alpha[(i + 1) % M] + alpha[(i + 2) % M]) / 10;
      nextA[i] = Math.max(-halfBound[i], Math.min(halfBound[i], a));
    }
    for (let i = 0; i < M; i++) {
      alpha[i] = nextA[i];
      px[i] = uniform[i].x + uniform[i].nx * alpha[i];
      py[i] = uniform[i].y + uniform[i].ny * alpha[i];
    }
  }

  // Compute macro-scale curvature directly on the uniform optimal racing line (~25m chord)
  const kSpan = Math.max(2, Math.min(10, Math.round(10 / Math.max(0.5, stepS))));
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

  // 2-pass Gaussian blur on curvature -> smooth constant-radius hairpins with realistic lap times
  let kBuf = rawRlK;
  const blurR = Math.max(2, Math.min(4, Math.round(5 / Math.max(0.5, stepS))));
  for (let pass = 0; pass < 2; pass++) {
    const nextK = new Float32Array(M);
    const wSize = 2 * blurR + 1;
    for (let i = 0; i < M; i++) {
      let sum = 0;
      for (let d = -blurR; d <= blurR; d++) sum += kBuf[(i + d + M) % M];
      nextK[i] = sum / wSize;
    }
    kBuf = nextK;
  }
  for (let i = 0; i < M; i++) {
    uniform[i].rlOff = alpha[i];
    uniform[i].rlX = px[i];
    uniform[i].rlY = py[i];
    uniform[i].rlK = kBuf[i];
  }

  // Collect contiguous DRS zones + detection points
  const drsZones = [];
  let inDrs = false, startIdx = 0;
  for (let i = 0; i < M; i++) {
    if (uniform[i].isDrs && !inDrs) {
      inDrs = true;
      startIdx = i;
    } else if (!uniform[i].isDrs && inDrs) {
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

  // Physics speed profile for active Car Profile on the uniform optimal racing line
  const pxToMeters = state.osm.metersPerPx || 2.6;
  const activeProfile = getCarProfile(state.activeProfileId);
  const solved = solveProfileOnSpline(uniform, pxToMeters, activeProfile);
  for (let i = 0; i < M; i++) {
    uniform[i].v = solved.vArr[i];
    uniform[i].vMax = activeProfile.hasDrs && uniform[i].isDrs ? activeProfile.drsMaxV : activeProfile.baseMaxV;
    uniform[i].braking = solved.brakeArr[i];
    uniform[i].throttleState = solved.throttleArr[i];
  }
  const { estLapSec, vMaxSeen, flatOutDist } = solved;

  // Distinct turn detection
  const turns = [];
  let inTurn = false, peakIdx = -1, peakK = 0;
  for (let i = 0; i < M; i++) {
    const ak = Math.abs(uniform[i].k);
    if (ak > 0.0085) {
      if (!inTurn) { inTurn = true; peakIdx = i; peakK = ak; }
      else if (ak > peakK) { peakIdx = i; peakK = ak; }
    } else if (inTurn) {
      inTurn = false;
      if (peakK > 0.011) turns.push({ idx: peakIdx, k: uniform[peakIdx].k });
    }
  }
  if (inTurn && peakK > 0.011) turns.push({ idx: peakIdx, k: uniform[peakIdx].k });

  state.spline = uniform;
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
