import { state } from './state.js';
import { drawOsmBackdrop } from './osm.js';
import { playerCar, aiCars, skidMarks, dustParticles, getSortedLiveStandings } from './physics.js';

let theme = {};

export function readThemeColors() {
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  theme = {
    isLight,
    bg: isLight ? '#eef2ec' : '#11161c',
    f1Bg: '#15151e',
    asphalt: isLight ? '#383e46' : '#232933',
    asphaltMap: 'rgba(24, 29, 38, 0.80)',
    asphaltEdge: isLight ? '#e8edf2' : '#d6dee8',
    gravel: isLight ? '#d8ccb8' : '#3a362f',
    kerbRed: '#dc2626',
    kerbWhite: '#f8fafc',
    primary: isLight ? '#dc2626' : '#e11d48',
    foreground: isLight ? '#0f172a' : '#eef2f7',
    muted: isLight ? '#5b6878' : '#8b98a9',
    card: isLight ? '#ffffff' : '#161b22',
    border: isLight ? '#cbd5e1' : '#2a3340',
    success: '#22c55e',
    warning: '#f59e0b',
    error: '#ef4444',
    s1: '#e10600',
    s2: '#00d2be',
    s3: '#ffd800',
    drs: '#00e676',
    osmRoad: isLight ? 'rgba(14, 116, 144, 0.55)' : 'rgba(56, 189, 248, 0.45)',
    osmPrimary: isLight ? 'rgba(217, 119, 6, 0.72)' : 'rgba(250, 204, 21, 0.60)'
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawScene(ctx, canvasW, canvasH, dpr) {
  const isF1Live = state.renderStyle === 'f1live' || state.mode === 'live';

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Clean background
  ctx.fillStyle = isF1Live ? theme.f1Bg : theme.bg;
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.save();
  ctx.translate(canvasW / 2, canvasH / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  // 1. Real-world Map Tiles Backdrop (Satellite / Hybrid / OSM / Dark / Topo)
  if (state.osm.enabled && state.osm.layer !== 'none') {
    drawOsmBackdrop(ctx, canvasW, canvasH, theme.isLight);
    if (!isF1Live) drawOsmRoadsOverlay(ctx);
  }

  // 2. Main Track
  if (state.spline.length >= 3) {
    if (isF1Live) {
      drawF1LiveTrack(ctx);
    } else {
      drawTrack(ctx);
    }
  }

  // 3. Active OSM Trace Preview
  if (state.tool === 'osm-trace' && state.osm.tracePath.length > 0) {
    drawOsmTracePreview(ctx);
  }

  // 4. Freehand Draw Stroke Preview
  if (state.isDrawing && state.freehandPts.length > 1) {
    ctx.beginPath();
    ctx.moveTo(state.freehandPts[0].x, state.freehandPts[0].y);
    for (let i = 1; i < state.freehandPts.length; i++) {
      ctx.lineTo(state.freehandPts[i].x, state.freehandPts[i].y);
    }
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 3 / state.camera.zoom;
    ctx.setLineDash([8 / state.camera.zoom, 6 / state.camera.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 5. Race Cars / F1 Live Timing Driver Dots
  if (state.mode !== 'build') {
    if (isF1Live) {
      const standings = getSortedLiveStandings();
      // Draw in reverse rank order so leader (P1) and selected driver render on top
      for (let i = standings.length - 1; i >= 0; i--) {
        const c = standings[i];
        if (state.selectedDriver && c.code === state.selectedDriver) continue;
        drawF1DriverMarker(ctx, c, i + 1, false);
      }
      if (state.selectedDriver) {
        const selIdx = standings.findIndex(c => c.code === state.selectedDriver);
        if (selIdx >= 0) drawF1DriverMarker(ctx, standings[selIdx], selIdx + 1, true);
      }
    } else {
      for (const p of dustParticles) {
        ctx.fillStyle = `rgba(180, 165, 130, ${p.life * 1.1})`;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      for (const c of aiCars) drawCar(ctx, c);
      if (playerCar) drawCar(ctx, playerCar);
    }
  }

  // 6. Clean CAD Edit Handles (Build Mode only)
  if (state.mode === 'build' && state.options.handles) {
    drawEditHandles(ctx);
  }

  ctx.restore();

  // Mini-map during Follow Cam racing (Studio Drive/AI modes)
  if (state.mode !== 'build' && state.mode !== 'live' && state.camera.followCar && state.spline.length > 3 && canvasW > 480) {
    drawMiniMap(ctx, canvasW);
  }

  ctx.restore();
}

function drawOsmRoadsOverlay(ctx) {
  const roads = state.osm.roads;
  if (!roads.length) return;
  const invZ = 1 / state.camera.zoom;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const r of roads) {
    const pts = r.points;
    if (pts.length < 2) continue;
    const isMajor = r.highway === 'motorway' || r.highway === 'trunk' || r.highway === 'primary';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = isMajor ? theme.osmPrimary : theme.osmRoad;
    ctx.lineWidth = (isMajor ? 2.6 : 1.4) * invZ;
    ctx.stroke();
  }
  ctx.restore();
}

function drawOsmTracePreview(ctx) {
  const pts = state.osm.tracePath;
  const invZ = 1 / state.camera.zoom;

  ctx.save();
  if (pts.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = theme.drs;
    ctx.lineWidth = 4 * invZ;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  for (let i = 0; i < state.osm.traceWaypoints.length; i++) {
    const wp = state.osm.traceWaypoints[i];
    const sz = 4.5 * invZ;
    ctx.fillStyle = i === 0 ? theme.success : theme.drs;
    ctx.fillRect(wp.x - sz, wp.y - sz, sz * 2, sz * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4 * invZ;
    ctx.strokeRect(wp.x - sz, wp.y - sz, sz * 2, sz * 2);
  }
  ctx.restore();
}

/**
 * F1 Live Timing Broadcast Vector Track Style
 * Sleek dark-casing + crisp bright vector line, color-coded S1/S2/S3, DRS zones & Turn badges
 */
function drawF1LiveTrack(ctx) {
  const S = state.spline;
  const M = S.length;
  const invZ = 1 / state.camera.zoom;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Screen-consistent crisp stroke width so path never feels bloated
  const coreW = Math.max(3.4, 4.6 * invZ);
  const casingW = coreW + 4.5 * invZ;

  // 1. Subtle dark outer broadcast halo/casing
  ctx.beginPath();
  ctx.moveTo(S[0].x, S[0].y);
  for (let i = 1; i < M; i++) ctx.lineTo(S[i].x, S[i].y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.lineWidth = casingW;
  ctx.stroke();

  // 2. Core track path (sector-colored if sectors enabled, else crisp F1 silver/white)
  if (state.options.sectors) {
    const secColors = [theme.s1, theme.s2, theme.s3];
    ctx.lineWidth = coreW;
    for (let sec = 0; sec < 3; sec++) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < M; i++) {
        const p = S[i];
        const next = S[(i + 1) % M];
        if (p.sector === sec) {
          if (!started) {
            ctx.moveTo(p.x, p.y);
            started = true;
          }
          ctx.lineTo(next.x, next.y);
        } else {
          started = false;
        }
      }
      ctx.strokeStyle = secColors[sec];
      ctx.stroke();
    }

    // Thin crisp white inner centerline
    ctx.beginPath();
    ctx.moveTo(S[0].x, S[0].y);
    for (let i = 1; i < M; i++) ctx.lineTo(S[i].x, S[i].y);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = Math.max(1, 1.1 * invZ);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(S[0].x, S[0].y);
    for (let i = 1; i < M; i++) ctx.lineTo(S[i].x, S[i].y);
    ctx.closePath();
    ctx.strokeStyle = '#e6eaf0';
    ctx.lineWidth = coreW;
    ctx.stroke();
  }

  // 3. DRS Zones (glowing emerald parallel accent)
  if (state.options.drs && state.drsZones.length) {
    for (const z of state.drsZones) {
      ctx.beginPath();
      for (let i = z.startIdx; i <= z.endIdx; i++) {
        const p = S[i];
        const ox = p.x - p.nx * (coreW * 0.95);
        const oy = p.y - p.ny * (coreW * 0.95);
        if (i === z.startIdx) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
      }
      ctx.strokeStyle = theme.drs;
      ctx.lineWidth = Math.max(2.0, 2.6 * invZ);
      ctx.stroke();

      // Sleek DRS pill
      const mid = S[Math.floor((z.startIdx + z.endIdx) / 2)];
      const bx = mid.x - mid.nx * (16 * invZ);
      const by = mid.y - mid.ny * (16 * invZ);
      const fs = 9.5 * invZ;
      ctx.font = `800 ${fs}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const bw = 28 * invZ, bh = 13 * invZ;
      ctx.fillStyle = 'rgba(0, 230, 118, 0.18)';
      ctx.strokeStyle = theme.drs;
      ctx.lineWidth = 1.2 * invZ;
      roundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 3 * invZ);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = theme.drs;
      ctx.fillText('DRS', bx, by + 0.5 * invZ);
    }
  }

  // 4. Sector Split Ticks (S2 / S3)
  if (state.options.sectors) {
    const [s1Frac, s2Frac] = state.sectors;
    const drawGate = (frac, label, color) => {
      const targetS = frac * state.totalLengthPx;
      const pt = S.find(p => p.s >= targetS) || S[0];
      const tickLen = 7 * invZ;
      ctx.beginPath();
      ctx.moveTo(pt.x - pt.nx * tickLen, pt.y - pt.ny * tickLen);
      ctx.lineTo(pt.x + pt.nx * tickLen, pt.y + pt.ny * tickLen);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * invZ;
      ctx.stroke();

      const lx = pt.x + pt.nx * (17 * invZ);
      const ly = pt.y + pt.ny * (17 * invZ);
      ctx.font = `800 ${10 * invZ}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, lx, ly);
    };
    drawGate(s1Frac, 'S2', theme.s2);
    drawGate(s2Frac, 'S3', theme.s3);
  }

  // 5. Start/Finish Broadcast Bar
  const sf = S[0];
  const sfAng = Math.atan2(sf.ty, sf.tx);
  ctx.save();
  ctx.translate(sf.x, sf.y);
  ctx.rotate(sfAng);
  const barH = 11 * invZ;
  const barW = 4.5 * invZ;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-barW / 2, -barH / 2, barW, barH);
  ctx.fillStyle = '#e10600';
  ctx.fillRect(-barW / 2, -barH / 2, barW, barH * 0.35);
  // Direction chevron
  ctx.strokeStyle = '#e10600';
  ctx.lineWidth = 1.8 * invZ;
  ctx.beginPath();
  ctx.moveTo(7 * invZ, -4 * invZ);
  ctx.lineTo(12 * invZ, 0);
  ctx.lineTo(7 * invZ, 4 * invZ);
  ctx.stroke();
  ctx.restore();

  // 6. Corner Labels (clean broadcast style)
  if (state.options.labels) {
    const fontSize = 10 * invZ;
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < state.nodes.length; i++) {
      const n = state.nodes[i];
      if (!n.label) continue;
      const ly = n.y - 14 * invZ;
      const w = ctx.measureText(n.label).width + 9 * invZ;
      const h = fontSize + 5 * invZ;
      ctx.fillStyle = 'rgba(21, 21, 30, 0.85)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1 * invZ;
      roundRect(ctx, n.x - w / 2, ly - h / 2, w, h, 3 * invZ);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(n.label, n.x, ly);
    }
  }

  ctx.restore();
}

function drawF1DriverMarker(ctx, car, rank, isSelected) {
  const invZ = 1 / state.camera.zoom;
  const r = (isSelected ? 6.8 : rank <= 3 ? 5.8 : 5.0) * invZ;

  ctx.save();
  // Glow ring for selected or DRS open
  if (isSelected || car.drsOpen) {
    ctx.beginPath();
    ctx.arc(car.x, car.y, r + 3.5 * invZ, 0, Math.PI * 2);
    ctx.fillStyle = isSelected ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 230, 118, 0.25)';
    ctx.fill();
  }

  // Team-colored dot
  ctx.beginPath();
  ctx.arc(car.x, car.y, r, 0, Math.PI * 2);
  ctx.fillStyle = car.color;
  ctx.fill();
  ctx.strokeStyle = isSelected ? '#ffffff' : '#15151e';
  ctx.lineWidth = (isSelected ? 2.2 : 1.5) * invZ;
  ctx.stroke();

  // 3-letter broadcast driver pill
  const label = car.code || `P${rank}`;
  const fs = (isSelected ? 10.5 : 9.2) * invZ;
  ctx.font = `800 ${fs}px ui-monospace, SFMono-Regular, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width;
  const pw = tw + 8 * invZ;
  const ph = fs + 4.5 * invZ;
  const px = car.x + r + 3 * invZ;
  const py = car.y - ph / 2;

  ctx.fillStyle = isSelected ? car.color : 'rgba(15, 17, 24, 0.90)';
  ctx.strokeStyle = isSelected ? '#ffffff' : car.color;
  ctx.lineWidth = 1.2 * invZ;
  roundRect(ctx, px, py, pw, ph, 3 * invZ);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, px + 4 * invZ, car.y + 0.5 * invZ);
  ctx.restore();
}

/**
 * Draws smooth continuous runoff/gravel ribbon polygons on the outside of sharp corners.
 */
function drawGravelRibbons(ctx, S) {
  const M = S.length;
  ctx.fillStyle = theme.gravel;

  let i = 0;
  while (i < M) {
    if (Math.abs(S[i].k) > 0.015) {
      const side = S[i].k > 0 ? -1 : 1;
      const start = i;
      while (i < M && Math.abs(S[i].k) > 0.012 && (S[i].k > 0 ? -1 : 1) === side) {
        i++;
      }
      const end = i - 1;
      if (end - start >= 2) {
        const innerPts = [];
        const outerPts = [];
        const span = end - start;
        for (let j = start; j <= end; j++) {
          const p = S[j];
          const frac = (j - start) / Math.max(1, span);
          const taper = Math.sin(frac * Math.PI);
          const innerOff = p.w * 0.52;
          const outerOff = p.w * (0.55 + 0.55 * taper);
          innerPts.push({ x: p.x + p.nx * side * innerOff, y: p.y + p.ny * side * innerOff });
          outerPts.push({ x: p.x + p.nx * side * outerOff, y: p.y + p.ny * side * outerOff });
        }
        ctx.beginPath();
        ctx.moveTo(innerPts[0].x, innerPts[0].y);
        for (let k = 1; k < innerPts.length; k++) ctx.lineTo(innerPts[k].x, innerPts[k].y);
        for (let k = outerPts.length - 1; k >= 0; k--) ctx.lineTo(outerPts[k].x, outerPts[k].y);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      i++;
    }
  }
}

/**
 * Draws the asphalt + white track edges as seamless trapezoidal quad strips.
 */
function drawTrackRibbon(ctx, S, extraWidth, fillStyle) {
  const M = S.length;
  ctx.fillStyle = fillStyle;
  for (let i = 0; i < M; i++) {
    const a = S[i];
    const b = S[(i + 1) % M];
    const wa = a.w * 0.5 + extraWidth;
    const wb = b.w * 0.5 + extraWidth;

    ctx.beginPath();
    ctx.moveTo(a.x + a.nx * wa, a.y + a.ny * wa);
    ctx.lineTo(b.x + b.nx * wb, b.y + b.ny * wb);
    ctx.lineTo(b.x - b.nx * wb, b.y - b.ny * wb);
    ctx.lineTo(a.x - a.nx * wa, a.y - a.ny * wa);
    ctx.closePath();
    ctx.fill();
  }
}

function drawTrack(ctx) {
  const S = state.spline;
  const M = S.length;
  const invZ = 1 / state.camera.zoom;
  const hasMap = state.osm.enabled && state.osm.layer !== 'none';

  // 1. Smooth continuous gravel runoff ribbons (skip over satellite so real gravel traps show!)
  if (state.options.kerbs && !hasMap) {
    drawGravelRibbons(ctx, S);
  }

  // 2. Crisp thin white track limits + smooth asphalt ribbon
  drawTrackRibbon(ctx, S, 1.1, theme.asphaltEdge);
  drawTrackRibbon(ctx, S, 0, hasMap ? theme.asphaltMap : theme.asphalt);

  // 3. Sector color-coded outer edge strip + split markers
  if (state.options.sectors) {
    const secColors = [theme.s1, theme.s2, theme.s3];
    ctx.lineWidth = Math.max(1.6, 2.0 * invZ);
    ctx.lineCap = 'butt';
    for (let i = 0; i < M; i++) {
      const a = S[i];
      const b = S[(i + 1) % M];
      const offA = a.w * 0.5 + 2.2;
      const offB = b.w * 0.5 + 2.2;
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * offA, a.y + a.ny * offA);
      ctx.lineTo(b.x + b.nx * offB, b.y + b.ny * offB);
      ctx.strokeStyle = secColors[a.sector];
      ctx.stroke();
    }

    const [s1Frac, s2Frac] = state.sectors;
    const drawSectorGate = (frac, label, color) => {
      const targetS = frac * state.totalLengthPx;
      const pt = S.find(p => p.s >= targetS) || S[0];
      const halfW = pt.w * 0.5 + 3.5;
      ctx.beginPath();
      ctx.moveTo(pt.x - pt.nx * halfW, pt.y - pt.ny * halfW);
      ctx.lineTo(pt.x + pt.nx * halfW, pt.y + pt.ny * halfW);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.8, 2.0 * invZ);
      ctx.stroke();

      const lx = pt.x + pt.nx * (halfW + 11 * invZ);
      const ly = pt.y + pt.ny * (halfW + 11 * invZ);
      const fs = Math.max(9.5, Math.min(12, 10.5 * invZ));
      ctx.font = `700 ${fs}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, lx, ly);
    };
    drawSectorGate(s1Frac, 'S2', theme.s2);
    drawSectorGate(s2Frac, 'S3', theme.s3);
  }

  // 4. FIA Red/White Kerbs on corner apexes
  if (state.options.kerbs) {
    ctx.lineCap = 'butt';
    for (let i = 0; i < M; i++) {
      const p = S[i];
      const next = S[(i + 1) % M];
      if (Math.abs(p.k) > 0.011) {
        const insideSide = p.k > 0 ? 1 : -1;
        const offset = p.w * 0.5 + 0.8;
        ctx.beginPath();
        ctx.moveTo(p.x + p.nx * insideSide * offset, p.y + p.ny * insideSide * offset);
        ctx.lineTo(next.x + next.nx * insideSide * offset, next.y + next.ny * insideSide * offset);
        ctx.strokeStyle = (Math.floor(i / 2) % 2 === 0) ? theme.kerbRed : theme.kerbWhite;
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }
    }
  }

  // 5. DRS Zones & Detection Points
  if (state.options.drs && state.drsZones.length) {
    ctx.lineCap = 'butt';
    for (const z of state.drsZones) {
      for (let i = z.startIdx; i < z.endIdx; i++) {
        const a = S[i];
        const b = S[(i + 1) % M];
        const offA = -(a.w * 0.5 + 2.4);
        const offB = -(b.w * 0.5 + 2.4);
        ctx.beginPath();
        ctx.moveTo(a.x + a.nx * offA, a.y + a.ny * offA);
        ctx.lineTo(b.x + b.nx * offB, b.y + b.ny * offB);
        ctx.strokeStyle = theme.drs;
        ctx.lineWidth = Math.max(2.0, 2.4 * invZ);
        ctx.stroke();
      }

      const act = S[z.startIdx];
      ctx.beginPath();
      ctx.moveTo(act.x - act.nx * act.w * 0.5, act.y - act.ny * act.w * 0.5);
      ctx.lineTo(act.x + act.nx * act.w * 0.5, act.y + act.ny * act.w * 0.5);
      ctx.strokeStyle = theme.drs;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const det = S[z.detectIdx];
      ctx.beginPath();
      ctx.moveTo(det.x - det.nx * det.w * 0.5, det.y - det.ny * det.w * 0.5);
      ctx.lineTo(det.x + det.nx * det.w * 0.5, det.y + det.ny * det.w * 0.5);
      ctx.strokeStyle = theme.warning;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      const mid = S[Math.floor((z.startIdx + z.endIdx) / 2)];
      const bx = mid.x - mid.nx * (mid.w * 0.5 + 14 * invZ);
      const by = mid.y - mid.ny * (mid.w * 0.5 + 14 * invZ);
      const fs = Math.max(9, Math.min(11.5, 10 * invZ));
      ctx.font = `800 ${fs}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const bw = 28 * invZ, bh = 13.5 * invZ;
      ctx.fillStyle = theme.drs;
      roundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 3 * invZ);
      ctx.fill();
      ctx.fillStyle = '#091510';
      ctx.fillText('DRS', bx, by + 0.5 * invZ);
    }
  }

  // 6. Highlight hovered segment in Straight or DRS tool mode
  if (state.mode === 'build' && state.hoveredSegment >= 0 && (state.tool === 'straight' || state.tool === 'drs')) {
    ctx.strokeStyle = state.tool === 'drs' ? theme.drs : theme.warning;
    ctx.lineWidth = 4.5 * invZ;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < M; i++) {
      if (S[i].segIdx === state.hoveredSegment) {
        if (!started) { ctx.moveTo(S[i].x, S[i].y); started = true; }
        else ctx.lineTo(S[i].x, S[i].y);
      }
    }
    ctx.stroke();
  }

  // 7. Skidmarks
  if (skidMarks.length) {
    ctx.strokeStyle = 'rgba(12, 12, 16, 0.45)';
    ctx.lineWidth = 1.1;
    for (const m of skidMarks) {
      ctx.beginPath();
      ctx.moveTo(m.x + m.nx, m.y + m.ny);
      ctx.lineTo(m.x + m.nx + 1, m.y + m.ny + 1);
      ctx.moveTo(m.x - m.nx, m.y - m.ny);
      ctx.lineTo(m.x - m.nx + 1, m.y - m.ny + 1);
      ctx.stroke();
    }
  }

  // 8. Racing Line & Braking Zones
  if (state.options.racingLine) {
    ctx.lineWidth = Math.max(1.2, 1.4 * invZ);
    ctx.lineCap = 'round';
    for (let i = 0; i < M; i++) {
      const a = S[i];
      const b = S[(i + 1) % M];
      const offA = Math.max(-1, Math.min(1, a.k * 28)) * (a.w * 0.24);
      const offB = Math.max(-1, Math.min(1, b.k * 28)) * (b.w * 0.24);
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * offA, a.y + a.ny * offA);
      ctx.lineTo(b.x + b.nx * offB, b.y + b.ny * offB);

      if (a.braking > 0.35) ctx.strokeStyle = theme.error;
      else if (a.v < 52) ctx.strokeStyle = theme.warning;
      else ctx.strokeStyle = theme.success;
      ctx.stroke();
    }
  }

  // 9. Start / Finish Checkered Line
  const sf = S[0];
  const sfAng = Math.atan2(sf.ty, sf.tx);
  ctx.save();
  ctx.translate(sf.x, sf.y);
  ctx.rotate(sfAng);
  const halfW = sf.w * 0.5;
  const sq = Math.max(1.8, Math.min(3.2, halfW / 3));
  const rows = Math.ceil((halfW * 2) / sq);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111827';
      ctx.fillRect(-sq + c * sq, -halfW + r * sq, sq, Math.min(sq, halfW - (-halfW + r * sq)));
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(6, -3);
  ctx.lineTo(10, 0);
  ctx.lineTo(6, 3);
  ctx.stroke();
  ctx.restore();

  // 10. Corner Labels
  if (state.options.labels) {
    const fontSize = Math.max(9.5, Math.min(12.5, 10.5 * invZ));
    ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < state.nodes.length; i++) {
      const n = state.nodes[i];
      if (!n.label) continue;
      const ly = n.y - (n.w * 0.5 + 12 * invZ);
      const metrics = ctx.measureText(n.label);
      const padX = 5 * invZ;
      const boxW = metrics.width + padX * 2;
      const boxH = fontSize + 4.5 * invZ;

      ctx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.92)' : 'rgba(18,22,30,0.88)';
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1 * invZ;
      roundRect(ctx, n.x - boxW / 2, ly - boxH / 2, boxW, boxH, 4 * invZ);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.foreground;
      ctx.fillText(n.label, n.x, ly);
    }
  }
}

/**
 * Clean minimal CAD diamond/square handles.
 */
function drawEditHandles(ctx) {
  const invZ = 1 / state.camera.zoom;

  if (state.hoveredInsert && (state.tool === 'edit' || state.tool === 'add')) {
    const hi = state.hoveredInsert;
    const sz = 4.5 * invZ;
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 1.8 * invZ;
    ctx.beginPath();
    ctx.moveTo(hi.x - sz, hi.y);
    ctx.lineTo(hi.x + sz, hi.y);
    ctx.moveTo(hi.x, hi.y - sz);
    ctx.lineTo(hi.x, hi.y + sz);
    ctx.stroke();
  }

  for (let i = 0; i < state.nodes.length; i++) {
    const n = state.nodes[i];
    const isSel = i === state.selectedNode;
    const isHov = i === state.hoveredNode;
    const sz = (isSel ? 4.8 : isHov ? 4.2 : 2.4) * invZ;

    ctx.save();
    ctx.translate(n.x, n.y);
    if (n.mode !== 'straight') ctx.rotate(Math.PI / 4);

    ctx.fillStyle = i === 0 ? theme.success : (isSel ? theme.primary : theme.card);
    ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
    ctx.strokeStyle = isSel ? '#ffffff' : (isHov ? theme.primary : theme.foreground);
    ctx.lineWidth = (isSel ? 1.8 : 1.1) * invZ;
    ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
    ctx.restore();
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.scale(0.64, 0.64);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -9, -4.5, 19, 10, 3);
  ctx.fill();

  ctx.fillStyle = car.drsOpen ? theme.drs : '#111827';
  ctx.fillRect(-10, -5.5, 3, 11);

  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(5, -3.5);
  ctx.lineTo(-8, -4.5);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(5, 3.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = car.accent;
  ctx.fillRect(8.5, -5, 2.5, 10);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(3, -5.6, 4, 2);
  ctx.fillRect(3, 3.6, 4, 2);
  ctx.fillRect(-7, -5.8, 4.5, 2.2);
  ctx.fillRect(-7, 3.6, 4.5, 2.2);

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(-1, 0, 3.2, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.beginPath();
  ctx.arc(-0.5, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMiniMap(ctx, canvasW) {
  const S = state.spline;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of S) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const mapW = 132, mapH = 98;
  const mx = canvasW - mapW - 14;
  const my = 14;

  ctx.save();
  ctx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.88)' : 'rgba(22,27,34,0.85)';
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  roundRect(ctx, mx, my, mapW, mapH, 10);
  ctx.fill();
  ctx.stroke();

  const scale = Math.min((mapW - 20) / Math.max(1, maxX - minX), (mapH - 20) / Math.max(1, maxY - minY));
  const ox = mx + mapW / 2 - ((minX + maxX) / 2) * scale;
  const oy = my + mapH / 2 - ((minY + maxY) / 2) * scale;

  ctx.beginPath();
  for (let i = 0; i < S.length; i += 2) {
    const px = ox + S[i].x * scale;
    const py = oy + S[i].y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  for (const c of aiCars) {
    ctx.fillStyle = c.color;
    ctx.fillRect(ox + c.x * scale - 2, oy + c.y * scale - 2, 4, 4);
  }
  if (playerCar) {
    ctx.fillStyle = playerCar.color;
    ctx.beginPath();
    ctx.arc(ox + playerCar.x * scale, oy + playerCar.y * scale, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}
