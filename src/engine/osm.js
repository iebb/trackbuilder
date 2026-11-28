import { state, showToast } from './state.js';

export const OSM_CITY_PRESETS = [
  { name: 'Las Vegas Strip', lat: 36.1147, lon: -115.1728 },
  { name: 'Monaco Harbor', lat: 43.7347, lon: 7.4206 },
  { name: 'Tokyo Shibuya', lat: 35.6595, lon: 139.7004 },
  { name: 'Paris Arc de Triomphe', lat: 48.8738, lon: 2.2950 },
  { name: 'Singapore Marina', lat: 1.2914, lon: 103.8639 },
  { name: 'London Westminster', lat: 51.5007, lon: -0.1246 },
  { name: 'Albert Park', lat: -37.8497, lon: 144.9680 },
  { name: 'San Francisco', lat: 37.7897, lon: -122.4014 }
];

export const MAP_LAYERS = [
  { id: 'satellite', name: 'Satellite', maxZ: 18 },
  { id: 'hybrid', name: 'Sat + Labels', maxZ: 18 },
  { id: 'osm', name: 'OSM Map', maxZ: 18 },
  { id: 'dark', name: 'Dark Map', maxZ: 18 },
  { id: 'topo', name: 'Terrain', maxZ: 17 },
  { id: 'none', name: 'None', maxZ: 18 }
];

const EARTH_R = 6378137;
const tileCache = new Map();

function latLonToMercator(lat, lon) {
  const x = (lon * Math.PI / 180) * EARTH_R;
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const y = Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI / 180) / 2)) * EARTH_R;
  return { x, y };
}

function mercatorToLatLon(mx, my) {
  const lon = (mx / EARTH_R) * (180 / Math.PI);
  const lat = (2 * Math.atan(Math.exp(my / EARTH_R)) - Math.PI / 2) * (180 / Math.PI);
  return { lat, lon };
}

export function latLonToWorld(lat, lon) {
  const origin = latLonToMercator(state.osm.centerLat, state.osm.centerLon);
  const pt = latLonToMercator(lat, lon);
  // Real meters = Mercator meters * cos(lat), so world_px = d_mercator * cos(lat) / metersPerPx
  const scale = state.osm.metersPerPx / Math.cos(state.osm.centerLat * Math.PI / 180);
  return {
    x: (pt.x - origin.x) / scale,
    y: -(pt.y - origin.y) / scale
  };
}

export function worldToLatLon(wx, wy) {
  const origin = latLonToMercator(state.osm.centerLat, state.osm.centerLon);
  const scale = state.osm.metersPerPx / Math.cos(state.osm.centerLat * Math.PI / 180);
  const mx = origin.x + wx * scale;
  const my = origin.y - wy * scale;
  return mercatorToLatLon(mx, my);
}

function tileUrl(layerId, z, x, y) {
  const sub = ['a', 'b', 'c'][(x + y) % 3];
  switch (layerId) {
    case 'satellite':
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    case 'labels':
      return `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/${z}/${x}/${y}@2x.png`;
    case 'dark':
      return `https://${sub}.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}@2x.png`;
    case 'topo':
      return `https://${sub}.tile.opentopomap.org/${z}/${x}/${y}.png`;
    case 'osm':
    default:
      return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }
}

function getTileImage(layerId, z, x, y) {
  const key = `${layerId}/${z}/${x}/${y}`;
  if (tileCache.has(key)) return tileCache.get(key);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  const entry = { img, loaded: false, failed: false };
  img.onload = () => { entry.loaded = true; };
  img.onerror = () => { entry.failed = true; };
  img.src = tileUrl(layerId, z, x, y);

  tileCache.set(key, entry);
  if (tileCache.size > 260) {
    const firstKey = tileCache.keys().next().value;
    tileCache.delete(firstKey);
  }
  return entry;
}

