import { state, pushHistory, updateUndoButtons, showToast } from './engine/state.js';
import { CIRCUIT_PRESETS } from './data/circuits.js';
import { CAR_PROFILES, getCarProfile } from './data/profiles.js';
import { rebuildSpline } from './engine/spline.js';
import { findNearestRoadNode, shortestRoadPath, latLonToWorld } from './engine/osm.js';
import { keys, playerCar, aiCars, initRaceCars, stepPhysics, updateRaceHUD } from './engine/physics.js';
import { readThemeColors, drawScene } from './engine/renderer.js';
import { toggleSound, silenceAudio } from './engine/audio.js';
import { initSidebar, updateNodeInspector, updateSectorSliders } from './ui/sidebar.js';

const canvas = document.getElementById('track-canvas');
const ctx = canvas.getContext('2d');
let canvasW = 800, canvasH = 600, dpr = 1;

function worldToScreen(wx, wy) {
  return {
    x: (wx - state.camera.x) * state.camera.zoom + canvasW / 2,
    y: (wy - state.camera.y) * state.camera.zoom + canvasH / 2
  };
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - canvasW / 2) / state.camera.zoom + state.camera.x,
    y: (sy - canvasH / 2) / state.camera.zoom + state.camera.y
  };
}

function fitTrackToView() {
  const pts = state.spline.length ? state.spline : state.nodes;
  if (!pts.length) return;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = 115;
  const bw = Math.max(200, maxX - minX + pad * 2);
  const bh = Math.max(200, maxY - minY + pad * 2);
  state.camera.x = (minX + maxX) / 2;
  state.camera.y = (minY + maxY) / 2;
  state.camera.zoom = Math.min(2.8, Math.max(0.05, Math.min(canvasW / bw, canvasH / bh) * 0.90));
}

function syncMapLayerUI() {
  const effective = state.osm.enabled ? state.osm.layer : 'none';
  document.querySelectorAll('.map-layer-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.layer === effective);
  });
  const sel = document.getElementById('osm-layer-select');
  if (sel) sel.value = effective;
  const cb = document.getElementById('opt-osm-backdrop');
  if (cb) cb.checked = state.osm.enabled && state.osm.layer !== 'none';
}

function setMapLayer(layerId) {
  if (layerId === 'none') {
    state.osm.enabled = false;
    state.osm.layer = 'none';
  } else {
    state.osm.enabled = true;
    state.osm.layer = layerId;
  }
  syncMapLayerUI();
}

function loadCircuit(preset) {
  state.trackName = preset.name;
  state.sectors = preset.sectors ? [...preset.sectors] : [0.33, 0.66];

  if (preset.geo) {
    state.osm.centerLat = preset.geo.centerLat;
    state.osm.centerLon = preset.geo.centerLon;
    state.osm.metersPerPx = preset.geo.metersPerPx || 2.6;
    state.osm.roads = [];
    state.osm.graph = null;
    if (state.osm.layer === 'none') state.osm.layer = 'satellite';
    state.osm.enabled = true;
  } else {
    state.osm.enabled = false;
    state.osm.layer = 'none';
  }
  syncMapLayerUI();

  state.nodes = preset.nodes.map(n => {
    let x = n.x, y = n.y;
    if (preset.geo && typeof n.lat === 'number' && typeof n.lon === 'number') {
      const wpt = latLonToWorld(n.lat, n.lon);
      x = wpt.x;
      y = wpt.y;
    }
    return {
      x,
      y,
      w: n.w || 6,
      label: n.label || '',
      mode: n.mode || 'spline',
      drs: Boolean(n.drs)
    };
  });
  state.selectedNode = -1;
  rebuildSpline();
  fitTrackToView();
  pushHistory();
  updateNodeInspector();
  updateSectorSliders();
  if (state.mode !== 'build') initRaceCars();
  showToast(`Loaded ${preset.name}`);
}

