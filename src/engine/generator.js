// Deterministic PRNG (Mulberry32) from string seed
function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const NAME_PREFIXES = [
  'Autodromo di', 'Circuit de', 'Grand Prix', 'Valkyrie', 'Kurogane',
  'Solis', 'Aurelia', 'Nordic', 'Mont Blanc', 'Pacific', 'Altiplano', 'Apex'
];
const NAME_SUFFIXES = [
  'Ring', 'Park', 'International', 'Speedway', 'Street Circuit', 'GP', 'Arena', 'Autodrome'
];

function segmentsIntersect(a, b, c, d) {
  const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function uncrossLoop(pts) {
  const n = pts.length;
  for (let iter = 0; iter < 20; iter++) {
    let fixed = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const a = pts[i], b = pts[(i + 1) % n];
        const c = pts[j], d = pts[(j + 1) % n];
        if (segmentsIntersect(a, b, c, d)) {
          // Reverse sub-segment (2-opt untangle)
          let l = i + 1, r = j;
          while (l < r) {
            const tmp = pts[l];
            pts[l] = pts[r];
            pts[r] = tmp;
            l++; r--;
          }
          fixed = true;
        }
      }
    }
    if (!fixed) break;
  }
}

function relaxMinDistance(pts, minDist = 78) {
  const n = pts.length;
  for (let iter = 0; iter < 14; iter++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pts[j].x - pts[i].x;
        const dy = pts[j].y - pts[i].y;
        const d = Math.hypot(dx, dy);
        if (d < minDist && d > 0.01) {
          const push = (minDist - d) * 0.45;
          const ux = dx / d, uy = dy / d;
          pts[i].x -= ux * push;
          pts[i].y -= uy * push;
          pts[j].x += ux * push;
          pts[j].y += uy * push;
        }
      }
    }
  }
}

export function generateFantasyTrack({
  style = 'gp',
  complexity = 14,
  straights = 2,
  width = 12,
  seed = ''
} = {}) {
  const seedStr = seed.trim() || Math.random().toString(36).slice(2, 8).toUpperCase();
  const rand = hashSeed(seedStr + ':' + style);

  const count = Math.max(8, Math.min(26, complexity));
  const rxBase = style === 'power' ? 370 : style === 'technical' ? 280 : 330;
  const ryBase = style === 'power' ? 220 : style === 'technical' ? 260 : 250;

  let pts = [];

  if (style === 'street') {
    // Manhattan / city-block inspired fantasy street circuit
    const cols = 6, rows = 4;
    const cellX = 120, cellY = 110;
    const raw = [];
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const r = 0.55 + rand() * 0.48;
      const gx = Math.round((Math.cos(ang) * (cols / 2) * r)) * cellX;
      const gy = Math.round((Math.sin(ang) * (rows / 2) * r)) * cellY;
      // Avoid exact duplicate grid cell
      if (!raw.length || Math.hypot(gx - raw[raw.length - 1].x, gy - raw[raw.length - 1].y) > 40) {
        raw.push({ x: gx, y: gy });
      }
    }
    // Insert orthogonal L-elbows so avenues are realistic 90-degree city streets
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i];
      const b = raw[(i + 1) % raw.length];
      pts.push({ x: a.x, y: a.y, mode: 'street' });
      if (Math.abs(b.x - a.x) > 30 && Math.abs(b.y - a.y) > 30 && rand() > 0.35) {
        pts.push({ x: b.x, y: a.y, mode: 'street' });
      }
    }
    uncrossLoop(pts);
    relaxMinDistance(pts, 70);
  } else {
    // Organic radial star + harmonic modulation + technical indentations
    const phase1 = rand() * Math.PI * 2;
    const phase2 = rand() * Math.PI * 2;
    const amp1 = style === 'power' ? 0.16 : style === 'technical' ? 0.32 : 0.24;
    const amp2 = style === 'alpine' ? 0.22 : 0.16;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rand() - 0.5) * (Math.PI / count) * 0.55;
      const wave = 1 + Math.sin(ang * 2 + phase1) * amp1 + Math.cos(ang * 3 + phase2) * amp2;
      const jitter = 0.84 + rand() * 0.34;
      const r = wave * jitter;
      pts.push({
        x: Math.cos(ang) * rxBase * r,
        y: Math.sin(ang) * ryBase * r,
        mode: 'spline'
      });
    }

    uncrossLoop(pts);
    relaxMinDistance(pts, style === 'technical' ? 72 : 90);
    uncrossLoop(pts);
  }

  // Center around origin
  let cx = 0, cy = 0;
  pts.forEach(p => { cx += p.x; cy += p.y; });
  cx /= pts.length;
  cy /= pts.length;

  const nodes = pts.map((p, i) => ({
    x: Math.round(p.x - cx),
    y: Math.round(p.y - cy),
    w: width,
    label: i === 0 ? 'Start/Finish' : '',
    mode: p.mode || 'spline',
    drs: false
  }));

  // Pick longest segments for locked straights & DRS zones
  const segLengths = nodes.map((n, i) => {
    const next = nodes[(i + 1) % nodes.length];
    return { i, len: Math.hypot(next.x - n.x, next.y - n.y) };
  }).sort((a, b) => b.len - a.len);

  let locked = 0;
  for (const s of segLengths) {
    if (locked >= straights) break;
    nodes[s.i].mode = 'straight';
    nodes[s.i].drs = true;
    locked++;
  }

  // Rotate array so longest straight is index 0 (Start/Finish straight!)
  if (segLengths.length > 0) {
    const sfIdx = segLengths[0].i;
    const rotated = nodes.slice(sfIdx).concat(nodes.slice(0, sfIdx));
    rotated.forEach((n, idx) => { n.label = idx === 0 ? 'Start/Finish' : ''; });
    // Label a few signature corners
    if (rotated.length > 5) rotated[2].label = 'Turn 1';
    if (rotated.length > 9) rotated[Math.floor(rotated.length * 0.45)].label = 'Apex Complex';
    if (rotated.length > 11) rotated[Math.floor(rotated.length * 0.78)].label = 'Final Sweep';

    const pref = NAME_PREFIXES[Math.floor(rand() * NAME_PREFIXES.length)];
    const suff = style === 'street' ? 'Street Circuit' : NAME_SUFFIXES[Math.floor(rand() * NAME_SUFFIXES.length)];
    return {
      name: `${pref} ${suff} #${seedStr}`,
      nodes: rotated,
      sectors: [0.33, 0.67],
      seed: seedStr
    };
  }

  return { name: `Fantasy GP #${seedStr}`, nodes, sectors: [0.33, 0.67], seed: seedStr };
}
