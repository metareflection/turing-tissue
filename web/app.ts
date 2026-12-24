// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Interactive Biocomputational Observatory & Surgical Canvas
//
// Directly drives `TissueEngine` (which runs our Dafny-verified kernel from
// `src/core/tissueKernel.ts`) and renders live bioluminescent organs,
// morphogen contour fields, signal wavefronts, and Lyapunov convergence proofs.
// ═══════════════════════════════════════════════════════════════════════════

import {
  compileTissueDSL,
  PRESET_PROGRAMS,
  type CompiledProgram,
} from '/src/compiler/dsl.ts';
import {
  TissueEngine,
  type OrganismReport,
  type TissueMetrics,
} from '/src/sim/tissueEngine.ts';

type LensMode = 'anatomy' | 'morphogen' | 'wave' | 'lyapunov';
type ToolMode = 'scalpel' | 'punch' | 'chaos' | 'graft' | 'inspect';

const GRID_W = 48;
const GRID_H = 30;

// ── Instantiate Engine & Warm-Boot ─────────────────────────────────────────
const initialProg = compileTissueDSL(PRESET_PROGRAMS[0].source, PRESET_PROGRAMS[0]);
const engine = new TissueEngine(GRID_W, GRID_H, initialProg);
// Warm boot 95 ticks so the user immediately sees a glowing converged living computer!
engine.stepMany(95);

// ── UI State ───────────────────────────────────────────────────────────────
let activePresetId = PRESET_PROGRAMS[0].id;
let lens: LensMode = 'anatomy';
let tool: ToolMode = 'scalpel';
let inspectedChannel = initialProg.outputIds[0] ?? 0;
let selectedOrganismId: number | null = null;
let pinnedCellIdx: number | null = null;
let hoveredCellIdx: number | null = null;

let playing = true;
let stepsPerFrame = 2;
let radiationLevelIdx = 0; // 0 = 0%, 1 = 1.5%, 2 = 4%
const RADIATION_LEVELS = [0, 0.015, 0.04];

// Pointer interaction state
let pointerDown = false;
let pointerGridX = -1;
let pointerGridY = -1;
let prevPointerGridX = -1;
let prevPointerGridY = -1;

// Convergence sparkline history (0..1 signal convergence)
const sparkHistory: number[] = new Array(80).fill(1);
let animPhase = 0;

// ── DOM References ─────────────────────────────────────────────────────────
const canvas = document.getElementById('tissue-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const canvasFrame = document.getElementById('canvas-frame') as HTMLDivElement;
const sparkCanvas = document.getElementById('spark-canvas') as HTMLCanvasElement;
const sparkCtx = sparkCanvas.getContext('2d')!;

const healthPill = document.getElementById('health-pill')!;
const tickCountEl = document.getElementById('tick-count')!;
const mOrganismsEl = document.getElementById('m-organisms')!;
const mCellsEl = document.getElementById('m-cells')!;
const mGhostsEl = document.getElementById('m-ghosts')!;
const mGhostDistEl = document.getElementById('m-ghost-dist')!;
const mPoleEl = document.getElementById('m-pole')!;
const mSignalEl = document.getElementById('m-signal')!;
const orgSummaryBadge = document.getElementById('org-summary-badge')!;
const organismsListEl = document.getElementById('organisms-list')!;
const presetListEl = document.getElementById('preset-list')!;
const inputsHeaderEl = document.getElementById('inputs-header')!;
const clearTwinBtn = document.getElementById('btn-clear-twin-select')!;
const inputsGridEl = document.getElementById('inputs-grid')!;
const dslEditor = document.getElementById('dsl-editor') as HTMLTextAreaElement;
const dslStatus = document.getElementById('dsl-status')!;
const channelBar = document.getElementById('channel-bar')!;
const channelPillsEl = document.getElementById('channel-pills')!;
const canvasHintEl = document.getElementById('canvas-hint')!;
const probeCoordEl = document.getElementById('probe-coord')!;
const probeBodyEl = document.getElementById('cell-probe-body')!;

const thmGhostBadge = document.getElementById('thm-ghost-badge')!;
const thmBisectBadge = document.getElementById('thm-bisect-badge')!;
const thmSignalBadge = document.getElementById('thm-signal-badge')!;

// ── Canvas Layout Geometry ─────────────────────────────────────────────────
let cellSize = 18;
let originX = 0;
let originY = 0;
let viewW = 800;
let viewH = 500;

function resizeCanvas(): void {
  const rect = canvasFrame.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = Math.max(320, Math.floor(rect.width));
  viewH = Math.max(240, Math.floor(rect.height));
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const padX = 28;
  const padTop = 32;
  const padBottom = 42;
  cellSize = Math.min((viewW - padX * 2) / GRID_W, (viewH - padTop - padBottom) / GRID_H);
  originX = (viewW - cellSize * GRID_W) / 2;
  originY = padTop + (viewH - padTop - padBottom - cellSize * GRID_H) / 2;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function clientToGrid(clientX: number, clientY: number): { gx: number; gy: number; inBounds: boolean } {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const gx = Math.floor((x - originX) / cellSize);
  const gy = Math.floor((y - originY) / cellSize);
  return {
    gx,
    gy,
    inBounds: gx >= 0 && gx < GRID_W && gy >= 0 && gy < GRID_H,
  };
}

// ── Surgical Pointer Tools ─────────────────────────────────────────────────
function applyToolAlongSegment(x0: number, y0: number, x1: number, y1: number): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const gx = x0 + (x1 - x0) * t;
    const gy = y0 + (y1 - y0) * t;
    if (tool === 'scalpel') {
      engine.exciseCircle(gx, gy, 1.35);
    } else if (tool === 'punch') {
      engine.exciseCircle(gx, gy, 3.6);
    } else if (tool === 'chaos') {
      engine.scrambleCircle(gx, gy, 4.2);
    } else if (tool === 'graft') {
      engine.graftCircle(gx, gy, 2.2);
    }
  }
  engine.lastMetrics = engine.computeMetrics();
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const { gx, gy, inBounds } = clientToGrid(e.clientX, e.clientY);
  pointerGridX = gx;
  pointerGridY = gy;
  prevPointerGridX = gx;
  prevPointerGridY = gy;

  if (!inBounds) return;
  const idx = gy * GRID_W + gx;

  if (tool === 'inspect') {
    pinnedCellIdx = idx;
    // Also select the clicked organism for per-twin input editing!
    const orgIdx = engine.cellOrganismIdx[idx];
    if (orgIdx >= 0 && engine.lastMetrics.organisms[orgIdx]) {
      selectedOrganismId = engine.lastMetrics.organisms[orgIdx].id;
      renderInputsPanel();
    }
    switchSidebarTab('cell');
    renderCellProbe();
    return;
  }

  pointerDown = true;
  applyToolAlongSegment(gx, gy, gx, gy);
});