function insertFamousCorner(corner) {
  const N = state.nodes.length;
  if (N < 3) return;

  let segIdx = state.selectedNode;
  if (segIdx < 0 || segIdx >= N) {
    let bestLen = -1;
    for (let i = 0; i < N; i++) {
      const a = state.nodes[i], b = state.nodes[(i + 1) % N];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d > bestLen) { bestLen = d; segIdx = i; }
    }
  }

  const A = state.nodes[segIdx];
  const B = state.nodes[(segIdx + 1) % N];
  const dx = B.x - A.x, dy = B.y - A.y;
  const len = Math.max(90, Math.hypot(dx, dy));
  const tx = dx / Math.max(1e-4, Math.hypot(dx, dy));
  const ty = dy / Math.max(1e-4, Math.hypot(dx, dy));
  const nx = -ty, ny = tx;

  const flipSign = state.flipCorner ? -1 : 1;
  const latScale = Math.min(260, Math.max(120, len * 0.85)) * state.cornerScale;
  const avgW = Math.round(((A.w || 12) + (B.w || 12)) / 2);

  A.mode = 'spline';
  A.drs = false;

  const newNodes = corner.pts.map(([u, v, lbl]) => ({
    x: A.x + dx * u + nx * (v * flipSign * latScale),
    y: A.y + dy * u + ny * (v * flipSign * latScale),
    w: avgW,
    label: lbl || '',
    mode: 'spline',
    drs: false
  }));

  state.nodes.splice(segIdx + 1, 0, ...newNodes);
  state.selectedNode = segIdx + 1;
  rebuildSpline();
  pushHistory();
  updateNodeInspector();
  showToast(`Inserted ${corner.name}`);
}

function undo() {
  if (state.historyIdx <= 0) return;
  state.historyIdx--;
  const snap = JSON.parse(state.history[state.historyIdx]);
  state.trackName = snap.name;
  state.nodes = snap.nodes;
  state.sectors = snap.sectors || [0.33, 0.66];
  state.selectedNode = Math.min(state.selectedNode, state.nodes.length - 1);
  rebuildSpline();
  updateNodeInspector();
  updateSectorSliders();
  updateUndoButtons();
}

function redo() {
  if (state.historyIdx >= state.history.length - 1) return;
  state.historyIdx++;
  const snap = JSON.parse(state.history[state.historyIdx]);
  state.trackName = snap.name;
  state.nodes = snap.nodes;
  state.sectors = snap.sectors || [0.33, 0.66];
  state.selectedNode = Math.min(state.selectedNode, state.nodes.length - 1);
  rebuildSpline();
  updateNodeInspector();
  updateSectorSliders();
  updateUndoButtons();
}

function smoothTrack() {
  const N = state.nodes.length;
  if (N < 4) return;
  state.nodes = state.nodes.map((p, i) => {
    const prev = state.nodes[(i - 1 + N) % N];
    const nxt = state.nodes[(i + 1) % N];
    return {
      ...p,
      x: p.x * 0.6 + (prev.x + nxt.x) * 0.2,
      y: p.y * 0.6 + (prev.y + nxt.y) * 0.2
    };
  });
  rebuildSpline();
  pushHistory();
  showToast('Smoothed circuit spline');
}

function reverseTrack() {
  state.nodes.reverse();
  state.selectedNode = -1;
  rebuildSpline();
  pushHistory();
  updateNodeInspector();
  showToast('Reversed track direction');
}

function mirrorTrack() {
  let cx = 0;
  state.nodes.forEach(n => { cx += n.x; });
  cx /= Math.max(1, state.nodes.length);
  state.nodes.forEach(n => { n.x = 2 * cx - n.x; });
  state.nodes.reverse();
  rebuildSpline();
  pushHistory();
  showToast('Mirrored track layout');
}

function subdivideTrack() {
  const N = state.nodes.length;
  if (N >= 64) { showToast('Max node count reached'); return; }
  const out = [];
  for (let i = 0; i < N; i++) {
    const a = state.nodes[i], b = state.nodes[(i + 1) % N];
    out.push(a);
    out.push({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      w: Math.round(((a.w || 12) + (b.w || 12)) / 2),
      label: '',
      mode: a.mode || 'spline',
      drs: false
    });
  }
  state.nodes = out;
  state.selectedNode = -1;
  rebuildSpline();
  pushHistory();
  updateNodeInspector();
  showToast(`Subdivided to ${out.length} points`);
}