export function drawOsmBackdrop(ctx, canvasW, canvasH, isLight) {
  const layer = state.osm.layer || 'satellite';
  if (!state.osm.enabled || layer === 'none') return;

  const layerDef = MAP_LAYERS.find(l => l.id === layer) || MAP_LAYERS[0];
  const metersPerScreenPx = state.osm.metersPerPx / Math.max(0.05, state.camera.zoom);
  const cosLat = Math.cos(state.osm.centerLat * Math.PI / 180);
  const zFloat = Math.log2((156543.03392 * cosLat) / metersPerScreenPx);
  const z = Math.max(11, Math.min(layerDef.maxZ, Math.round(zFloat)));
  const n = Math.pow(2, z);

  const topLeft = worldToLatLon(
    state.camera.x - (canvasW / 2) / state.camera.zoom,
    state.camera.y - (canvasH / 2) / state.camera.zoom
  );
  const botRight = worldToLatLon(
    state.camera.x + (canvasW / 2) / state.camera.zoom,
    state.camera.y + (canvasH / 2) / state.camera.zoom
  );

  const lon2tileX = (lon) => Math.floor(((lon + 180) / 360) * n);
  const lat2tileY = (lat) => {
    const rad = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n);
  };
  const tileX2lon = (tx) => (tx / n) * 360 - 180;
  const tileY2lat = (ty) => {
    const m = Math.PI - (2 * Math.PI * ty) / n;
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(m) - Math.exp(-m)));
  };

  const minTx = lon2tileX(topLeft.lon);
  const maxTx = lon2tileX(botRight.lon);
  const minTy = lat2tileY(topLeft.lat);
  const maxTy = lat2tileY(botRight.lat);

  if ((maxTx - minTx + 1) * (maxTy - minTy + 1) > 72) return;

  const isF1Live = state.renderStyle === 'f1live' || state.mode === 'live';
  const baseLayer = layer === 'hybrid' ? 'satellite' : layer;

  ctx.save();
  ctx.globalAlpha = isF1Live ? Math.min(0.42, state.osm.opacity * 0.48) : state.osm.opacity;
  if (baseLayer === 'osm' && !isLight) {
    ctx.filter = 'invert(0.92) hue-rotate(180deg) saturate(0.55) brightness(0.92)';
  } else if (isF1Live && (baseLayer === 'satellite' || baseLayer === 'topo')) {
    ctx.filter = 'saturate(0.55) brightness(0.75) contrast(1.08)';
  }

  for (let tx = minTx; tx <= maxTx; tx++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      const wrappedX = ((tx % n) + n) % n;
      if (ty < 0 || ty >= n) continue;
      const tile = getTileImage(baseLayer, z, wrappedX, ty);
      if (!tile.loaded) continue;

      const nw = latLonToWorld(tileY2lat(ty), tileX2lon(tx));
      const se = latLonToWorld(tileY2lat(ty + 1), tileX2lon(tx + 1));
      ctx.drawImage(tile.img, nw.x, nw.y, se.x - nw.x + 0.5, se.y - nw.y + 0.5);
    }
  }

  // Hybrid labels overlay
  if (layer === 'hybrid') {
    ctx.filter = 'none';
    ctx.globalAlpha = isF1Live ? 0.55 : Math.min(1, state.osm.opacity + 0.1);
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        const wrappedX = ((tx % n) + n) % n;
        if (ty < 0 || ty >= n) continue;
        const tile = getTileImage('labels', z, wrappedX, ty);
        if (!tile.loaded) continue;
        const nw = latLonToWorld(tileY2lat(ty), tileX2lon(tx));
        const se = latLonToWorld(tileY2lat(ty + 1), tileX2lon(tx + 1));
        ctx.drawImage(tile.img, nw.x, nw.y, se.x - nw.x + 0.5, se.y - nw.y + 0.5);
      }
    }
  }

  ctx.restore();
}

export async function searchCityOsm(query) {
  const statusEl = document.getElementById('osm-status');
  if (!query.trim()) return null;
  if (statusEl) statusEl.textContent = `Searching "${query}"...`;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    if (!data.length) {
      if (statusEl) statusEl.textContent = `No location found for "${query}".`;
      return null;
    }
    const lat = parseFloat(data[0].lat);
    const lon = parseFloat(data[0].lon);
    const name = data[0].display_name.split(',')[0];
    setOsmLocation(lat, lon, name);
    return { lat, lon, name };
  } catch {
    if (statusEl) statusEl.textContent = 'Nominatim search unavailable offline. Try a preset city or trace directly.';
    return null;
  }
}

export function setOsmLocation(lat, lon, label = '') {
  state.osm.centerLat = lat;
  state.osm.centerLon = lon;
  state.osm.enabled = true;
  state.osm.roads = [];
  state.osm.graph = null;
  state.osm.traceWaypoints = [];
  state.osm.tracePath = [];
  state.camera.x = 0;
  state.camera.y = 0;
  state.camera.zoom = 0.85;

  const cb = document.getElementById('opt-osm-backdrop');
  if (cb) cb.checked = true;
  const statusEl = document.getElementById('osm-status');
  if (statusEl) {
    statusEl.textContent = `Centered on ${label || `${lat.toFixed(4)}, ${lon.toFixed(4)}`}. Click "Fetch OSM Roads in View" to load street graph.`;
  }
}