canvas.addEventListener('pointermove', (e) => {
  const { gx, gy, inBounds } = clientToGrid(e.clientX, e.clientY);
  pointerGridX = gx;
  pointerGridY = gy;
  hoveredCellIdx = inBounds ? gy * GRID_W + gx : null;

  if (pointerDown && inBounds) {
    applyToolAlongSegment(prevPointerGridX, prevPointerGridY, gx, gy);
    prevPointerGridX = gx;
    prevPointerGridY = gy;
  }
  if (hoveredCellIdx !== null) {
    renderCellProbe();
  }
});

canvas.addEventListener('pointerup', () => {
  pointerDown = false;
});
canvas.addEventListener('pointerleave', () => {
  pointerDown = false;
  hoveredCellIdx = null;
});

// ── UI Wiring: Lenses, Tools, Surgical Presets, Tabs ───────────────────────
function setLens(nextLens: LensMode): void {
  lens = nextLens;
  document.querySelectorAll('.lens-btn').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.lens === lens);
  });
  channelBar.classList.toggle('hidden', lens !== 'wave');
  updateHint();
}

function setTool(nextTool: ToolMode): void {
  tool = nextTool;
  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.tool === tool);
  });
  canvas.style.cursor = tool === 'inspect' ? 'pointer' : 'crosshair';
  updateHint();
}

function updateHint(): void {
  const hints: Record<ToolMode, string> = {
    scalpel: 'Drag with <strong>Scalpel</strong> to slice tissue in half · Watch severed halves elect new Heads &amp; bud into Twin Computers',
    punch: 'Click with <strong>Punch</strong> to ablate holes · Watch verified signal waves reroute around the scar',
    chaos: 'Paint with <strong>Chaos</strong> to inject fake Ghost Roots (dist=0) &amp; memory noise · Watch Theorem 1 flush them out',
    graft: 'Paint with <strong>Graft</strong> to grow live tissue or bridge two bisected twins back into a Chimera',
    inspect: 'Click any living organism with <strong>Probe</strong> to inspect its zero-GPS local registers &amp; set independent twin inputs',
  };
  canvasHintEl.innerHTML = hints[tool];
}

document.querySelectorAll('.lens-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setLens((btn as HTMLElement).dataset.lens as LensMode);
  });
});

document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setTool((btn as HTMLElement).dataset.tool as ToolMode);
  });
});

function switchSidebarTab(tabName: string): void {
  document.querySelectorAll('.side-tab').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-content').forEach((el) => {
    el.classList.toggle('active', el.id === `tab-${tabName}`);
  });
}

document.querySelectorAll('.side-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchSidebarTab((btn as HTMLElement).dataset.tab!);
  });
});

// Keyboard shortcuts (ignore when typing in DSL editor or number inputs)
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  if (e.key === '1') setLens('anatomy');
  else if (e.key === '2') setLens('morphogen');
  else if (e.key === '3') setLens('wave');
  else if (e.key === '4') setLens('lyapunov');
  else if (e.key.toLowerCase() === 'q') setTool('scalpel');
  else if (e.key.toLowerCase() === 'w') setTool('punch');
  else if (e.key.toLowerCase() === 'e') setTool('chaos');
  else if (e.key.toLowerCase() === 'r') setTool('graft');
  else if (e.key.toLowerCase() === 't') setTool('inspect');
  else if (e.key === ' ') {
    e.preventDefault();
    togglePlay();
  }
});