function simplifyPoints(pts, eps) {
  if (pts.length <= 4) return pts;
  let dmax = 0, idx = 0;
  const a = pts[0], b = pts[pts.length - 1];
  const len = Math.max(1e-4, Math.hypot(b.x - a.x, b.y - a.y));
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b.y - a.y) * pts[i].x - (b.x - a.x) * pts[i].y + b.x * a.y - b.y * a.x) / len;
    if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax > eps) {
    const left = simplifyPoints(pts.slice(0, idx + 1), eps);
    const right = simplifyPoints(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

function setMode(newMode) {
  state.mode = newMode;
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.id === 'mode-' + newMode);
  });

  const isBuild = newMode === 'build';
  const isLive = newMode === 'live';
  document.getElementById('build-toolbar').classList.toggle('hidden', !isBuild);
  document.getElementById('telemetry-strip').classList.toggle('hidden', !isBuild);
  document.getElementById('race-hud').classList.toggle('hidden', isBuild);

  // In F1 Live mode, hide driver-specific speedo/timing bar & touch controls (the F1 Timing Tower handles it)
  document.querySelector('.hud-timing')?.classList.toggle('hidden', isLive);
  document.querySelector('.hud-speedo')?.classList.toggle('hidden', isLive);
  document.getElementById('touch-controls')?.classList.toggle('hidden', isLive);
  document.getElementById('drive-keys-hint').classList.toggle('hidden', newMode !== 'drive');

  const styleBtn = document.getElementById('btn-style-toggle');
  if (styleBtn) styleBtn.classList.toggle('active', state.renderStyle === 'f1live' || isLive);

  if (isBuild) {
    silenceAudio();
    document.getElementById('f1-timing-tower')?.classList.add('hidden');
    fitTrackToView();
  } else if (isLive) {
    silenceAudio();
    state.camera.followCar = false;
    state.selectedClass = null;
    document.getElementById('btn-cam-toggle').textContent = 'Cam: Full Track';
    initRaceCars();
    fitTrackToView();
  } else {
    state.camera.followCar = true;
    document.getElementById('btn-cam-toggle').textContent = 'Cam: Follow';
    initRaceCars();
  }
}

function setTool(tool) {
  state.tool = tool;
  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });
  const hints = {
    edit: 'Drag handles to sculpt \u2022 Click track to add point \u2022 Right-click handle to delete',
    add: 'Click anywhere along the track to insert a new control point',
    straight: 'Click any track segment to cycle Spline / Straight / Street 90\u00b0 mode',
    drs: 'Click any track segment to toggle a DRS Zone on or off',
    draw: 'Click and drag to sketch a brand-new closed circuit freehand',
    pan: 'Drag to pan the camera \u2022 Scroll to zoom',
    'osm-trace': 'Click map intersections to route along real roads (or uncheck Snap for semi-street)'
  };
  document.getElementById('build-hint').textContent = hints[tool] || '';
}

// =========================================================================
// POINTER, WHEEL & KEYBOARD HANDLERS
// =========================================================================
function getPointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function findNodeAtScreen(sx, sy) {
  const hitR = 13;
  for (let i = 0; i < state.nodes.length; i++) {
    const sp = worldToScreen(state.nodes[i].x, state.nodes[i].y);
    if (Math.hypot(sp.x - sx, sp.y - sy) <= hitR) return i;
  }
  return -1;
}

function findTrackHitAtWorld(wx, wy) {
  if (!state.spline.length) return null;
  let best = null, bestD = Infinity;
  for (let i = 0; i < state.spline.length; i++) {
    const p = state.spline[i];
    const d = Math.hypot(p.x - wx, p.y - wy);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best && bestD < Math.max(best.w * 0.65, 18 / state.camera.zoom)) {
    return { segIdx: best.segIdx, x: best.x, y: best.y, w: Math.round(best.w) };
  }
  return null;
}