export async function fetchOsmRoads(canvasW, canvasH) {
  const statusEl = document.getElementById('osm-status');
  state.osm.enabled = true;
  const cb = document.getElementById('opt-osm-backdrop');
  if (cb) cb.checked = true;

  const halfW = Math.min(850, (canvasW / 2) / Math.max(0.35, state.camera.zoom));
  const halfH = Math.min(650, (canvasH / 2) / Math.max(0.35, state.camera.zoom));
  const nw = worldToLatLon(state.camera.x - halfW, state.camera.y - halfH);
  const se = worldToLatLon(state.camera.x + halfW, state.camera.y + halfH);

  const south = Math.min(nw.lat, se.lat);
  const north = Math.max(nw.lat, se.lat);
  const west = Math.min(nw.lon, se.lon);
  const east = Math.max(nw.lon, se.lon);

  if (statusEl) statusEl.textContent = 'Fetching real road network from OpenStreetMap Overpass API...';
  state.osm.loading = true;

  const query = `[out:json][timeout:18];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)$"](${south},${west},${north},${east}););out body;>;out skel qt;`;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: 'data=' + encodeURIComponent(query),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    if (!res.ok) throw new Error('Overpass HTTP ' + res.status);
    const data = await res.json();
    buildRoadGraphFromOverpass(data);
    state.osm.loading = false;
    if (statusEl) {
      statusEl.textContent = `Loaded ${state.osm.roads.length} OSM roads (${state.osm.graph.nodes.size} intersections). Use "Trace on Map" or "Auto Street Loop".`;
    }
    showToast(`Loaded ${state.osm.roads.length} OSM roads`);
    return true;
  } catch {
    state.osm.loading = false;
    buildFallbackStreetGrid();
    if (statusEl) {
      statusEl.textContent = 'Overpass API busy/offline — loaded local realistic street grid fallback so you can still snap-to-road & build street circuits.';
    }
    showToast('Loaded fallback street grid');
    return false;
  }
}

function buildRoadGraphFromOverpass(data) {
  const nodeMap = new Map();
  for (const el of data.elements) {
    if (el.type === 'node') {
      const w = latLonToWorld(el.lat, el.lon);
      nodeMap.set(el.id, { id: el.id, x: w.x, y: w.y });
    }
  }

  const roads = [];
  const adj = new Map();
  const graphNodes = new Map();

  const ensureNode = (n) => {
    if (!graphNodes.has(n.id)) {
      graphNodes.set(n.id, n);
      adj.set(n.id, []);
    }
  };

  for (const el of data.elements) {
    if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
      const pts = [];
      for (let i = 0; i < el.nodes.length; i++) {
        const n = nodeMap.get(el.nodes[i]);
        if (!n) continue;
        pts.push(n);
        ensureNode(n);
        if (i > 0) {
          const prev = nodeMap.get(el.nodes[i - 1]);
          if (prev) {
            const dist = Math.hypot(n.x - prev.x, n.y - prev.y);
            adj.get(prev.id).push({ to: n.id, dist });
            adj.get(n.id).push({ to: prev.id, dist });
          }
        }
      }
      if (pts.length >= 2) {
        roads.push({
          points: pts,
          name: (el.tags && el.tags.name) || '',
          highway: (el.tags && el.tags.highway) || 'road'
        });
      }
    }
  }

  state.osm.roads = roads;
  state.osm.graph = { nodes: graphNodes, adj };
}