// Surgical preset buttons
document.getElementById('btn-bisect')!.addEventListener('click', () => {
  engine.bisectVertically();
  selectedOrganismId = null;
  renderInputsPanel();
});

document.getElementById('btn-hole')!.addEventListener('click', () => {
  engine.punchCenterHole();
});

document.getElementById('btn-nuke')!.addEventListener('click', () => {
  engine.nukeAllMemory();
});

document.getElementById('btn-reset')!.addEventListener('click', () => {
  engine.resetTissueShape('organic');
  engine.stepMany(85);
  selectedOrganismId = null;
  renderInputsPanel();
});

// Playback & bio toggles
const playPauseBtn = document.getElementById('btn-play-pause')!;
function togglePlay(): void {
  playing = !playing;
  playPauseBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
}
playPauseBtn.addEventListener('click', togglePlay);

document.getElementById('btn-step')!.addEventListener('click', () => {
  playing = false;
  playPauseBtn.textContent = '▶ Play';
  const m = engine.step();
  pushSpark(m.globalSignalConvergence);
  updateTelemetryDOM(m);
});

const speedSlider = document.getElementById('speed-slider') as HTMLInputElement;
const speedVal = document.getElementById('speed-val')!;
speedSlider.addEventListener('input', () => {
  stepsPerFrame = Number(speedSlider.value);
  speedVal.textContent = `${stepsPerFrame}×`;
});

const mitosisBtn = document.getElementById('btn-mitosis')!;
mitosisBtn.addEventListener('click', () => {
  engine.mitosisEnabled = !engine.mitosisEnabled;
  mitosisBtn.classList.toggle('active', engine.mitosisEnabled);
  mitosisBtn.textContent = `🧬 Mitosis: ${engine.mitosisEnabled ? 'ON' : 'OFF'}`;
});

const radBtn = document.getElementById('btn-radiation')!;
radBtn.addEventListener('click', () => {
  radiationLevelIdx = (radiationLevelIdx + 1) % RADIATION_LEVELS.length;
  engine.radiationRate = RADIATION_LEVELS[radiationLevelIdx];
  const pct = (engine.radiationRate * 100).toFixed(1).replace(/\.0$/, '');
  radBtn.classList.toggle('warn-active', engine.radiationRate > 0);
  radBtn.textContent = `☢ Radiation: ${pct}%`;
});

const byzBtn = document.getElementById('btn-byzantine')!;
byzBtn.addEventListener('click', () => {
  engine.byzantineFilter = !engine.byzantineFilter;
  byzBtn.classList.toggle('active', engine.byzantineFilter);
  byzBtn.textContent = `🛡 majority5: ${engine.byzantineFilter ? 'ON' : 'OFF'}`;
});

clearTwinBtn.addEventListener('click', () => {
  selectedOrganismId = null;
  renderInputsPanel();
});

// ── Program Loading & Live DSL Compilation ─────────────────────────────────
function loadCompiledProgram(prog: CompiledProgram, presetId: string): void {
  activePresetId = presetId;
  engine.loadProgram(prog, true);
  inspectedChannel = prog.outputIds[0] ?? 0;
  selectedOrganismId = null;
  dslEditor.value = prog.source.trim();
  dslStatus.className = 'dsl-status ok';
  dslStatus.textContent = `✓ Verified DAG (${prog.organs.length} organs, ${prog.numLayers} morphogenetic layers) hot-loaded in place.`;
  renderPresets();
  renderChannelPills();
  renderInputsPanel();
}

function renderPresets(): void {
  presetListEl.innerHTML = '';
  for (const preset of PRESET_PROGRAMS) {
    const btn = document.createElement('button');
    btn.className = `preset-btn ${activePresetId === preset.id ? 'active' : ''}`;
    btn.innerHTML = `<div class="preset-title">${preset.title}</div><div class="preset-sub">${preset.subtitle}</div>`;
    btn.addEventListener('click', () => {
      const compiled = compileTissueDSL(preset.source, preset);
      loadCompiledProgram(compiled, preset.id);
    });
    presetListEl.appendChild(btn);
  }
}

function renderChannelPills(): void {
  channelPillsEl.innerHTML = '';
  for (const org of engine.program.organs) {
    const btn = document.createElement('button');
    btn.className = `chan-pill ${inspectedChannel === org.id ? 'active' : ''}`;
    btn.textContent = `${org.name} (${org.opLabel})`;
    btn.addEventListener('click', () => {
      inspectedChannel = org.id;
      renderChannelPills();
    });
    channelPillsEl.appendChild(btn);
  }
}

