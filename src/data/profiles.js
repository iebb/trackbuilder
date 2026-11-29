export const CAR_PROFILES = [
  {
    id: 'f1-2020',
    code: 'F1-20',
    name: '2020 F1',
    category: 'Formula',
    color: '#00D2BE',
    baseMaxV: 92.2,   // ~332 km/h
    drsMaxV: 99.5,    // ~358 km/h
    hasDrs: true,
    latGrip: 45.0,    // ~4.6G peak downforce era
    accelMax: 15.6,
    brakeMax: 46.0,
    weightKg: 746,
    powerHp: 1020,
    peakG: '4.6G',
    summary: 'Peak downforce era — unmatched high-speed cornering grip'
  },
  {
    id: 'f1-2026',
    code: 'F1-26',
    name: '2026 F1',
    category: 'Formula',
    color: '#E10600',
    baseMaxV: 95.8,   // ~345 km/h
    drsMaxV: 103.5,   // ~373 km/h (Active Aero X-Mode)
    hasDrs: true,
    latGrip: 40.0,    // ~4.1G nimble active-aero chassis
    accelMax: 16.4,
    brakeMax: 42.5,
    weightKg: 768,
    powerHp: 1000,
    peakG: '4.1G',
    summary: 'Active-aero & 50/50 hybrid — fierce acceleration and top speed'
  },
  {
    id: 'f1-2004',
    code: 'F1-04',
    name: '2004 F1 V10',
    category: 'Formula',
    color: '#DC2626',
    baseMaxV: 99.4,   // ~358 km/h
    drsMaxV: 99.4,    // No DRS
    hasDrs: false,
    latGrip: 41.0,    // ~4.2G ultra-lightweight V10
    accelMax: 16.0,
    brakeMax: 43.0,
    weightKg: 605,
    powerHp: 930,
    peakG: '4.2G',
    summary: 'Featherweight 605 kg V10 — blistering raw pace, no DRS'
  },
  {
    id: 'sf23',
    code: 'SF23',
    name: 'Super Formula',
    category: 'Formula',
    color: '#F43F5E',
    baseMaxV: 85.5,   // ~308 km/h
    drsMaxV: 89.5,    // OTS boost
    hasDrs: true,
    latGrip: 38.0,    // ~3.9G
    accelMax: 13.8,
    brakeMax: 39.0,
    weightKg: 677,
    powerHp: 550,
    peakG: '3.9G',
    summary: 'Lightweight high-downforce open-wheeler built for fast corners'
  },
  {
    id: 'lmp1',
    code: 'LMP1',
    name: 'LMP1 Hybrid',
    category: 'Prototype',
    color: '#3B82F6',
    baseMaxV: 95.0,   // ~342 km/h
    drsMaxV: 95.0,
    hasDrs: false,
    latGrip: 35.0,    // ~3.6G
    accelMax: 17.2,   // AWD 8MJ hybrid launch out of corners
    brakeMax: 37.5,
    weightKg: 878,
    powerHp: 1000,
    peakG: '3.6G',
    summary: 'AWD 1000 hp hybrid prototype — explosive corner exit thrust'
  },
  {
    id: 'hypercar',
    code: 'LMH',
    name: 'Hypercar',
    category: 'Prototype',
    color: '#F59E0B',
    baseMaxV: 93.0,   // ~335 km/h
    drsMaxV: 93.0,
    hasDrs: false,
    latGrip: 29.5,    // ~3.0G
    accelMax: 13.4,
    brakeMax: 32.0,
    weightKg: 1030,
    powerHp: 680,
    peakG: '3.0G',
    summary: 'Modern WEC/IMSA endurance prototype — balanced aero & endurance pace'
  },
  {
    id: 'lmp2',
    code: 'LMP2',
    name: 'LMP2',
    category: 'Prototype',
    color: '#8B5CF6',
    baseMaxV: 88.3,   // ~318 km/h
    drsMaxV: 88.3,
    hasDrs: false,
    latGrip: 28.0,    // ~2.9G
    accelMax: 12.6,
    brakeMax: 30.5,
    weightKg: 930,
    powerHp: 600,
    peakG: '2.9G',
    summary: 'Spec V8 chassis — agile, nimble prototype benchmark'
  },
  {
    id: 'motogp',
    code: 'MGP',
    name: 'MotoGP',
    category: 'Bike',
    color: '#F97316',
    baseMaxV: 99.0,   // ~356 km/h
    drsMaxV: 99.0,
    hasDrs: false,
    latGrip: 18.2,    // ~1.9G lean-angle limit
    accelMax: 16.8,
    brakeMax: 21.5,
    weightKg: 157,
    powerHp: 300,
    peakG: '1.9G',
    summary: 'Extreme power-to-weight straights with early braking & low lean grip'
  },
  {
    id: 'fe',
    code: 'FE',
    name: 'Formula E Gen3',
    category: 'Formula',
    color: '#06B6D4',
    baseMaxV: 78.5,   // ~283 km/h
    drsMaxV: 82.0,    // Attack mode
    hasDrs: true,
    latGrip: 22.0,    // ~2.2G street tires
    accelMax: 15.2,
    brakeMax: 26.0,
    weightKg: 840,
    powerHp: 470,
    peakG: '2.2G',
    summary: 'Instant electric torque built for tight city street circuits'
  },
  {
    id: 'gt3',
    code: 'GT3',
    name: 'GT3',
    category: 'GT',
    color: '#22C55E',
    baseMaxV: 79.2,   // ~285 km/h
    drsMaxV: 79.2,
    hasDrs: false,
    latGrip: 20.5,    // ~2.1G
    accelMax: 10.6,
    brakeMax: 24.0,
    weightKg: 1280,
    powerHp: 560,
    peakG: '2.1G',
    summary: 'Production-based endurance GT with ABS & mechanical grip'
  }
];