function handleOsmTraceClick(world) {
  const snap = state.osm.snapToRoad && state.osm.graph;
  const snapped = snap ? findNearestRoadNode(world.x, world.y, 75 / state.camera.zoom) : null;
  const wp = snapped
    ? { x: snapped.x, y: snapped.y, osmId: snapped.id, mode: 'street' }
    : { x: world.x, y: world.y, osmId: null, mode: 'spline' };

  const prev = state.osm.traceWaypoints[state.osm.traceWaypoints.length - 1];
  state.osm.traceWaypoints.push(wp);

  if (prev && prev.osmId && wp.osmId && snap) {
    const path = shortestRoadPath(prev.osmId, wp.osmId);
    if (path && path.length >= 2) {
      for (let i = 1; i < path.length; i++) {
        state.osm.tracePath.push({ x: path[i].x, y: path[i].y, mode: 'street' });
      }
      return;
    }
  }
  state.osm.tracePath.push({ x: wp.x, y: wp.y, mode: wp.mode });
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const pos = getPointerPos(e);
  const world = screenToWorld(pos.x, pos.y);

  if (state.mode !== 'build') {
    if (!state.camera.followCar) {
      state.isPanning = true;
      state.panStart = { x: pos.x, y: pos.y, camX: state.camera.x, camY: state.camera.y };
    }
    return;
  }

  if (e.button === 1 || state.tool === 'pan') {
    state.isPanning = true;
    state.panStart = { x: pos.x, y: pos.y, camX: state.camera.x, camY: state.camera.y };
    return;
  }

  if (e.button === 2) {
    const idx = findNodeAtScreen(pos.x, pos.y);
    if (idx >= 0 && state.nodes.length > 4) {
      state.nodes.splice(idx, 1);
      if (state.selectedNode === idx) state.selectedNode = -1;
      else if (state.selectedNode > idx) state.selectedNode--;
      rebuildSpline();
      pushHistory();
      updateNodeInspector();
      showToast('Deleted control point');
    }
    return;
  }

  if (state.tool === 'osm-trace') {
    handleOsmTraceClick(world);
    return;
  }

  if (state.tool === 'draw') {
    state.isDrawing = true;
    state.freehandPts = [{ x: world.x, y: world.y }];
    return;
  }

  if (state.tool === 'straight' || state.tool === 'drs') {
    const hit = findTrackHitAtWorld(world.x, world.y);
    if (hit) {
      const node = state.nodes[hit.segIdx];
      if (state.tool === 'straight') {
        const order = ['spline', 'straight', 'street'];
        const nextMode = order[(order.indexOf(node.mode || 'spline') + 1) % order.length];
        node.mode = nextMode;
        showToast(`Segment #${hit.segIdx + 1}: ${nextMode}`);
      } else {
        node.drs = !node.drs;
        showToast(node.drs ? `Added DRS Zone on Segment #${hit.segIdx + 1}` : 'Removed DRS Zone');
      }
      state.selectedNode = hit.segIdx;
      rebuildSpline();
      pushHistory();
      updateNodeInspector();
      return;
    }
  }

  const hitIdx = findNodeAtScreen(pos.x, pos.y);
  if (hitIdx >= 0 && state.tool === 'edit') {
    state.selectedNode = hitIdx;
    state.isDraggingNode = true;
    updateNodeInspector();
    return;
  }

  const hit = findTrackHitAtWorld(world.x, world.y);
  if (hit && (state.tool === 'add' || state.tool === 'edit')) {
    const prevNode = state.nodes[hit.segIdx];
    state.nodes.splice(hit.segIdx + 1, 0, {
      x: hit.x,
      y: hit.y,
      w: hit.w,
      label: '',
      mode: prevNode.mode || 'spline',
      drs: false
    });
    state.selectedNode = hit.segIdx + 1;
    state.isDraggingNode = true;
    rebuildSpline();
    updateNodeInspector();
    return;
  }

  state.selectedNode = -1;
  updateNodeInspector();
  state.isPanning = true;
  state.panStart = { x: pos.x, y: pos.y, camX: state.camera.x, camY: state.camera.y };
});

canvas.addEventListener('pointermove', (e) => {
  const pos = getPointerPos(e);
  const world = screenToWorld(pos.x, pos.y);

  if (state.isPanning) {
    state.camera.x = state.panStart.camX - (pos.x - state.panStart.x) / state.camera.zoom;
    state.camera.y = state.panStart.camY - (pos.y - state.panStart.y) / state.camera.zoom;
    return;
  }

  if (state.isDrawing) {
    const last = state.freehandPts[state.freehandPts.length - 1];
    if (Math.hypot(world.x - last.x, world.y - last.y) > 10 / state.camera.zoom) {
      state.freehandPts.push({ x: world.x, y: world.y });
    }
    return;
  }

  if (state.isDraggingNode && state.selectedNode >= 0) {
    state.nodes[state.selectedNode].x = world.x;
    state.nodes[state.selectedNode].y = world.y;
    rebuildSpline();
    return;
  }

  if (state.mode === 'build') {
    state.hoveredNode = findNodeAtScreen(pos.x, pos.y);
    const hit = findTrackHitAtWorld(world.x, world.y);
    state.hoveredSegment = hit ? hit.segIdx : -1;
    state.hoveredInsert = (state.hoveredNode < 0 && (state.tool === 'edit' || state.tool === 'add')) ? hit : null;

    canvas.style.cursor = state.tool === 'pan' ? 'grab' :
      (state.tool === 'draw' || state.tool === 'osm-trace') ? 'crosshair' :
      (state.tool === 'straight' || state.tool === 'drs') && hit ? 'pointer' :
      state.hoveredNode >= 0 ? 'move' :
      state.hoveredInsert ? 'copy' : 'default';
  }
});