function renderInputsPanel(): void {
  const prog = engine.program;
  const activeOrg =
    selectedOrganismId !== null
      ? engine.lastMetrics.organisms.find((o) => o.id === selectedOrganismId) ?? null
      : null;

  if (activeOrg) {
    inputsHeaderEl.textContent = `INPUTS · ${activeOrg.label.toUpperCase()} ONLY`;
    clearTwinBtn.classList.remove('hidden');
  } else {
    inputsHeaderEl.textContent = 'INPUT ORGANS (ALL ORGANISMS)';
    clearTwinBtn.classList.add('hidden');
  }

  inputsGridEl.innerHTML = '';
  for (const id of prog.inputIds) {
    const org = prog.organs[id];
    const currentVal = activeOrg
      ? (activeOrg.inputs[id] ?? org.defaultInput)
      : (engine.globalInputs[id] ?? org.defaultInput);

    const box = document.createElement('div');
    box.className = 'input-box';
    box.innerHTML = `
      <div class="input-box-head">
        <span>${org.name}</span>
        <span>organ #${id}</span>
      </div>
    `;
    const input = document.createElement('input');
    input.type = 'number';
    input.value = String(currentVal);
    input.addEventListener('input', () => {
      const parsed = parseInt(input.value, 10);
      if (Number.isNaN(parsed)) return;
      if (activeOrg) {
        engine.setOrganismInput(activeOrg.id, id, parsed);
      } else {
        engine.setGlobalInput(id, parsed);
      }
    });
    box.appendChild(input);
    inputsGridEl.appendChild(box);
  }
}

document.getElementById('btn-compile')!.addEventListener('click', () => {
  try {
    const compiled = compileTissueDSL(dslEditor.value, {
      id: 'custom',
      title: 'Custom Tissue Program',
    });
    loadCompiledProgram(compiled, 'custom');
  } catch (err) {
    dslStatus.className = 'dsl-status err';
    dslStatus.textContent = `✗ ${(err as Error).message}`;
  }
});

// Initialize sidebar controls
dslEditor.value = initialProg.source.trim();
renderPresets();
renderChannelPills();
renderInputsPanel();

// ── Telemetry & Sidebar DOM Updates ────────────────────────────────────────
function pushSpark(val: number): void {
  sparkHistory.push(val);
  if (sparkHistory.length > 80) sparkHistory.shift();
}

function drawSparkline(): void {
  const w = sparkCanvas.width;
  const h = sparkCanvas.height;
  sparkCtx.clearRect(0, 0, w, h);

  sparkCtx.strokeStyle = 'rgba(114, 155, 224, 0.18)';
  sparkCtx.lineWidth = 1;
  sparkCtx.beginPath();
  sparkCtx.moveTo(0, h - 2);
  sparkCtx.lineTo(w, h - 2);
  sparkCtx.stroke();

  const grad = sparkCtx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(52, 245, 167, 0.35)');
  grad.addColorStop(1, 'rgba(52, 245, 167, 0.0)');

  sparkCtx.beginPath();
  for (let i = 0; i < sparkHistory.length; i++) {
    const x = (i / (sparkHistory.length - 1)) * w;
    const y = h - 3 - sparkHistory[i] * (h - 6);
    if (i === 0) sparkCtx.moveTo(x, y);
    else sparkCtx.lineTo(x, y);
  }
  sparkCtx.strokeStyle = '#34f5a7';
  sparkCtx.lineWidth = 1.8;
  sparkCtx.stroke();

  sparkCtx.lineTo(w, h);
  sparkCtx.lineTo(0, h);
  sparkCtx.closePath();
  sparkCtx.fillStyle = grad;
  sparkCtx.fill();
}

let lastOrgSig = '';

function updateTelemetryDOM(m: TissueMetrics): void {
  tickCountEl.textContent = String(m.tick);
  mOrganismsEl.textContent = m.organismCount > 1 ? `${m.organismCount} Twins` : String(m.organismCount);
  mOrganismsEl.className = `metric-value ${m.organismCount > 1 ? 'warn' : 'ok'}`;
  mCellsEl.textContent = `${m.liveCells} / ${m.totalCells} live cells`;

  mGhostsEl.textContent = String(m.totalGhostCells);
  mGhostsEl.className = `metric-value ${m.totalGhostCells === 0 ? 'ok' : 'danger'}`;
  mGhostDistEl.textContent =
    m.totalGhostCells === 0
      ? 'All ghosts flushed (Φ = 0)'
      : `Lyapunov min_d = ${m.minGhostDist} / ${engine.horizon}`;

  const polePct = Math.round(m.globalPoleConvergence * 100);
  mPoleEl.textContent = `${polePct}%`;
  mPoleEl.className = `metric-value ${polePct === 100 ? 'ok' : 'warn'}`;

  const sigPct = Math.round(m.globalSignalConvergence * 100);
  mSignalEl.textContent = `${sigPct}%`;
  mSignalEl.className = `metric-value ${sigPct === 100 ? 'ok' : 'warn'}`;

  // Top health badge
  if (m.totalGhostCells > 0) {
    healthPill.className = 'health-pill ghost';
    healthPill.textContent = `👻 GHOST FLUSH d=${m.minGhostDist}/${engine.horizon}`;
  } else if (!m.allOrganismsHealthy || polePct < 100 || sigPct < 100) {
    healthPill.className = 'health-pill healing';
    healthPill.textContent = `⟳ HEALING (${sigPct}%)`;
  } else {
    healthPill.className = 'health-pill healthy';
    healthPill.textContent = m.organismCount > 1 ? `✓ ${m.organismCount} TWINS CONVERGED` : '✓ CONVERGED';
  }

  // Theorem live badges
  thmGhostBadge.textContent = m.totalGhostCells === 0 ? 'Φ = 0 FLUSHED' : `FLUSHING d=${m.minGhostDist}`;
  thmGhostBadge.className = `thm-state ${m.totalGhostCells === 0 ? 'ok' : 'active'}`;

  thmBisectBadge.textContent = m.organismCount > 1 ? `${m.organismCount} INDEPENDENT TWINS` : '1 INTACT BODY';
  thmBisectBadge.className = `thm-state ${m.organismCount > 1 ? 'active' : 'ok'}`;

  thmSignalBadge.textContent = m.allOrganismsHealthy ? 'EXACT MATCH' : `HEALING ${sigPct}%`;
  thmSignalBadge.className = `thm-state ${m.allOrganismsHealthy ? 'ok' : 'active'}`;

  // Living Organism output cards (update cleanly without killing clicks)
  orgSummaryBadge.textContent = m.organismCount === 1 ? '1 active' : `${m.organismCount} independent`;
  const sig = m.organisms
    .map(
      (o) =>
        `${o.id}:${o.cellCount}:${o.ghostRootCount}:${o.allOutputsMatch}:${engine.program.outputIds
          .map((id) => `${o.organs[id]?.consensusVal}/${o.organs[id]?.expectedVal}`)
          .join(',')}:${selectedOrganismId === o.id}`,
    )
    .join('|');

  if (sig !== lastOrgSig) {
    lastOrgSig = sig;
    renderOrganismCards(m.organisms);
  }

  drawSparkline();
}