export function getCarProfile(id) {
  return CAR_PROFILES.find(p => p.id === id) || CAR_PROFILES[1]; // Default: 2026 F1
}

/**
 * Computes the physics speed profile (m/s), braking intensity, estimated lap time,
 * and top speed for a given car profile on the supplied track spline
 * (using the optimal racing line curvature & arc lengths when available).
 */
export function solveProfileOnSpline(spline, pxToMeters, profile) {
  const M = spline.length;
  const vArr = new Float32Array(M);
  const brakeArr = new Float32Array(M);
  const throttleArr = new Float32Array(M); // 1 = full throttle, 0 = coast/cornering, -1 = braking
  if (!M) return { vArr, brakeArr, throttleArr, estLapSec: 0, vMaxSeen: 0, flatOutDist: 0 };

  const dsArr = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    const a = spline[i];
    const b = spline[(i + 1) % M];
    const ax = a.rlX !== undefined ? a.rlX : a.x;
    const ay = a.rlY !== undefined ? a.rlY : a.y;
    const bx = b.rlX !== undefined ? b.rlX : b.x;
    const by = b.rlY !== undefined ? b.rlY : b.y;
    dsArr[i] = Math.max(0.25, Math.hypot(bx - ax, by - ay) * pxToMeters);
  }

  for (let i = 0; i < M; i++) {
    const kUse = spline[i].rlK !== undefined ? spline[i].rlK : spline[i].k;
    const absK_m = Math.abs(kUse) / pxToMeters;
    const useBoost = profile.hasDrs && spline[i].isDrs;
    const localMax = useBoost ? profile.drsMaxV : profile.baseMaxV;
    const vCorner = absK_m > 1e-4 ? Math.sqrt(profile.latGrip / absK_m) : localMax;
    vArr[i] = Math.min(localMax, Math.max(11, vCorner));
  }

  // Forward (acceleration) & backward (braking) passes
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < M; i++) {
      const nextIdx = (i + 1) % M;
      const localAccel = (profile.hasDrs && spline[i].isDrs) ? profile.accelMax * 1.12 : profile.accelMax;
      const vNext = Math.sqrt(vArr[i] * vArr[i] + 2 * localAccel * dsArr[i]);
      if (vNext < vArr[nextIdx]) vArr[nextIdx] = vNext;
    }
    for (let i = M - 1; i >= 0; i--) {
      const prevIdx = (i - 1 + M) % M;
      const vPrev = Math.sqrt(vArr[i] * vArr[i] + 2 * profile.brakeMax * dsArr[prevIdx]);
      if (vPrev < vArr[prevIdx]) vArr[prevIdx] = vPrev;
    }
  }

  // Compute physical longitudinal acceleration a_long = (v_next^2 - v_curr^2) / (2 * ds)
  let estLapSec = 0, vMaxSeen = 0, flatOutDist = 0;
  for (let i = 0; i < M; i++) {
    const nextIdx = (i + 1) % M;
    const ds = dsArr[i];
    const v0 = vArr[i];
    const v1 = vArr[nextIdx];
    const aLong = (v1 * v1 - v0 * v0) / (2 * ds); // m/s^2

    if (aLong < -7.5) {
      // Real braking zone (> 0.75G deceleration)
      brakeArr[i] = Math.min(1, (-aLong) / profile.brakeMax);
      throttleArr[i] = -1;
    } else if (aLong > 1.0 || v0 >= profile.baseMaxV * 0.88) {
      // Accelerating or flat-out
      brakeArr[i] = 0;
      throttleArr[i] = 1;
    } else {
      // Mid-corner grip-limited / partial throttle
      brakeArr[i] = 0;
      throttleArr[i] = 0;
    }

    estLapSec += ds / Math.max(9, v0);
    if (v0 > vMaxSeen) vMaxSeen = v0;
    if (v0 > profile.baseMaxV * 0.80) flatOutDist += ds;
  }

  // Suppress micro-flicker runs shorter than ~24 meters so braking/cornering/throttle zones are clean
  const totalM = dsArr.reduce((a, b) => a + b, 0);
  const avgDs = totalM / Math.max(1, M);
  const minRun = Math.max(3, Math.min(8, Math.round(24 / Math.max(0.5, avgDs))));
  for (let pass = 0; pass < 2; pass++) {
    let i = 0;
    while (i < M) {
      const val = throttleArr[i];
      let j = i;
      while (j < M && throttleArr[j] === val) j++;
      if (j - i < minRun) {
        const fillVal = throttleArr[(i - 1 + M) % M];
        for (let k = i; k < j; k++) throttleArr[k] = fillVal;
      }
      i = j;
    }
  }
  for (let i = 0; i < M; i++) {
    if (throttleArr[i] !== -1) brakeArr[i] = 0;
  }

  return { vArr, brakeArr, throttleArr, estLapSec, vMaxSeen, flatOutDist };
}