canvas.addEventListener('pointerup', () => {
  if (state.isDraggingNode) {
    state.isDraggingNode = false;
    pushHistory();
  }
  state.isPanning = false;
  if (state.isDrawing) {
    state.isDrawing = false;
    if (state.freehandPts.length >= 8) {
      const simplified = simplifyPoints(state.freehandPts, 28 / state.camera.zoom);
      if (simplified.length >= 4) {
        state.nodes = simplified.map((p, i) => ({
          x: p.x, y: p.y, w: 6, label: i === 0 ? 'Start/Finish' : '', mode: 'spline', drs: false
        }));
        state.trackName = 'Custom Freehand Circuit';
        state.selectedNode = -1;
        rebuildSpline();
        fitTrackToView();
        pushHistory();
        updateNodeInspector();
        setTool('edit');
        showToast(`Created circuit with ${state.nodes.length} points`);
      }
    }
    state.freehandPts = [];
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (state.mode !== 'build' && state.camera.followCar) return;
  const pos = getPointerPos(e);
  const before = screenToWorld(pos.x, pos.y);
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  state.camera.zoom = Math.min(6.0, Math.max(0.05, state.camera.zoom * factor));
  const after = screenToWorld(pos.x, pos.y);
  state.camera.x += before.x - after.x;
  state.camera.y += before.y - after.y;
}, { passive: false });

// Keyboard
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
    return;
  }

  if (state.mode === 'build') {
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedNode >= 0 && state.nodes.length > 4) {
      state.nodes.splice(state.selectedNode, 1);
      state.selectedNode = -1;
      rebuildSpline();
      pushHistory();
      updateNodeInspector();
      showToast('Deleted point');
    }
    return;
  }

  const k = e.key.toLowerCase();
  if (k === 'arrowup' || k === 'w') { keys.up = true; e.preventDefault(); }
  if (k === 'arrowdown' || k === 's') { keys.down = true; e.preventDefault(); }
  if (k === 'arrowleft' || k === 'a') { keys.left = true; e.preventDefault(); }
  if (k === 'arrowright' || k === 'd') { keys.right = true; e.preventDefault(); }
  if (k === ' ') { keys.brake = true; e.preventDefault(); }
  if (k === 'r') { initRaceCars(); }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowup' || k === 'w') keys.up = false;
  if (k === 'arrowdown' || k === 's') keys.down = false;
  if (k === 'arrowleft' || k === 'a') keys.left = false;
  if (k === 'arrowright' || k === 'd') keys.right = false;
  if (k === ' ') keys.brake = false;
});

function bindTouchBtn(id, keyName) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); keys[keyName] = true; });
  el.addEventListener('pointerup', () => { keys[keyName] = false; });
  el.addEventListener('pointerleave', () => { keys[keyName] = false; });
  el.addEventListener('pointercancel', () => { keys[keyName] = false; });
}
bindTouchBtn('touch-left', 'left');
bindTouchBtn('touch-right', 'right');
bindTouchBtn('touch-gas', 'up');
bindTouchBtn('touch-brake', 'down');

// Topbar & Toolbar Bindings
document.getElementById('mode-build').addEventListener('click', () => setMode('build'));
document.getElementById('mode-drive').addEventListener('click', () => setMode('drive'));
document.getElementById('mode-ai').addEventListener('click', () => setMode('ai'));
document.getElementById('mode-live').addEventListener('click', () => setMode('live'));