function renderOrganismCards(organisms: OrganismReport[]): void {
  organismsListEl.innerHTML = '';
  if (organisms.length === 0) {
    organismsListEl.innerHTML = '<div class="empty-probe">All tissue excised. Click ↺ Reset or paint cells with ✚ Graft!</div>';
    return;
  }

  for (const org of organisms) {
    const card = document.createElement('div');
    card.className = `org-card ${selectedOrganismId === org.id ? 'selected' : ''}`;
    card.title = 'Click to override inputs specifically for this organism';

    const statusIcon = org.ghostRootCount > 0 ? '👻' : org.allOutputsMatch ? '✓' : '⟳';
    const outputsHtml = engine.program.outputIds
      .map((outId) => {
        const rep = org.organs[outId];
        if (!rep) return '';
        const valText = rep.consensusVal === null ? '—' : String(rep.consensusVal);
        const cls = rep.matched ? 'out-chip' : 'out-chip mismatch';
        const suffix = rep.matched ? '' : ` (→${rep.expectedVal})`;
        return `<span class="${cls}">${rep.name} = ${valText}${suffix}</span>`;
      })
      .join('');

    card.innerHTML = `
      <div class="org-card-top">
        <span class="org-name">${statusIcon} ${org.label}</span>
        <span class="org-meta">${org.cellCount} cells · diam ${org.diameter}</span>
      </div>
      <div class="org-outputs">${outputsHtml}</div>
    `;

    card.addEventListener('click', () => {
      selectedOrganismId = selectedOrganismId === org.id ? null : org.id;
      lastOrgSig = '';
      renderOrganismCards(engine.lastMetrics.organisms);
      renderInputsPanel();
      switchSidebarTab('compiler');
    });

    organismsListEl.appendChild(card);
  }
}

function renderCellProbe(): void {
  const idx = hoveredCellIdx ?? pinnedCellIdx;
  if (idx === null || idx < 0 || idx >= engine.size) return;
  const x = idx % GRID_W;
  const y = Math.floor(idx / GRID_W);
  probeCoordEl.textContent = `grid (${x}, ${y}) · idx ${idx}`;

  if (!engine.alive[idx]) {
    probeBodyEl.innerHTML = `<div class="empty-probe"><strong>Excised Void / Scar</strong> — dead cell; live neighbors ignore it, forcing morphogen gradients &amp; signal waves to route around this boundary.</div>`;
    return;
  }

  const orgId = engine.organs[idx];
  const orgName = orgId >= 0 ? `${engine.program.organs[orgId].name} (${engine.program.organs[orgId].opLabel})` : 'Conductive Cytoplasm';
  const orgIdx = engine.cellOrganismIdx[idx];
  const organismLabel = orgIdx >= 0 ? engine.lastMetrics.organisms[orgIdx]?.label ?? '—' : '—';

  const channelsHtml = engine.program.organs
    .map((o) => {
      const v = engine.signals[o.id].vals[idx];
      const h = engine.signals[o.id].hops[idx];
      const tag = orgId === o.id ? 'SRC hop=0' : `hop=${h}`;
      return `<div class="probe-chan-row"><span>${o.name} (${o.opLabel})</span><span>val=<strong>${v}</strong> · ${tag}</span></div>`;
    })
    .join('');

  probeBodyEl.innerHTML = `
    <div class="probe-kv-grid">
      <div class="probe-kv"><span class="k">ORGANISM</span><span class="v">${organismLabel}</span></div>
      <div class="probe-kv"><span class="k">FATE / ORGAN</span><span class="v">${orgName}</span></div>
      <div class="probe-kv"><span class="k">MORPHOGEN (u, v)</span><span class="v">(${engine.uCoord[idx]}, ${engine.vCoord[idx]})</span></div>
      <div class="probe-kv"><span class="k">SPAN WAVE (AP, DV)</span><span class="v">(${engine.spanAP.vals[idx]}, ${engine.spanDV.vals[idx]})</span></div>
      <div class="probe-kv"><span class="k">HEAD POLE (dH)</span><span class="v">d=${engine.headPole.dists[idx]} · r=${engine.headPole.roots[idx]}</span></div>
      <div class="probe-kv"><span class="k">TAIL POLE (dT)</span><span class="v">d=${engine.tailPole.dists[idx]} · r=${engine.tailPole.roots[idx]}</span></div>
      <div class="probe-kv"><span class="k">DORSAL POLE (dD)</span><span class="v">d=${engine.dorsalPole.dists[idx]}</span></div>
      <div class="probe-kv"><span class="k">VENTRAL POLE (dV)</span><span class="v">d=${engine.ventralPole.dists[idx]}</span></div>
    </div>
    <div class="panel-header" style="margin-top:4px;"><span>SIGNAL WAVE CHANNELS AT THIS CELL</span></div>
    <div class="probe-channels">${channelsHtml}</div>
  `;
}

