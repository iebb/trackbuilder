import { state, pushHistory, showToast } from '../engine/state.js';
import { CORNER_LIBRARY } from '../data/corners.js';
import { CIRCUIT_PRESETS } from '../data/circuits.js';
import { rebuildSpline, autoDetectDrsZones, lockLongStraights } from '../engine/spline.js';
import { generateFantasyTrack } from '../engine/generator.js';
import {
  OSM_CITY_PRESETS,
  setOsmLocation,
  searchCityOsm,
  fetchOsmRoads,
  generateOsmStreetLoop,
  simplifyStreetNodes
} from '../engine/osm.js';
import { initRaceCars } from '../engine/physics.js';

function buildCornerSVG(corner) {
  const pts = [[0, 0], ...corner.pts.map(p => [p[0], p[1] * (state.flipCorner ? -1 : 1)]), [1, 0]];
  const w = 66, h = 36, pad = 6;
  let minY = -0.38, maxY = 0.38;
  for (const [, v] of pts) {
    if (v < minY) minY = v;
    if (v > maxY) maxY = v;
  }
  const mapX = u => pad + u * (w - pad * 2);
  const mapY = v => h / 2 + (v / Math.max(0.42, Math.max(Math.abs(minY), Math.abs(maxY)))) * (h / 2 - pad);

  let d = `M ${mapX(pts[0][0]).toFixed(1)} ${mapY(pts[0][1]).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1], curr = pts[i];
    const mx = (mapX(prev[0]) + mapX(curr[0])) / 2;
    const my = (mapY(prev[1]) + mapY(curr[1])) / 2;
    d += ` Q ${mapX(prev[0]).toFixed(1)} ${mapY(prev[1]).toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${mapX(last[0]).toFixed(1)} ${mapY(last[1]).toFixed(1)}`;

  return `<svg class="lib-svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <path d="${d}" fill="none" stroke="var(--primary)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`;
}

function buildCircuitSVG(preset) {
  const pts = preset.nodes;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const w = 64, h = 42, pad = 6;
  const scale = Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxY - minY));
  const ox = w / 2 - ((minX + maxX) / 2) * scale;
  const oy = h / 2 - ((minY + maxY) / 2) * scale;
  const pathPts = pts.map(p => `${(ox + p.x * scale).toFixed(1)},${(oy + p.y * scale).toFixed(1)}`).join(' ');
  return `<svg class="lib-svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <polygon points="${pathPts}" fill="none" stroke="var(--text)" stroke-width="2" stroke-linejoin="round" opacity="0.85" />
  </svg>`;
}

export function updateNodeInspector() {
  const idx = state.selectedNode;
  const body = document.getElementById('node-inspector-body');
  const idxEl = document.getElementById('selected-node-idx');
  if (!body || !idxEl) return;

  if (idx < 0 || idx >= state.nodes.length) {
    idxEl.textContent = 'None';
    body.classList.add('inspector-disabled');
    document.getElementById('inp-node-label').value = '';
    return;
  }

  const n = state.nodes[idx];
  idxEl.textContent = `Node #${idx + 1}`;
  body.classList.remove('inspector-disabled');
  document.getElementById('inp-node-label').value = n.label || '';
  document.getElementById('inp-node-width').value = n.w || 6;
  document.getElementById('inp-node-width-val').textContent = (n.w || 6) + 'px';
  document.getElementById('inp-seg-drs').checked = Boolean(n.drs);

  const segMode = n.mode || 'spline';
  document.querySelectorAll('.seg-mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.segmode === segMode);
  });
}

export function updateSectorSliders() {
  const s1 = document.getElementById('inp-s1-split');
  const s2 = document.getElementById('inp-s2-split');
  if (s1) {
    s1.value = state.sectors[0];
    document.getElementById('inp-s1-val').textContent = Math.round(state.sectors[0] * 100) + '%';
  }
  if (s2) {
    s2.value = state.sectors[1];
    document.getElementById('inp-s2-val').textContent = Math.round(state.sectors[1] * 100) + '%';
  }
}