// Car Profile selector (updates reference lap/braking telemetry & Drive car specs)
const profileSel = document.getElementById('topbar-profile-select');
if (profileSel) {
  for (const p of CAR_PROFILES) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.peakG})`;
    if (p.id === state.activeProfileId) opt.selected = true;
    profileSel.appendChild(opt);
  }
  profileSel.addEventListener('change', (e) => {
    state.activeProfileId = e.target.value;
    const p = getCarProfile(state.activeProfileId);
    rebuildSpline();
    if (state.mode !== 'build') initRaceCars();
    showToast(`${p.name}: ${p.powerHp} hp • ${p.weightKg} kg • ${p.peakG}`);
  });
}

document.getElementById('btn-style-toggle').addEventListener('click', () => {
  state.renderStyle = state.renderStyle === 'f1live' ? 'studio' : 'f1live';
  const isLiveStyle = state.renderStyle === 'f1live' || state.mode === 'live';
  document.getElementById('btn-style-toggle').classList.toggle('active', isLiveStyle);
  showToast(state.renderStyle === 'f1live' ? 'Live Timing Vector Style enabled' : 'Studio Track Style enabled');
});

document.querySelectorAll('.map-layer-btn').forEach(btn => {
  btn.addEventListener('click', () => setMapLayer(btn.dataset.layer));
});

document.getElementById('f1-tower-rows').addEventListener('click', (e) => {
  const row = e.target.closest('.f1-row');
  if (!row) return;
  const code = row.dataset.class;
  if (state.selectedClass === code) {
    state.selectedClass = null;
    state.camera.followCar = false;
    document.getElementById('btn-cam-toggle').textContent = 'Cam: Full Track';
    fitTrackToView();
  } else {
    state.selectedClass = code;
    state.camera.followCar = true;
    document.getElementById('btn-cam-toggle').textContent = `Cam: ${code}`;
  }
});

document.querySelectorAll('.tool-btn').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.getElementById('btn-fit').addEventListener('click', fitTrackToView);
document.getElementById('btn-zoom-in').addEventListener('click', () => { state.camera.zoom = Math.min(6.0, state.camera.zoom * 1.25); });
document.getElementById('btn-zoom-out').addEventListener('click', () => { state.camera.zoom = Math.max(0.05, state.camera.zoom * 0.8); });
document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);
document.getElementById('btn-sound').addEventListener('click', toggleSound);

document.getElementById('btn-theme').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  document.documentElement.setAttribute('data-theme', cur === 'light' ? 'dark' : 'light');
  readThemeColors();
});

document.getElementById('btn-cam-toggle').addEventListener('click', () => {
  state.camera.followCar = !state.camera.followCar;
  document.getElementById('btn-cam-toggle').textContent = state.camera.followCar ? 'Cam: Follow' : 'Cam: Full Track';
  if (!state.camera.followCar) fitTrackToView();
});
document.getElementById('btn-reset-car').addEventListener('click', initRaceCars);

// Resize & Animation Loop
function resizeCanvas() {
  const parent = canvas.parentElement;
  canvasW = parent.clientWidth;
  canvasH = parent.clientHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(canvasW * dpr);
  canvas.height = Math.floor(canvasH * dpr);
}

new ResizeObserver(() => {
  resizeCanvas();
  if (state.mode === 'build' || !state.camera.followCar) fitTrackToView();
}).observe(canvas.parentElement);

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.mode !== 'build' && (playerCar || aiCars.length)) {
    stepPhysics(dt);
    const focusCar = state.mode === 'live'
      ? (state.selectedClass ? aiCars.find(c => c.code === state.selectedClass) : null)
      : playerCar;
    if (state.camera.followCar && focusCar) {
      const lookAheadX = focusCar.x + Math.cos(focusCar.angle) * (focusCar.speed * 0.22);
      const lookAheadY = focusCar.y + Math.sin(focusCar.angle) * (focusCar.speed * 0.22);
      state.camera.x += (lookAheadX - state.camera.x) * Math.min(1, dt * 6);
      state.camera.y += (lookAheadY - state.camera.y) * Math.min(1, dt * 6);
      const targetZoom = state.mode === 'live' ? 1.85 : Math.max(1.5, 2.3 - focusCar.speed * 0.003);
      state.camera.zoom += (targetZoom - state.camera.zoom) * Math.min(1, dt * 3);
    }
    updateRaceHUD(now);
  }

  drawScene(ctx, canvasW, canvasH, dpr);
  requestAnimationFrame(loop);
}

// Initialize App
readThemeColors();
resizeCanvas();
initSidebar({
  setMode,
  setTool,
  setMapLayer,
  syncMapLayerUI,
  loadCircuit,
  insertFamousCorner,
  fitTrackToView,
  smoothTrack,
  reverseTrack,
  mirrorTrack,
  subdivideTrack,
  getCanvasSize: () => ({ w: canvasW, h: canvasH })
});
loadCircuit(CIRCUIT_PRESETS[0]);
requestAnimationFrame(loop);