// ── Bioluminescent Microscopy Canvas Renderer ──────────────────────────────
function drawRoundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

function renderCanvas(m: TissueMetrics): void {
  ctx.clearRect(0, 0, viewW, viewH);

  // Subtle calibrated dark-field microscopy grid
  ctx.strokeStyle = 'rgba(84, 130, 210, 0.06)';
  ctx.lineWidth = 1;
  const gridStep = cellSize * 4;
  ctx.beginPath();
  for (let x = originX; x <= originX + GRID_W * cellSize + 0.5; x += gridStep) {
    ctx.moveTo(x, originY);
    ctx.lineTo(x, originY + GRID_H * cellSize);
  }
  for (let y = originY; y <= originY + GRID_H * cellSize + 0.5; y += gridStep) {
    ctx.moveTo(originX, y);
    ctx.lineTo(originX + GRID_W * cellSize, y);
  }
  ctx.stroke();

  const pad = Math.max(1.0, cellSize * 0.08);
  const inner = Math.max(2, cellSize - pad * 2);
  const rad = Math.min(5, inner * 0.28);

  const inspectedOutId = Math.min(inspectedChannel, engine.program.organs.length - 1);
  const primaryOutId = engine.program.outputIds[0] ?? 0;

  // Draw all cells
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x;
      const px = originX + x * cellSize + pad;
      const py = originY + y * cellSize + pad;

      if (!engine.alive[i]) {
        // Subtle excised void indicator if adjacent to a live wound edge
        const nearLive =
          (engine.n0[i] >= 0 && engine.alive[engine.n0[i]]) ||
          (engine.n1[i] >= 0 && engine.alive[engine.n1[i]]) ||
          (engine.n2[i] >= 0 && engine.alive[engine.n2[i]]) ||
          (engine.n3[i] >= 0 && engine.alive[engine.n3[i]]);
        if (nearLive) {
          ctx.fillStyle = 'rgba(255, 77, 125, 0.06)';
          drawRoundedRect(ctx, px, py, inner, inner, rad);
          ctx.fill();
        }
        continue;
      }

      const orgId = engine.organs[i];
      const faultFlash = engine.cellFaultFlash[i];
      const regrowFlash = engine.cellRegrowFlash[i];
      let fill = '#132138';
      let stroke: string | null = null;

      if (lens === 'anatomy') {
        if (orgId >= 0) {
          const organ = engine.program.organs[orgId];
          const sigHop = engine.signals[orgId]?.hops[i] ?? 0;
          const pulse = 0.5 + 0.5 * Math.sin(animPhase * 2.2 - organ.layer * 1.1 - x * 0.14);
          const light = organ.isOutput ? 36 + pulse * 10 : 28 + pulse * 8;
          const sat = organ.isOutput ? 86 : 74;
          fill = `hsl(${organ.hue}, ${sat}%, ${light}%)`;
          if (sigHop === 0) {
            stroke = `hsla(${organ.hue}, 95%, 68%, 0.32)`;
          }
        } else {
          // Living conductive cytoplasm with animated signal wave pulses traveling along output hop contours!
          const hop = engine.signals[primaryOutId]?.hops[i] ?? engine.horizon;
          const wave = Math.sin(hop * 0.65 - animPhase * 3.8);
          const glow = wave > 0.65 ? (wave - 0.65) * 32 : 0;
          fill = `hsl(214, 42%, ${13 + glow}%)`;
        }

        // Highlight wound-adjacent live membrane cells
        const isEdge =
          (engine.n0[i] >= 0 && !engine.alive[engine.n0[i]]) ||
          (engine.n1[i] >= 0 && !engine.alive[engine.n1[i]]) ||
          (engine.n2[i] >= 0 && !engine.alive[engine.n2[i]]) ||
          (engine.n3[i] >= 0 && !engine.alive[engine.n3[i]]);
        if (isEdge) {
          stroke = 'rgba(56, 232, 255, 0.52)';
        }
      } else if (lens === 'morphogen') {
        const u = engine.uCoord[i] / 1000;
        const v = engine.vCoord[i] / 1000;
        const hue = 185 + u * 140; // Cyan (Head) -> Violet/Magenta (Tail)
        const isoU = Math.abs((u * 10) % 1 - 0.5) < 0.07 ? 14 : 0;
        const isoV = Math.abs((v * 6) % 1 - 0.5) < 0.06 ? 8 : 0;
        fill = `hsl(${hue}, 78%, ${24 + v * 14 + isoU + isoV}%)`;
      } else if (lens === 'wave') {
        const ch = engine.signals[inspectedOutId];
        const hop = ch ? ch.hops[i] : engine.horizon;
        const val = ch ? ch.vals[i] : 0;
        const orgIdx = engine.cellOrganismIdx[i];
        const specVal = orgIdx >= 0 ? m.organisms[orgIdx]?.specVals[inspectedOutId] : undefined;
        const isMismatch = specVal !== undefined && val !== specVal;

        if (orgId === inspectedOutId) {
          fill = isMismatch ? '#ff4d7d' : '#34f5a7';
          stroke = '#ffffffaa';
        } else if (isMismatch) {
          fill = `hsl(344, 88%, ${Math.max(24, 52 - hop * 0.9)}%)`;
        } else if (hop < engine.horizon) {
          const ripple = 0.5 + 0.5 * Math.sin(hop * 0.85 - animPhase * 4.2);
          const lum = Math.max(14, 46 - hop * 0.85 + ripple * 10);
          fill = `hsl(192, 85%, ${lum}%)`;
        } else {
          fill = '#181428';
        }
      } else {
        // Lyapunov Proof Lens: formal verification X-ray
        const orgIdx = engine.cellOrganismIdx[i];
        const orgRep = orgIdx >= 0 ? m.organisms[orgIdx] : null;
        const hasPoleErr = engine.cellPoleError[i] === 1;
        const hasSigErr = engine.cellSignalError[i] === 1;
        const isGhost =
          orgRep !== null &&
          (engine.headPole.roots[i] > engine.headPole.bioIds[orgRep.headCell] ||
            engine.tailPole.roots[i] > engine.tailPole.bioIds[orgRep.tailCell]);

        if (isGhost) {
          fill = '#ff3366';
          stroke = '#ffd0dc';
        } else if (hasPoleErr) {
          fill = '#ff9f1c';
        } else if (hasSigErr) {
          fill = '#9b5de5';
        } else {
          fill = '#0f3d2e';
          stroke = 'rgba(52, 245, 167, 0.22)';
        }
      }

      drawRoundedRect(ctx, px, py, inner, inner, rad);
      ctx.fillStyle = fill;
      ctx.fill();

      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Cosmetic fault or mitosis flash overlay
      if (faultFlash > 0.05) {
        ctx.fillStyle = `rgba(255, 65, 115, ${faultFlash * 0.72})`;
        drawRoundedRect(ctx, px, py, inner, inner, rad);
        ctx.fill();
      } else if (regrowFlash > 0.05) {
        ctx.fillStyle = `rgba(52, 245, 167, ${regrowFlash * 0.65})`;
        drawRoundedRect(ctx, px, py, inner, inner, rad);
        ctx.fill();
      }
    }
  }

  // Draw DAG signal flow connections + floating organ badges per living organism!
  for (const org of m.organisms) {
    // 1. Subtle glowing dataflow arcs between upstream and downstream organs (Anatomy lens)
    if (lens === 'anatomy' && org.cellCount >= 12) {
      ctx.save();
      for (const o of engine.program.organs) {
        if (o.op <= 1) continue;
        const dst = org.organs[o.id];
        if (!dst || dst.cellCount === 0) continue;
        const deps = o.in1 === o.in2 ? [o.in1] : [o.in1, o.in2];
        for (const depId of deps) {
          const src = org.organs[depId];
          if (!src || src.cellCount === 0) continue;
          const x1 = originX + (src.centroidX + 0.5) * cellSize;
          const y1 = originY + (src.centroidY + 0.5) * cellSize;
          const x2 = originX + (dst.centroidX + 0.5) * cellSize;
          const y2 = originY + (dst.centroidY + 0.5) * cellSize;

          ctx.beginPath();
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2 - 8;
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(mx, my, x2, y2);
          ctx.strokeStyle = dst.matched
            ? 'rgba(210, 245, 255, 0.22)'
            : 'rgba(255, 190, 70, 0.32)';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Traveling bioelectric impulse bead along the quadratic curve
          const t = (animPhase * 0.55 + o.id * 0.19) % 1;
          const bx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
          const by = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
          ctx.beginPath();
          ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = dst.matched ? '#7ef9ff' : '#ffbe46';
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 2. Highlight Organizing Poles (Head, Tail, Dorsal, Ventral)
    const poles: Array<{ cell: number; tag: string; color: string }> = [
      { cell: org.headCell, tag: 'H', color: '#38e8ff' },
      { cell: org.tailCell, tag: 'T', color: '#ff66b2' },
      { cell: org.dorsalCell, tag: 'D', color: '#34f5a7' },
      { cell: org.ventralCell, tag: 'V', color: '#ffbe46' },
    ];
    for (const p of poles) {
      const px = originX + ((p.cell % GRID_W) + 0.5) * cellSize;
      const py = originY + (Math.floor(p.cell / GRID_W) + 0.5) * cellSize;
      const ringR = cellSize * (0.58 + 0.14 * Math.sin(animPhase * 3));
      ctx.beginPath();
      ctx.arc(px, py, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, Math.max(6, cellSize * 0.36), 0, Math.PI * 2);
      ctx.fillStyle = '#050810e6';
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.font = `800 ${Math.max(9, Math.floor(cellSize * 0.44))}px ${getComputedStyle(document.body).getPropertyValue('--font-mono')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.tag, px, py + 0.5);
    }

    // 3. Organ Centroid Badges (Anatomy & Wave lenses)
    if (lens === 'anatomy' || lens === 'wave') {
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const o of org.organs) {
        if (o.cellCount === 0) continue;
        if (lens === 'wave' && o.id !== inspectedOutId) continue;

        const cx = originX + (o.centroidX + 0.5) * cellSize;
        const cy = originY + (o.centroidY + 0.5) * cellSize;
        const valStr = o.consensusVal === null ? '?' : String(o.consensusVal);
        const label = `${o.name}=${valStr}`;
        const tw = ctx.measureText(label).width;
        const bw = tw + 12;
        const bh = 18;

        drawRoundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 5);
        ctx.fillStyle = o.isOutput
          ? 'rgba(5, 14, 24, 0.88)'
          : 'rgba(6, 11, 22, 0.78)';
        ctx.fill();
        ctx.strokeStyle = o.matched
          ? (o.isOutput ? '#34f5a7' : `hsla(${o.hue}, 90%, 66%, 0.7)`)
          : '#ffbe46';
        ctx.lineWidth = o.isOutput ? 1.5 : 1.0;
        ctx.stroke();

        ctx.fillStyle = o.matched ? (o.isOutput ? '#7dffc9' : '#eef7ff') : '#ffd782';
        ctx.fillText(label, cx, cy + 0.5);
      }
    }

    // 4. Twin Organism Header Banner (when bisected into multiple organisms!)
    if (m.organisms.length > 1) {
      const bx = originX + (org.centroidX + 0.5) * cellSize;
      const by = Math.max(15, originY - 14);
      const text = `${org.label} · ${org.allOutputsMatch ? '✓' : '⟳'}`;
      ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const bw = ctx.measureText(text).width + 16;
      drawRoundedRect(ctx, bx - bw / 2, by - 10, bw, 20, 9);
      ctx.fillStyle = selectedOrganismId === org.id ? 'rgba(56, 232, 255, 0.25)' : 'rgba(6, 12, 24, 0.86)';
      ctx.fill();
      ctx.strokeStyle = selectedOrganismId === org.id ? '#38e8ff' : 'rgba(114, 155, 224, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#e8f4ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx, by);
    }
  }

  // Draw live surgical brush cursor preview
  if (hoveredCellIdx !== null && pointerGridX >= 0 && pointerGridY >= 0) {
    const cx = originX + (pointerGridX + 0.5) * cellSize;
    const cy = originY + (pointerGridY + 0.5) * cellSize;
    const radiusMap: Record<ToolMode, number> = {
      scalpel: 1.35,
      punch: 3.6,
      chaos: 4.2,
      graft: 2.2,
      inspect: 0.7,
    };
    const colorMap: Record<ToolMode, string> = {
      scalpel: 'rgba(255, 77, 125, 0.85)',
      punch: 'rgba(255, 190, 70, 0.85)',
      chaos: 'rgba(182, 120, 255, 0.9)',
      graft: 'rgba(52, 245, 167, 0.9)',
      inspect: 'rgba(56, 232, 255, 0.95)',
    };
    ctx.beginPath();
    ctx.arc(cx, cy, radiusMap[tool] * cellSize, 0, Math.PI * 2);
    ctx.strokeStyle = colorMap[tool];
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// ── Main 60 FPS Animation Loop ─────────────────────────────────────────────
let frameCounter = 0;

function tickLoop(): void {
  animPhase += 0.04;
  frameCounter++;

  if (playing) {
    // Run `stepsPerFrame` cellular ticks every other animation frame (~30-120 cellular ticks/sec)
    if (frameCounter % 2 === 0) {
      let m = engine.lastMetrics;
      for (let s = 0; s < stepsPerFrame; s++) {
        m = engine.step();
      }
      pushSpark(m.globalSignalConvergence);
      updateTelemetryDOM(m);
      if (hoveredCellIdx !== null || pinnedCellIdx !== null) {
        renderCellProbe();
      }
    }
  } else if (frameCounter % 10 === 0) {
    updateTelemetryDOM(engine.lastMetrics);
  }

  renderCanvas(engine.lastMetrics);
  requestAnimationFrame(tickLoop);
}

// Initial render
updateTelemetryDOM(engine.lastMetrics);
requestAnimationFrame(tickLoop);