function buildFallbackStreetGrid() {
  const roads = [];
  const adj = new Map();
  const graphNodes = new Map();
  const cols = 9, rows = 7;
  const stepX = 115, stepY = 95;
  const cx = state.camera.x, cy = state.camera.y;

  const idOf = (c, r) => r * 100 + c;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = idOf(c, r);
      const jitterX = ((c * 17 + r * 31) % 19) - 9;
      const jitterY = ((c * 29 + r * 13) % 17) - 8;
      const node = {
        id,
        x: cx + (c - (cols - 1) / 2) * stepX + jitterX,
        y: cy + (r - (rows - 1) / 2) * stepY + jitterY
      };
      graphNodes.set(id, node);
      adj.set(id, []);
    }
  }

  const link = (aId, bId, name, highway) => {
    const a = graphNodes.get(aId), b = graphNodes.get(bId);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    adj.get(aId).push({ to: bId, dist });
    adj.get(bId).push({ to: aId, dist });
    roads.push({ points: [a, b], name, highway });
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols) link(idOf(c, r), idOf(c + 1, r), `Ave ${r + 1}`, r === 3 ? 'primary' : 'secondary');
      if (r + 1 < rows) link(idOf(c, r), idOf(c, r + 1), `St ${c + 1}`, c === 4 ? 'primary' : 'secondary');
    }
  }
  // Diagonal boulevard
  for (let i = 0; i < Math.min(cols, rows) - 1; i++) {
    link(idOf(i, i), idOf(i + 1, i + 1), 'Grand Blvd', 'primary');
  }

  state.osm.roads = roads;
  state.osm.graph = { nodes: graphNodes, adj };
}

export function findNearestRoadNode(wx, wy, maxDist = 70) {
  const g = state.osm.graph;
  if (!g || !g.nodes.size) return null;
  let best = null, bestD = maxDist;
  for (const n of g.nodes.values()) {
    const d = Math.hypot(n.x - wx, n.y - wy);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export function shortestRoadPath(startId, endId, bannedEdges = new Set()) {
  const g = state.osm.graph;
  if (!g || !g.nodes.has(startId) || !g.nodes.has(endId)) return null;

  const dist = new Map();
  const prev = new Map();
  const visited = new Set();
  const pq = [{ id: startId, d: 0 }];
  dist.set(startId, 0);

  while (pq.length) {
    pq.sort((a, b) => a.d - b.d);
    const { id } = pq.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    if (id === endId) break;

    const neighbors = g.adj.get(id) || [];
    for (const edge of neighbors) {
      const eKey = id < edge.to ? `${id}-${edge.to}` : `${edge.to}-${id}`;
      if (bannedEdges.has(eKey)) continue;
      const nd = dist.get(id) + edge.dist;
      if (nd < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, nd);
        prev.set(edge.to, id);
        pq.push({ id: edge.to, d: nd });
      }
    }
  }

  if (!prev.has(endId) && startId !== endId) return null;
  const path = [];
  let cur = endId;
  while (cur !== undefined) {
    path.push(g.nodes.get(cur));
    cur = prev.get(cur);
  }
  path.reverse();
  return path;
}

export function simplifyStreetNodes(pts, minSpacing = 28) {
  if (pts.length <= 4) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minSpacing) {
      out.push(curr);
    }
  }
  return out;
}

export function generateOsmStreetLoop() {
  const g = state.osm.graph;
  if (!g || g.nodes.size < 10) {
    showToast('Fetch OSM roads first');
    return null;
  }

  const allNodes = Array.from(g.nodes.values());
  // Pick 4 well-separated anchor nodes around the center
  const cx = state.camera.x, cy = state.camera.y;
  const targetR = 230;
  const anchors = [];
  const angles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

  for (const ang of angles) {
    const tx = cx + Math.cos(ang) * targetR;
    const ty = cy + Math.sin(ang) * targetR;
    let best = null, bestD = Infinity;
    for (const n of allNodes) {
      if ((g.adj.get(n.id) || []).length < 2) continue;
      const d = Math.hypot(n.x - tx, n.y - ty);
      if (d < bestD) { bestD = d; best = n; }
    }
    if (best && !anchors.some(a => a.id === best.id)) anchors.push(best);
  }

  if (anchors.length < 3) return null;

  const banned = new Set();
  const fullLoop = [];

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    let seg = shortestRoadPath(a.id, b.id, banned);
    if (!seg) seg = shortestRoadPath(a.id, b.id, new Set());
    if (!seg || seg.length < 2) continue;

    for (let k = 0; k < seg.length - 1; k++) {
      const u = seg[k].id, v = seg[k + 1].id;
      banned.add(u < v ? `${u}-${v}` : `${v}-${u}`);
      fullLoop.push(seg[k]);
    }
  }

  const simplified = simplifyStreetNodes(fullLoop, 32);
  if (simplified.length < 4) return null;

  return simplified.map((p, i) => ({
    x: p.x,
    y: p.y,
    w: 12,
    label: i === 0 ? 'Start/Finish' : '',
    mode: 'street',
    drs: false
  }));
}