export function initSidebar(actions) {
  const closeMobile = () => {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
  };

  document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
    const sb = document.getElementById('sidebar');
    const opening = !sb.classList.contains('open');
    sb.classList.toggle('open', opening);
    document.getElementById('sidebar-backdrop').classList.toggle('hidden', !opening);
  });
  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobile);

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + tab));
    });
  });

  // 1. Corners Library
  const renderCorners = () => {
    const list = document.getElementById('corners-list');
    list.innerHTML = '';
    const filtered = CORNER_LIBRARY.filter(c => state.cornerFilter === 'all' || c.category === state.cornerFilter);
    for (const c of filtered) {
      const card = document.createElement('button');
      card.className = 'lib-card';
      card.innerHTML = `
        ${buildCornerSVG(c)}
        <div class="lib-card-body">
          <div class="lib-card-title">${c.name}</div>
          <div class="lib-card-sub">${c.circuit} &bull; ${c.badge}</div>
        </div>
        <span class="lib-card-action">+ Add</span>
      `;
      card.addEventListener('click', () => {
        if (state.mode !== 'build') actions.setMode('build');
        actions.insertFamousCorner(c);
        closeMobile();
      });
      list.appendChild(card);
    }
  };
  renderCorners();

  document.getElementById('btn-flip-corner').addEventListener('click', () => {
    state.flipCorner = !state.flipCorner;
    document.getElementById('flip-label').textContent = state.flipCorner ? 'Mirrored' : 'Normal';
    renderCorners();
  });
  document.getElementById('corner-scale').addEventListener('input', (e) => {
    state.cornerScale = parseFloat(e.target.value);
    document.getElementById('corner-scale-val').textContent = state.cornerScale.toFixed(1) + 'x';
  });
  document.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      state.cornerFilter = btn.dataset.filter;
      document.querySelectorAll('.filter-pill').forEach(b => b.classList.toggle('active', b.dataset.filter === state.cornerFilter));
      renderCorners();
    });
  });

  // 2. Circuits Presets (with search & category filters)
  let circuitFilter = 'all';
  let circuitQuery = '';
  const renderCircuits = () => {
    const tracksList = document.getElementById('tracks-list');
    tracksList.innerHTML = '';
    const q = circuitQuery.trim().toLowerCase();
    const filtered = CIRCUIT_PRESETS.filter(p => {
      if (circuitFilter === 'current' && p.category !== 'current') return false;
      if (circuitFilter === 'historical' && p.category !== 'historical') return false;
      if (circuitFilter === 'street' && !p.street) return false;
      if (q) {
        const hay = `${p.name} ${p.country} ${p.location || ''} ${p.seasons || ''} ${p.subtitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    for (const p of filtered) {
      const card = document.createElement('button');
      card.className = 'lib-card';
      card.innerHTML = `
        ${buildCircuitSVG(p)}
        <div class="lib-card-body">
          <div class="lib-card-title">${p.name}</div>
          <div class="lib-card-sub">${p.country} &bull; ${p.subtitle}</div>
        </div>
      `;
      card.addEventListener('click', () => {
        actions.loadCircuit(p);
        closeMobile();
      });
      tracksList.appendChild(card);
    }
    if (!filtered.length) {
      tracksList.innerHTML = '<div class="status-box">No circuits match your filter.</div>';
    }
  };
  renderCircuits();

  document.getElementById('circuit-search')?.addEventListener('input', (e) => {
    circuitQuery = e.target.value;
    renderCircuits();
  });
  document.querySelectorAll('.circuit-filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      circuitFilter = btn.dataset.cfilter;
      document.querySelectorAll('.circuit-filter-pill').forEach(b => b.classList.toggle('active', b.dataset.cfilter === circuitFilter));
      renderCircuits();
    });
  });

  document.getElementById('btn-freehand-start').addEventListener('click', () => {
    actions.setMapLayer('none');
    actions.setMode('build');
    actions.setTool('draw');
    closeMobile();
    showToast('Sketch a closed loop on the canvas');
  });
  document.getElementById('btn-blank-oval').addEventListener('click', () => {
    actions.loadCircuit(CIRCUIT_PRESETS.find(c => c.id === 'oval'));
    closeMobile();
  });

  // 3. Fantasy Track Generator
  document.getElementById('gen-complexity').addEventListener('input', (e) => {
    document.getElementById('gen-complexity-val').textContent = e.target.value;
  });
  document.getElementById('gen-straights').addEventListener('input', (e) => {
    document.getElementById('gen-straights-val').textContent = e.target.value;
  });
  document.getElementById('gen-width').addEventListener('input', (e) => {
    document.getElementById('gen-width-val').textContent = e.target.value + 'px';
  });
  document.getElementById('btn-gen-random-seed').addEventListener('click', () => {
    document.getElementById('gen-seed').value = Math.random().toString(36).slice(2, 8).toUpperCase();
  });
  document.getElementById('btn-generate-track').addEventListener('click', () => {
    const track = generateFantasyTrack({
      style: document.getElementById('gen-style').value,
      complexity: parseInt(document.getElementById('gen-complexity').value, 10),
      straights: parseInt(document.getElementById('gen-straights').value, 10),
      width: parseInt(document.getElementById('gen-width').value, 10),
      seed: document.getElementById('gen-seed').value
    });
    actions.setMapLayer('none');
    actions.loadCircuit(track);
    closeMobile();
  });

  // 4. OpenStreetMap Street / Semi-Street Builder
  const cityWrap = document.getElementById('osm-city-presets');
  for (const city of OSM_CITY_PRESETS) {
    const chip = document.createElement('button');
    chip.className = 'city-chip';
    chip.textContent = city.name;
    chip.addEventListener('click', () => {
      setOsmLocation(city.lat, city.lon, city.name);
      showToast(`Map centered on ${city.name}`);
    });
    cityWrap.appendChild(chip);
  }

  document.getElementById('opt-osm-backdrop').addEventListener('change', (e) => {
    state.osm.enabled = e.target.checked;
    if (e.target.checked && state.osm.layer === 'none') {
      actions.setMapLayer('satellite');
    } else {
      actions.syncMapLayerUI();
    }
  });
  document.getElementById('osm-layer-select').addEventListener('change', (e) => {
    actions.setMapLayer(e.target.value);
  });
  document.getElementById('osm-opacity').addEventListener('input', (e) => {
    state.osm.opacity = parseFloat(e.target.value);
    document.getElementById('osm-opacity-val').textContent = Math.round(state.osm.opacity * 100) + '%';
  });
  document.getElementById('opt-osm-snap').addEventListener('change', (e) => {
    state.osm.snapToRoad = e.target.checked;
  });

  document.getElementById('btn-osm-search').addEventListener('click', () => {
    searchCityOsm(document.getElementById('osm-search-input').value);
  });
  document.getElementById('osm-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchCityOsm(e.target.value);
  });

  document.getElementById('btn-osm-fetch-roads').addEventListener('click', () => {
    const size = actions.getCanvasSize();
    fetchOsmRoads(size.w, size.h);
  });

  document.getElementById('btn-osm-trace-mode').addEventListener('click', () => {
    state.osm.enabled = true;
    document.getElementById('opt-osm-backdrop').checked = true;
    state.osm.traceWaypoints = [];
    state.osm.tracePath = [];
    actions.setMode('build');
    actions.setTool('osm-trace');
    document.getElementById('btn-osm-close-loop').classList.remove('hidden');
    document.getElementById('btn-osm-clear-trace').classList.remove('hidden');
    closeMobile();
    showToast('Click points on the map to trace a street or semi-street circuit');
  });

  document.getElementById('btn-osm-close-loop').addEventListener('click', () => {
    const raw = state.osm.tracePath;
    if (raw.length < 4) {
      showToast('Click at least 4 points on the map first');
      return;
    }
    const simplified = simplifyStreetNodes(raw, 28);
    const nodes = simplified.map((p, i) => ({
      x: p.x,
      y: p.y,
      w: 6,
      label: i === 0 ? 'Start/Finish' : '',
      mode: p.mode || 'street',
      drs: false
    }));
    state.trackName = 'OSM Street Circuit';
    state.nodes = nodes;
    state.sectors = [0.33, 0.66];
    state.selectedNode = -1;
    state.osm.traceWaypoints = [];
    state.osm.tracePath = [];
    document.getElementById('btn-osm-close-loop').classList.add('hidden');
    document.getElementById('btn-osm-clear-trace').classList.add('hidden');
    autoDetectDrsZones();
    rebuildSpline();
    pushHistory();
    updateNodeInspector();
    actions.setTool('edit');
    showToast('Created OSM street circuit!');
  });

  document.getElementById('btn-osm-clear-trace').addEventListener('click', () => {
    state.osm.traceWaypoints = [];
    state.osm.tracePath = [];
    document.getElementById('btn-osm-close-loop').classList.add('hidden');
    document.getElementById('btn-osm-clear-trace').classList.add('hidden');
    actions.setTool('edit');
  });

  document.getElementById('btn-osm-auto-loop').addEventListener('click', async () => {
    if (!state.osm.graph) {
      const size = actions.getCanvasSize();
      await fetchOsmRoads(size.w, size.h);
    }
    const nodes = generateOsmStreetLoop();
    if (!nodes) {
      showToast('Could not find closed road loop here — try panning or zooming');
      return;
    }
    state.trackName = 'OSM Auto Street Circuit';
    state.nodes = nodes;
    state.sectors = [0.33, 0.66];
    state.selectedNode = -1;
    autoDetectDrsZones();
    rebuildSpline();
    actions.fitTrackToView();
    pushHistory();
    updateNodeInspector();
    closeMobile();
    showToast(`Built ${nodes.length}-node street loop from OSM roads`);
  });

  // 5. Studio Inspector, Sectors, DRS, Straight Modes, Overlays
  document.getElementById('inp-node-label').addEventListener('input', (e) => {
    if (state.selectedNode >= 0) state.nodes[state.selectedNode].label = e.target.value;
  });
  document.getElementById('inp-node-label').addEventListener('change', pushHistory);

  document.getElementById('inp-node-width').addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    document.getElementById('inp-node-width-val').textContent = val + 'px';
    if (state.selectedNode >= 0) {
      state.nodes[state.selectedNode].w = val;
      rebuildSpline();
    }
  });
  document.getElementById('inp-node-width').addEventListener('change', pushHistory);

  document.querySelectorAll('.seg-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (state.selectedNode < 0) return;
      state.nodes[state.selectedNode].mode = btn.dataset.segmode;
      rebuildSpline();
      pushHistory();
      updateNodeInspector();
      showToast(`Segment set to ${btn.dataset.segmode}`);
    });
  });

  document.getElementById('inp-seg-drs').addEventListener('change', (e) => {
    if (state.selectedNode < 0) return;
    state.nodes[state.selectedNode].drs = e.target.checked;
    rebuildSpline();
    pushHistory();
  });

  document.getElementById('btn-delete-node').addEventListener('click', () => {
    if (state.selectedNode >= 0 && state.nodes.length > 4) {
      state.nodes.splice(state.selectedNode, 1);
      state.selectedNode = -1;
      rebuildSpline();
      pushHistory();
      updateNodeInspector();
    }
  });

  document.getElementById('btn-set-sf').addEventListener('click', () => {
    if (state.selectedNode > 0) {
      state.nodes = state.nodes.slice(state.selectedNode).concat(state.nodes.slice(0, state.selectedNode));
      state.selectedNode = 0;
      rebuildSpline();
      pushHistory();
      updateNodeInspector();
      showToast('Moved Start/Finish line');
    }
  });

  // Sector split sliders
  document.getElementById('inp-s1-split').addEventListener('input', (e) => {
    const val = Math.min(state.sectors[1] - 0.1, parseFloat(e.target.value));
    state.sectors[0] = val;
    updateSectorSliders();
    rebuildSpline();
  });
  document.getElementById('inp-s2-split').addEventListener('input', (e) => {
    const val = Math.max(state.sectors[0] + 0.1, parseFloat(e.target.value));
    state.sectors[1] = val;
    updateSectorSliders();
    rebuildSpline();
  });

  document.getElementById('btn-auto-drs').addEventListener('click', () => {
    const count = autoDetectDrsZones();
    pushHistory();
    updateNodeInspector();
    showToast(`Configured ${count} DRS zone${count === 1 ? '' : 's'}`);
  });
  document.getElementById('btn-lock-straights').addEventListener('click', () => {
    const count = lockLongStraights();
    pushHistory();
    updateNodeInspector();
    showToast(`Locked ${count} straight section${count === 1 ? '' : 's'}`);
  });

  // Geometry modifiers
  document.getElementById('btn-smooth-track').addEventListener('click', actions.smoothTrack);
  document.getElementById('btn-reverse-track').addEventListener('click', actions.reverseTrack);
  document.getElementById('btn-mirror-track').addEventListener('click', actions.mirrorTrack);
  document.getElementById('btn-subdivide-track').addEventListener('click', actions.subdivideTrack);

  // Overlays
  const bindOpt = (id, key) => {
    document.getElementById(id).addEventListener('change', (e) => { state.options[key] = e.target.checked; });
  };
  bindOpt('opt-racing-line', 'racingLine');
  bindOpt('opt-sectors', 'sectors');
  bindOpt('opt-drs', 'drs');
  bindOpt('opt-labels', 'labels');
  bindOpt('opt-kerbs', 'kerbs');
  bindOpt('opt-handles', 'handles');

  document.getElementById('opt-ai-count').addEventListener('input', (e) => {
    state.options.aiCount = parseInt(e.target.value, 10);
    document.getElementById('opt-ai-count-val').textContent = state.options.aiCount + (state.options.aiCount === 1 ? ' car' : ' cars');
    if (state.mode !== 'build') initRaceCars();
  });

  // Export / Import JSON
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const data = JSON.stringify({ name: state.trackName, sectors: state.sectors, nodes: state.nodes }, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(data).then(() => showToast('Circuit JSON copied'));
    } else {
      document.getElementById('import-box').classList.remove('hidden');
      document.getElementById('import-textarea').value = data;
    }
  });
  document.getElementById('btn-import-json').addEventListener('click', () => {
    document.getElementById('import-box').classList.toggle('hidden');
  });
  document.getElementById('btn-apply-import').addEventListener('click', () => {
    try {
      const parsed = JSON.parse(document.getElementById('import-textarea').value);
      if (!Array.isArray(parsed.nodes) || parsed.nodes.length < 3) throw new Error('Invalid');
      actions.loadCircuit({
        name: parsed.name || 'Imported Circuit',
        sectors: parsed.sectors || [0.33, 0.66],
        nodes: parsed.nodes
      });
      document.getElementById('import-box').classList.add('hidden');
    } catch {
      showToast('Invalid Circuit Forge JSON');
    }
  });
}
