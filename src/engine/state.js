export const state = {
  trackName: 'Spa-Francorchamps',
  nodes: [],          // { x, y, w, label, mode: 'spline'|'straight'|'street', drs: boolean }
  sectors: [0.33, 0.66],
  selectedNode: -1,
  hoveredNode: -1,
  hoveredSegment: -1,
  hoveredInsert: null,

  mode: 'build',      // 'build' | 'drive' | 'ai' | 'live'
  renderStyle: 'studio', // 'studio' | 'f1live'
  activeProfileId: 'f1-2026', // Reference car profile for telemetry & Drive mode
  selectedClass: null,        // Highlighted car profile code in Live Timing
  tool: 'edit',       // 'edit' | 'add' | 'straight' | 'drs' | 'draw' | 'pan' | 'osm-trace'
  flipCorner: false,
  cornerScale: 1.0,
  cornerFilter: 'all',

  options: {
    racingLine: true,
    sectors: true,
    drs: true,
    labels: true,
    kerbs: true,
    handles: true,
    aiCount: 3
  },

  osm: {
    enabled: true,
    layer: 'satellite',   // 'satellite' | 'hybrid' | 'osm' | 'dark' | 'topo' | 'none'
    opacity: 0.85,
    centerLat: 50.43695,  // Default: Spa-Francorchamps
    centerLon: 5.96858,
    metersPerPx: 2.6,     // World scale: 1 world px = 2.6 meters
    snapToRoad: true,
    roads: [],            // Array of polylines [{ points: [{x,y}], name, highway }]
    graph: null,          // Adjacency graph for Dijkstra routing
    traceWaypoints: [],   // Clicked waypoints in osm-trace mode
    tracePath: [],        // Routed path preview [{x, y, mode}]
    loading: false
  },

  camera: {
    x: 0,
    y: 0,
    zoom: 1.0,
    followCar: true
  },

  history: [],
  historyIdx: -1,

  spline: [],
  drsZones: [],       // [{ segIdx, startIdx, endIdx, detectIdx }]
  totalLengthPx: 1,
  turns: [],
  stats: { lengthKm: 0, turnCount: 0, drsCount: 0, estLap: 0, vmax: 0, character: '' },

  freehandPts: [],
  isDraggingNode: false,
  isPanning: false,
  isDrawing: false,
  panStart: { x: 0, y: 0, camX: 0, camY: 0 },
  soundEnabled: false
};

export function formatLapTime(sec, decimals = 2) {
  if (sec == null || !isFinite(sec)) return '--:--.--';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const remStr = rem.toFixed(decimals).padStart(decimals + 3, '0');
  return `${mins}:${remStr}`;
}

let toastTimer = null;
export function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

export function pushHistory() {
  const snap = JSON.stringify({
    name: state.trackName,
    nodes: state.nodes,
    sectors: state.sectors
  });
  state.history = state.history.slice(0, state.historyIdx + 1);
  state.history.push(snap);
  if (state.history.length > 50) state.history.shift();
  state.historyIdx = state.history.length - 1;
  updateUndoButtons();
}

export function updateUndoButtons() {
  const u = document.getElementById('btn-undo');
  const r = document.getElementById('btn-redo');
  if (u) u.disabled = state.historyIdx <= 0;
  if (r) r.disabled = state.historyIdx >= state.history.length - 1;
}
