// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Living Self-Healing Cellular Simulation Engine
//
// Directly executes the Dafny-verified functions from `tissueKernel.ts`:
//   - `stepPoleGrid` (x4: Head, Tail, Dorsal, Ventral self-stabilizing poles)
//   - `morphCoord` & `classifyOrganCell` (scale-invariant French-Flag organs)
//   - `stepSignalGrid` (self-stabilizing shortest-path signal waves per channel)
//   - `majority5` (optional Byzantine radiation noise masking)
//   - `evalDAG` (ground-truth formal specification oracle per organism)
//
// Also computes live formal-verification telemetry:
//   - Connected organism segmentation (Planarian twin budding!)
//   - Exact Ghost-Root Lyapunov diagnostic (min distance & active ghost count)
//   - Exact morphogen tree & signal-wave convergence ratios
// ═══════════════════════════════════════════════════════════════════════════

import {
  classifyOrganCell,
  evalDAG,
  majority5,
  morphCoordDiff,
  stepPoleGrid,
  stepSignalGrid,
} from '../core/tissueKernel.ts';
import {
  type CompiledProgram,
  compileTissueDSL,
  PRESET_PROGRAMS,
} from '../compiler/dsl.ts';

export interface PoleChannel {
  bioIds: number[];
  roots: number[];
  dists: number[];
}

export interface SignalChannel {
  vals: number[];
  hops: number[];
}

export interface OrganTelemetry {
  id: number;
  name: string;
  opLabel: string;
  cellCount: number;
  consensusVal: number | null;
  expectedVal: number;
  matched: boolean;
  centroidX: number;
  centroidY: number;
  isOutput: boolean;
  isInput: boolean;
  hue: number;
}

export interface OrganismReport {
  id: number; // canonical head bioId
  label: string;
  cellCount: number;
  headCell: number;
  tailCell: number;
  dorsalCell: number;
  ventralCell: number;
  centroidX: number;
  centroidY: number;
  diameter: number;
  ghostRootCount: number;
  minGhostDist: number | null; // Lyapunov witness! Rises 1 -> 2 -> ... -> H -> null
  poleConvergedRatio: number; // 0..1
  signalConvergedRatio: number; // 0..1
  allOutputsMatch: boolean;
  inputs: Record<number, number>;
  organs: OrganTelemetry[];
  specVals: number[];
}

export interface TissueMetrics {
  tick: number;
  liveCells: number;
  totalCells: number;
  organismCount: number;
  totalGhostCells: number;
  minGhostDist: number | null;
  globalPoleConvergence: number;
  globalSignalConvergence: number;
  allOrganismsHealthy: boolean;
  organisms: OrganismReport[];
}

export class TissueEngine {
  readonly width: number;
  readonly height: number;
  readonly size: number;
  readonly horizon: number;

  // Topology neighbor tables (4-connected von Neumann grid; -1 = border)
  readonly n0: number[];
  readonly n1: number[];
  readonly n2: number[];
  readonly n3: number[];

  // Living tissue mask
  alive: boolean[];

  // 4 Verified Self-Stabilizing Morphogenetic Poles
  headPole: PoleChannel;
  tailPole: PoleChannel;
  dorsalPole: PoleChannel;
  ventralPole: PoleChannel;

  // 2 Verified Self-Stabilizing Pole-to-Pole Span Waves (for undistorted morphCoordDiff)
  spanAP: SignalChannel;
  spanDV: SignalChannel;

  // Derived morphogen coordinates (0..1000) and differentiated organ ID (-1 = cytoplasm)
  uCoord: number[];
  vCoord: number[];
  organs: number[];

  // Compiled program & per-organ signal wave channels
  program: CompiledProgram;
  signals: SignalChannel[];

  // Global inputs + optional per-organism input overrides (keyed by organism's true headBioId)
  globalInputs: Record<number, number> = {};
  organismInputOverrides: Map<number, Record<number, number>> = new Map();

  // Simulation modes
  tick = 0;
  byzantineFilter = true;
  radiationRate = 0; // 0..0.06 probability of random cell corruption per tick
  mitosisEnabled = false;
  mitosisInterval = 8;

  // Visual effect buffers (purely cosmetic, never alter verified kernel rules)
  cellFaultFlash: Float32Array;
  cellRegrowFlash: Float32Array;
  cellOrganismIdx: Int32Array;
  cellPoleError: Uint8Array;
  cellSignalError: Uint8Array;

  // Cached metrics & component map
  lastMetrics: TissueMetrics;

  // Deterministic PRNG for reproducible tests/radiation
  private rngState = 0x1337beef;

  constructor(width = 48, height = 30, initialProgram?: CompiledProgram) {
    this.width = width;
    this.height = height;
    this.size = width * height;
    // Horizon exceeds maximum wound-detour geodesic diameter on the sheet
    this.horizon = Math.max(width + height + 16, 96);

    this.n0 = new Array(this.size);
    this.n1 = new Array(this.size);
    this.n2 = new Array(this.size);
    this.n3 = new Array(this.size);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        this.n0[i] = y > 0 ? i - width : -1; // North
        this.n1[i] = y + 1 < height ? i + width : -1; // South
        this.n2[i] = x > 0 ? i - 1 : -1; // West
        this.n3[i] = x + 1 < width ? i + 1 : -1; // East
      }
    }

    this.alive = new Array(this.size).fill(true);
    this.uCoord = new Array(this.size).fill(0);
    this.vCoord = new Array(this.size).fill(0);
    this.organs = new Array(this.size).fill(-1);

    this.cellFaultFlash = new Float32Array(this.size);
    this.cellRegrowFlash = new Float32Array(this.size);
    this.cellOrganismIdx = new Int32Array(this.size).fill(-1);
    this.cellPoleError = new Uint8Array(this.size);
    this.cellSignalError = new Uint8Array(this.size);

    // Intrinsic immutable planar cell polarity potentials (unique per cell,
    // centered along the 4 anatomical edges so any cut fragment spontaneously
    // elects clean Left=Head, Right=Tail, Top=Dorsal, Bottom=Ventral poles!)
    const headBioIds = new Array<number>(this.size);
    const tailBioIds = new Array<number>(this.size);
    const dorsalBioIds = new Array<number>(this.size);
    const ventralBioIds = new Array<number>(this.size);

    const midY = Math.floor(height / 2);
    const midX = Math.floor(width / 2);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const dy = Math.abs(y - midY);
        const dx = Math.abs(x - midX);
        const tieY = y >= midY ? 1 : 0;
        const tieX = x >= midX ? 1 : 0;

        headBioIds[i] = (width - 1 - x) * 10000 + (height - dy) * 10 + tieY;
        tailBioIds[i] = x * 10000 + (height - dy) * 10 + tieY;
        dorsalBioIds[i] = (height - 1 - y) * 10000 + (width - dx) * 10 + tieX;
        ventralBioIds[i] = y * 10000 + (width - dx) * 10 + tieX;
      }
    }

    this.headPole = { bioIds: headBioIds, roots: [...headBioIds], dists: new Array(this.size).fill(0) };
    this.tailPole = { bioIds: tailBioIds, roots: [...tailBioIds], dists: new Array(this.size).fill(0) };
    this.dorsalPole = { bioIds: dorsalBioIds, roots: [...dorsalBioIds], dists: new Array(this.size).fill(0) };
    this.ventralPole = { bioIds: ventralBioIds, roots: [...ventralBioIds], dists: new Array(this.size).fill(0) };
    this.spanAP = { vals: new Array(this.size).fill(0), hops: new Array(this.size).fill(this.horizon) };
    this.spanDV = { vals: new Array(this.size).fill(0), hops: new Array(this.size).fill(this.horizon) };

    const defaultProg = initialProgram ?? compileTissueDSL(PRESET_PROGRAMS[0].source, PRESET_PROGRAMS[0]);
    this.program = defaultProg;
    this.signals = [];
    this.loadProgram(defaultProg, true);

    // Shape initial tissue into an organic rounded bio-dish oval
    this.resetTissueShape('organic');
    this.lastMetrics = this.computeMetrics();
  }

  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return (x >>> 0) / 4294967296;
  }

  /**
   * Hot-swaps the compiled Tissue Program IN PLACE without destroying living
   * tissue geometry or morphogenetic polarity! Cells immediately redifferentiate.
   */
  loadProgram(prog: CompiledProgram, resetInputs = true): void {
    this.program = prog;
    if (resetInputs) {
      this.globalInputs = {};
      for (const id of prog.inputIds) {
        this.globalInputs[id] = prog.defaultInputs[id];
      }
      this.organismInputOverrides.clear();
    }
    this.signals = prog.organs.map(() => ({
      vals: new Array(this.size).fill(0),
      hops: new Array(this.size).fill(this.horizon),
    }));
    this.reclassifyAllOrgans();
    this.lastMetrics = this.computeMetrics();
  }

  /** Resets the living tissue into an intact organic oval or full rectangle. */
  resetTissueShape(shape: 'organic' | 'rect' = 'organic'): void {
    const cx = (this.width - 1) / 2;
    const cy = (this.height - 1) / 2;
    const rx = this.width * 0.485;
    const ry = this.height * 0.475;

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = y * this.width + x;
        if (shape === 'rect') {
          this.alive[i] = x >= 1 && x < this.width - 1 && y >= 1 && y < this.height - 1;
        } else {
          // Superellipse (squircle) organic tissue sheet — lush corners + smooth perimeter
          const nx = Math.abs((x - cx) / rx);
          const ny = Math.abs((y - cy) / ry);
          this.alive[i] = Math.pow(nx, 3.2) + Math.pow(ny, 3.2) <= 1.0;
        }
      }
    }

    // Reset poles & signals to fresh self-organizing boot state
    this.headPole.roots = [...this.headPole.bioIds];
    this.headPole.dists.fill(0);
    this.tailPole.roots = [...this.tailPole.bioIds];
    this.tailPole.dists.fill(0);
    this.dorsalPole.roots = [...this.dorsalPole.bioIds];
    this.dorsalPole.dists.fill(0);
    this.ventralPole.roots = [...this.ventralPole.bioIds];
    this.ventralPole.dists.fill(0);
    this.spanAP.vals.fill(0);
    this.spanAP.hops.fill(this.horizon);
    this.spanDV.vals.fill(0);
    this.spanDV.hops.fill(this.horizon);
    for (const ch of this.signals) {
      ch.vals.fill(0);
      ch.hops.fill(this.horizon);
    }
    this.cellFaultFlash.fill(0);
    this.cellRegrowFlash.fill(0);
    this.organismInputOverrides.clear();
    this.tick = 0;
    this.reclassifyAllOrgans();
    this.lastMetrics = this.computeMetrics();
  }

  /** Fast-forwards `steps` synchronous ticks (useful for initial warm boot or tests). */
  stepMany(steps: number): TissueMetrics {
    for (let s = 0; s < steps; s++) {
      this.step();
    }
    return this.lastMetrics;
  }

  /**
   * Executes ONE synchronous cellular round using ONLY our Dafny-verified
   * transition kernels (`stepPoleGrid`, `morphCoord`, `classifyOrganCell`,
   * `stepSignalGrid`, `majority5`).
   */
  step(): TissueMetrics {
    this.tick++;

    // Decay cosmetic flash buffers
    for (let i = 0; i < this.size; i++) {
      if (this.cellFaultFlash[i] > 0) this.cellFaultFlash[i] = Math.max(0, this.cellFaultFlash[i] - 0.08);
      if (this.cellRegrowFlash[i] > 0) this.cellRegrowFlash[i] = Math.max(0, this.cellRegrowFlash[i] - 0.06);
    }

    // Optional biological mitosis: living border cells slowly regenerate into adjacent void
    if (this.mitosisEnabled && this.tick % this.mitosisInterval === 0) {
      this.stepMitosis();
    }

    // Optional continuous radiation / Byzantine noise injection
    if (this.radiationRate > 0) {
      this.injectRadiation(this.radiationRate);
    }

    // 1. LAYER 1: Four verified self-stabilizing pole elections
    const nextH = stepPoleGrid(
      this.alive, this.headPole.bioIds, this.headPole.roots, this.headPole.dists,
      this.n0, this.n1, this.n2, this.n3, this.horizon,
    );
    this.headPole.roots = nextH.roots;
    this.headPole.dists = nextH.dists;

    const nextT = stepPoleGrid(
      this.alive, this.tailPole.bioIds, this.tailPole.roots, this.tailPole.dists,
      this.n0, this.n1, this.n2, this.n3, this.horizon,
    );
    this.tailPole.roots = nextT.roots;
    this.tailPole.dists = nextT.dists;

    const nextD = stepPoleGrid(
      this.alive, this.dorsalPole.bioIds, this.dorsalPole.roots, this.dorsalPole.dists,
      this.n0, this.n1, this.n2, this.n3, this.horizon,
    );
    this.dorsalPole.roots = nextD.roots;
    this.dorsalPole.dists = nextD.dists;

    const nextV = stepPoleGrid(
      this.alive, this.ventralPole.bioIds, this.ventralPole.roots, this.ventralPole.dists,
      this.n0, this.n1, this.n2, this.n3, this.horizon,
    );
    this.ventralPole.roots = nextV.roots;
    this.ventralPole.dists = nextV.dists;

    // 1b. Self-stabilizing Pole-to-Pole Geodesic Span Broadcasts (Tail emits dHead, Ventral emits dDorsal)
    //     Uses exact verified `stepSignalGrid` with op=2 (ADD(dPole, 0) === dPole) and chanId=0 (pole dist === 0)!
    const zeros = new Array<number>(this.size).fill(0);
    const nextSpanAP = stepSignalGrid(
      this.alive,
      this.tailPole.dists,
      0, // source iff tailPole.dists[i] === 0
      2, // ADD(headPole.dists[i], 0)
      0,
      0,
      this.headPole.dists,
      zeros,
      this.spanAP.vals,
      this.spanAP.hops,
      this.n0, this.n1, this.n2, this.n3,
      this.horizon,
    );
    this.spanAP.vals = nextSpanAP.vals;
    this.spanAP.hops = nextSpanAP.hops;

    const nextSpanDV = stepSignalGrid(
      this.alive,
      this.ventralPole.dists,
      0, // source iff ventralPole.dists[i] === 0
      2, // ADD(dorsalPole.dists[i], 0)
      0,
      0,
      this.dorsalPole.dists,
      zeros,
      this.spanDV.vals,
      this.spanDV.hops,
      this.n0, this.n1, this.n2, this.n3,
      this.horizon,
    );
    this.spanDV.vals = nextSpanDV.vals;
    this.spanDV.hops = nextSpanDV.hops;

    // 2. LAYER 2: Scale-invariant French-Flag coordinate & organ differentiation
    this.reclassifyAllOrgans();

    // 3. LAYER 3: Self-stabilizing shortest-path signal waves for each compiled organ
    //    If per-organism input overrides are active (e.g., Twin A vs Twin B have
    //    different x values!), each connected component runs `stepSignalGrid`
    //    independently on its own closed alive mask — mathematically identical
    //    by ComponentClosed!
    const numOrgans = this.program.organs.length;
    const prevVals = this.signals.map((s) => s.vals);
    const hasOverrides = this.organismInputOverrides.size > 0;

    if (!hasOverrides) {
      for (let k = 0; k < numOrgans; k++) {
        const org = this.program.organs[k];
        const inputVal = this.globalInputs[k] ?? org.defaultInput;
        const in1Vals = prevVals[org.in1] ?? prevVals[0];
        const in2Vals = prevVals[org.in2] ?? prevVals[0];

        const out = stepSignalGrid(
          this.alive,
          this.organs,
          k,
          org.op,
          org.constVal,
          inputVal,
          in1Vals,
          in2Vals,
          this.signals[k].vals,
          this.signals[k].hops,
          this.n0,
          this.n1,
          this.n2,
          this.n3,
          this.horizon,
        );
        this.signals[k].vals = out.vals;
        this.signals[k].hops = out.hops;
      }
    } else {
      // Partition live cells into closed connected components and run verified stepSignalGrid per organism
      const comps = this.findConnectedComponents();
      for (let k = 0; k < numOrgans; k++) {
        const org = this.program.organs[k];
        const in1Vals = prevVals[org.in1] ?? prevVals[0];
        const in2Vals = prevVals[org.in2] ?? prevVals[0];
        const mergedVals = new Array<number>(this.size).fill(0);
        const mergedHops = new Array<number>(this.size).fill(this.horizon);

        for (const comp of comps) {
          const override = this.organismInputOverrides.get(comp.headBioId);
          const inputVal =
            override && override[k] !== undefined
              ? override[k]
              : (this.globalInputs[k] ?? org.defaultInput);

          const out = stepSignalGrid(
            comp.mask,
            this.organs,
            k,
            org.op,
            org.constVal,
            inputVal,
            in1Vals,
            in2Vals,
            this.signals[k].vals,
            this.signals[k].hops,
            this.n0,
            this.n1,
            this.n2,
            this.n3,
            this.horizon,
          );
          for (const cellIdx of comp.cells) {
            mergedVals[cellIdx] = out.vals[cellIdx];
            mergedHops[cellIdx] = out.hops[cellIdx];
          }
        }
        this.signals[k].vals = mergedVals;
        this.signals[k].hops = mergedHops;
      }
    }

    // 4. LAYER 4 (Optional): Verified 5-cell von Neumann Byzantine majority filter
    //    Masks isolated single/double radiation corruptions on non-source relays
    //    when radiation is active, using `majority5` from `tissueKernel.ts`!
    if (this.byzantineFilter && this.radiationRate > 0) {
      for (let k = 0; k < numOrgans; k++) {
        const vals = this.signals[k].vals;
        const hops = this.signals[k].hops;
        const filtered = [...vals];
        for (let i = 0; i < this.size; i++) {
          if (!this.alive[i] || hops[i] >= this.horizon) continue;
          const v0 = this.n0[i] >= 0 && this.alive[this.n0[i]] ? vals[this.n0[i]] : vals[i];
          const v1 = this.n1[i] >= 0 && this.alive[this.n1[i]] ? vals[this.n1[i]] : vals[i];
          const v2 = this.n2[i] >= 0 && this.alive[this.n2[i]] ? vals[this.n2[i]] : vals[i];
          const v3 = this.n3[i] >= 0 && this.alive[this.n3[i]] ? vals[this.n3[i]] : vals[i];
          filtered[i] = majority5(vals[i], v0, v1, v2, v3);
        }
        this.signals[k].vals = filtered;
      }
    }

    this.lastMetrics = this.computeMetrics();
    return this.lastMetrics;
  }

  private reclassifyAllOrgans(): void {
    const { uMin, uMax, vMin, vMax } = this.program;
    for (let i = 0; i < this.size; i++) {
      if (!this.alive[i]) {
        this.uCoord[i] = 0;
        this.vCoord[i] = 0;
        this.organs[i] = -1;
        continue;
      }
      const dH = Math.max(0, this.headPole.dists[i]);
      const dT = Math.max(0, this.tailPole.dists[i]);
      const dD = Math.max(0, this.dorsalPole.dists[i]);
      const dV = Math.max(0, this.ventralPole.dists[i]);
      const sAP = this.spanAP.hops[i] < this.horizon ? this.spanAP.vals[i] : 0;
      const sDV = this.spanDV.hops[i] < this.horizon ? this.spanDV.vals[i] : 0;

      const u = morphCoordDiff(dH, dT, sAP);
      const v = morphCoordDiff(dD, dV, sDV);
      this.uCoord[i] = u;
      this.vCoord[i] = v;
      this.organs[i] = classifyOrganCell(u, v, uMin, uMax, vMin, vMax);
    }
  }

  private stepMitosis(): void {
    const cx = (this.width - 1) / 2;
    const cy = (this.height - 1) / 2;
    const rx = this.width * 0.485;
    const ry = this.height * 0.475;

    const toGrow: number[] = [];
    for (let y = 1; y < this.height - 1; y++) {
      for (let x = 1; x < this.width - 1; x++) {
        const i = y * this.width + x;
        if (this.alive[i]) continue;
        // Stay inside the natural dish silhouette
        const nx = Math.abs((x - cx) / rx);
        const ny = Math.abs((y - cy) / ry);
        if (Math.pow(nx, 3.2) + Math.pow(ny, 3.2) > 1.0) continue;

        let liveNbs = 0;
        if (this.n0[i] >= 0 && this.alive[this.n0[i]]) liveNbs++;
        if (this.n1[i] >= 0 && this.alive[this.n1[i]]) liveNbs++;
        if (this.n2[i] >= 0 && this.alive[this.n2[i]]) liveNbs++;
        if (this.n3[i] >= 0 && this.alive[this.n3[i]]) liveNbs++;

        if (liveNbs >= 2 || (liveNbs === 1 && this.rand() < 0.25)) {
          toGrow.push(i);
        }
      }
    }
    for (const idx of toGrow) {
      this.alive[idx] = true;
      this.headPole.roots[idx] = this.headPole.bioIds[idx];
      this.headPole.dists[idx] = 0;
      this.tailPole.roots[idx] = this.tailPole.bioIds[idx];
      this.tailPole.dists[idx] = 0;
      this.dorsalPole.roots[idx] = this.dorsalPole.bioIds[idx];
      this.dorsalPole.dists[idx] = 0;
      this.ventralPole.roots[idx] = this.ventralPole.bioIds[idx];
      this.ventralPole.dists[idx] = 0;
      this.cellRegrowFlash[idx] = 1.0;
    }
  }

  private injectRadiation(rate: number): void {
    for (let i = 0; i < this.size; i++) {
      if (!this.alive[i]) continue;
      if (this.rand() < rate) {
        // Scramble a random signal channel with Byzantine garbage
        const chIdx = Math.floor(this.rand() * this.signals.length);
        if (this.signals[chIdx]) {
          this.signals[chIdx].vals[i] = Math.floor(this.rand() * 2000) - 999;
          this.signals[chIdx].hops[i] = 0; // adversarial fake hop=0!
        }
        this.cellFaultFlash[i] = 1.0;
      }
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // SURGICAL INTERVENTIONS (Scalpel, Hole Punch, Graft, Chaos, Ghost Attack)
  // ═════════════════════════════════════════════════════════════════════════

  /** Excises cells within radius `r` around `(cx, cy)`. */
  exciseCircle(cx: number, cy: number, radius: number): void {
    const r2 = radius * radius;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          this.alive[y * this.width + x] = false;
        }
      }
    }
  }

  /** Grafts/paints living cells within radius `r` around `(cx, cy)`. */
  graftCircle(cx: number, cy: number, radius: number): void {
    const r2 = radius * radius;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          const i = y * this.width + x;
          if (!this.alive[i]) {
            this.alive[i] = true;
            this.headPole.roots[i] = this.headPole.bioIds[i];
            this.headPole.dists[i] = 0;
            this.tailPole.roots[i] = this.tailPole.bioIds[i];
            this.tailPole.dists[i] = 0;
            this.dorsalPole.roots[i] = this.dorsalPole.bioIds[i];
            this.dorsalPole.dists[i] = 0;
            this.ventralPole.roots[i] = this.ventralPole.bioIds[i];
            this.ventralPole.dists[i] = 0;
            this.cellRegrowFlash[i] = 1.0;
          }
        }
      }
    }
  }

  /**
   * Adversarial Chaos Brush: blasts internal memory of live cells in radius `r`
   * with worst-case Byzantine garbage — INCLUDING fake super-high Ghost Roots
   * (`root = 999_999_999, dist = 0`) and fake signal waves (`hop = 0, val = -777`)!
   */
  scrambleCircle(cx: number, cy: number, radius: number): void {
    const r2 = radius * radius;
    const ghostRoot = 900_000_000 + Math.floor(this.rand() * 99_999);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          const i = y * this.width + x;
          if (!this.alive[i]) continue;
          this.headPole.roots[i] = ghostRoot;
          this.headPole.dists[i] = 0;
          this.tailPole.roots[i] = ghostRoot;
          this.tailPole.dists[i] = 0;
          this.dorsalPole.roots[i] = ghostRoot;
          this.dorsalPole.dists[i] = 0;
          this.ventralPole.roots[i] = ghostRoot;
          this.ventralPole.dists[i] = 0;
          this.spanAP.vals[i] = 9999;
          this.spanAP.hops[i] = 0;
          this.spanDV.vals[i] = 9999;
          this.spanDV.hops[i] = 0;
          for (const ch of this.signals) {
            ch.vals[i] = Math.floor(this.rand() * 1999) - 999;
            ch.hops[i] = 0;
          }
          this.cellFaultFlash[i] = 1.0;
        }
      }
    }
  }

  /** Clean Planarian vertical bisection down the middle (splits 1 computer -> 2 twins!). */
  bisectVertically(): void {
    const midX = Math.floor(this.width / 2);
    for (let y = 0; y < this.height; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = midX + dx;
        if (x >= 0 && x < this.width) {
          this.alive[y * this.width + x] = false;
        }
      }
    }
    this.lastMetrics = this.computeMetrics();
  }

  /** Clean horizontal bisection (splits dorsal/ventral halves!). */
  bisectHorizontally(): void {
    const midY = Math.floor(this.height / 2);
    for (let x = 0; x < this.width; x++) {
      for (let dy = -1; dy <= 1; dy++) {
        const y = midY + dy;
        if (y >= 0 && y < this.height) {
          this.alive[y * this.width + x] = false;
        }
      }
    }
    this.lastMetrics = this.computeMetrics();
  }

  /** Punches a dramatic wound straight through the center of the tissue. */
  punchCenterHole(): void {
    this.exciseCircle(Math.floor(this.width / 2), Math.floor(this.height / 2), 5.2);
    this.lastMetrics = this.computeMetrics();
  }

  /** Catastrophic global memory nuke: injects Ghost Roots & garbage into EVERY live cell! */
  nukeAllMemory(): void {
    const ghostBase = 950_000_000 + this.tick * 17;
    for (let i = 0; i < this.size; i++) {
      if (!this.alive[i]) continue;
      const g = ghostBase + (i % 5);
      this.headPole.roots[i] = g;
      this.headPole.dists[i] = 0;
      this.tailPole.roots[i] = g;
      this.tailPole.dists[i] = 0;
      this.dorsalPole.roots[i] = g;
      this.dorsalPole.dists[i] = 0;
      this.ventralPole.roots[i] = g;
      this.ventralPole.dists[i] = 0;
      this.spanAP.vals[i] = 7777;
      this.spanAP.hops[i] = 0;
      this.spanDV.vals[i] = 7777;
      this.spanDV.hops[i] = 0;
      for (const ch of this.signals) {
        ch.vals[i] = ((i * 73 + 19) % 1000) - 500;
        ch.hops[i] = 0;
      }
      this.cellFaultFlash[i] = 1.0;
    }
    this.lastMetrics = this.computeMetrics();
  }

  /** Sets a global input value (applies to all organisms without per-organism override). */
  setGlobalInput(organId: number, val: number): void {
    this.globalInputs[organId] = Math.trunc(val);
  }

  /** Sets an input override specifically for ONE organism (by its Head bioId). */
  setOrganismInput(headBioId: number, organId: number, val: number): void {
    let map = this.organismInputOverrides.get(headBioId);
    if (!map) {
      map = { ...this.globalInputs };
      this.organismInputOverrides.set(headBioId, map);
    }
    map[organId] = Math.trunc(val);
  }

  // ═════════════════════════════════════════════════════════════════════════
  // FORMAL LYAPUNOV & CONVERGENCE TELEMETRY (Ground-Truth Verification Oracle)
  // ═════════════════════════════════════════════════════════════════════════

  private findConnectedComponents(): Array<{
    cells: number[];
    mask: boolean[];
    headCell: number;
    headBioId: number;
    tailCell: number;
    dorsalCell: number;
    ventralCell: number;
  }> {
    const visited = new Uint8Array(this.size);
    const comps: Array<{
      cells: number[];
      mask: boolean[];
      headCell: number;
      headBioId: number;
      tailCell: number;
      dorsalCell: number;
      ventralCell: number;
    }> = [];

    for (let start = 0; start < this.size; start++) {
      if (!this.alive[start] || visited[start]) continue;
      const cells: number[] = [];
      const queue: number[] = [start];
      visited[start] = 1;
      const mask = new Array<boolean>(this.size).fill(false);

      let headCell = start;
      let tailCell = start;
      let dorsalCell = start;
      let ventralCell = start;

      for (let q = 0; q < queue.length; q++) {
        const u = queue[q];
        cells.push(u);
        mask[u] = true;

        if (this.headPole.bioIds[u] > this.headPole.bioIds[headCell]) headCell = u;
        if (this.tailPole.bioIds[u] > this.tailPole.bioIds[tailCell]) tailCell = u;
        if (this.dorsalPole.bioIds[u] > this.dorsalPole.bioIds[dorsalCell]) dorsalCell = u;
        if (this.ventralPole.bioIds[u] > this.ventralPole.bioIds[ventralCell]) ventralCell = u;

        const nbs = [this.n0[u], this.n1[u], this.n2[u], this.n3[u]];
        for (const nb of nbs) {
          if (nb >= 0 && this.alive[nb] && !visited[nb]) {
            visited[nb] = 1;
            queue.push(nb);
          }
        }
      }

      comps.push({
        cells,
        mask,
        headCell,
        headBioId: this.headPole.bioIds[headCell],
        tailCell,
        dorsalCell,
        ventralCell,
      });
    }

    // Sort organisms left-to-right (highest headBioId first) for stable labeling
    comps.sort((a, b) => b.headBioId - a.headBioId);
    return comps;
  }

  private exactBFS(start: number, mask: boolean[]): Int32Array {
    const dist = new Int32Array(this.size).fill(-1);
    const queue: number[] = [start];
    dist[start] = 0;
    for (let q = 0; q < queue.length; q++) {
      const u = queue[q];
      const d = dist[u] + 1;
      const nbs = [this.n0[u], this.n1[u], this.n2[u], this.n3[u]];
      for (const nb of nbs) {
        if (nb >= 0 && mask[nb] && dist[nb] === -1) {
          dist[nb] = d;
          queue.push(nb);
        }
      }
    }
    return dist;
  }

  computeMetrics(): TissueMetrics {
    this.cellOrganismIdx.fill(-1);
    this.cellPoleError.fill(0);
    this.cellSignalError.fill(0);

    const comps = this.findConnectedComponents();
    let liveCells = 0;
    let totalGhostCells = 0;
    let globalMinGhostDist: number | null = null;
    let totalPoleMatched = 0;
    let totalSignalChecks = 0;
    let totalSignalMatched = 0;

    const organisms: OrganismReport[] = [];

    for (let cIdx = 0; cIdx < comps.length; cIdx++) {
      const comp = comps[cIdx];
      liveCells += comp.cells.length;

      // Ground-truth geodesic distances for all 4 poles in this fragment
      const trueDH = this.exactBFS(comp.headCell, comp.mask);
      const trueDT = this.exactBFS(comp.tailCell, comp.mask);
      const trueDD = this.exactBFS(comp.dorsalCell, comp.mask);
      const trueDV = this.exactBFS(comp.ventralCell, comp.mask);

      const trueHeadId = this.headPole.bioIds[comp.headCell];
      const trueTailId = this.tailPole.bioIds[comp.tailCell];
      const trueDorsalId = this.dorsalPole.bioIds[comp.dorsalCell];
      const trueVentralId = this.ventralPole.bioIds[comp.ventralCell];

      // Build set of valid bioIds per pole in this component to detect Ghost Roots!
      const validHeadIds = new Set<number>();
      const validTailIds = new Set<number>();
      const validDorsalIds = new Set<number>();
      const validVentralIds = new Set<number>();
      let sumX = 0;
      let sumY = 0;
      let maxD = 0;

      for (const cell of comp.cells) {
        this.cellOrganismIdx[cell] = cIdx;
        validHeadIds.add(this.headPole.bioIds[cell]);
        validTailIds.add(this.tailPole.bioIds[cell]);
        validDorsalIds.add(this.dorsalPole.bioIds[cell]);
        validVentralIds.add(this.ventralPole.bioIds[cell]);
        sumX += cell % this.width;
        sumY += Math.floor(cell / this.width);
        if (trueDH[cell] > maxD) maxD = trueDH[cell];
      }

      // Compute organism inputs & exact verified spec values via `evalDAG`
      const override = this.organismInputOverrides.get(comp.headBioId);
      const effectiveInputs: Record<number, number> = {};
      const inputVec = this.program.defaultInputs.map((def, k) => {
        const val =
          override && override[k] !== undefined
            ? override[k]
            : (this.globalInputs[k] ?? def);
        if (this.program.organs[k].op === 0) {
          effectiveInputs[k] = val;
        }
        return val;
      });
      const specVals = evalDAG(
        this.program.ops,
        this.program.in1,
        this.program.in2,
        this.program.consts,
        inputVec,
      );

      let compGhostCount = 0;
      let compMinGhostDist: number | null = null;
      let compPoleOk = 0;
      let compSigChecks = 0;
      let compSigOk = 0;

      // Per-organ aggregates
      const numOrgans = this.program.organs.length;
      const orgCounts = new Int32Array(numOrgans);
      const orgSumX = new Float64Array(numOrgans);
      const orgSumY = new Float64Array(numOrgans);
      const orgValVotes: Array<Map<number, number>> = Array.from({ length: numOrgans }, () => new Map());

      const checkGhost = (root: number, dist: number, validSet: Set<number>): boolean => {
        if (!validSet.has(root)) {
          if (compMinGhostDist === null || dist < compMinGhostDist) compMinGhostDist = dist;
          if (globalMinGhostDist === null || dist < globalMinGhostDist) globalMinGhostDist = dist;
          return true;
        }
        return false;
      };

      for (const cell of comp.cells) {
        const gH = checkGhost(this.headPole.roots[cell], this.headPole.dists[cell], validHeadIds);
        const gT = checkGhost(this.tailPole.roots[cell], this.tailPole.dists[cell], validTailIds);
        const gD = checkGhost(this.dorsalPole.roots[cell], this.dorsalPole.dists[cell], validDorsalIds);
        const gV = checkGhost(this.ventralPole.roots[cell], this.ventralPole.dists[cell], validVentralIds);
        if (gH || gT || gD || gV) {
          compGhostCount++;
          totalGhostCells++;
        }

        const poleExact =
          this.headPole.roots[cell] === trueHeadId &&
          this.headPole.dists[cell] === Math.min(trueDH[cell], this.horizon) &&
          this.tailPole.roots[cell] === trueTailId &&
          this.tailPole.dists[cell] === Math.min(trueDT[cell], this.horizon) &&
          this.dorsalPole.roots[cell] === trueDorsalId &&
          this.dorsalPole.dists[cell] === Math.min(trueDD[cell], this.horizon) &&
          this.ventralPole.roots[cell] === trueVentralId &&
          this.ventralPole.dists[cell] === Math.min(trueDV[cell], this.horizon);

        if (poleExact) {
          compPoleOk++;
          totalPoleMatched++;
        } else {
          this.cellPoleError[cell] = 1;
        }

        const oId = this.organs[cell];
        if (oId >= 0 && oId < numOrgans) {
          orgCounts[oId]++;
          orgSumX[oId] += cell % this.width;
          orgSumY[oId] += Math.floor(cell / this.width);
          const v = this.signals[oId].vals[cell];
          const votes = orgValVotes[oId];
          votes.set(v, (votes.get(v) ?? 0) + 1);
        }

        // Check signal accuracy across output channels on this cell
        let cellSigErr = 0;
        for (const outId of this.program.outputIds) {
          compSigChecks++;
          totalSignalChecks++;
          if (
            this.signals[outId].hops[cell] < this.horizon &&
            this.signals[outId].vals[cell] === specVals[outId]
          ) {
            compSigOk++;
            totalSignalMatched++;
          } else {
            cellSigErr = 1;
          }
        }
        this.cellSignalError[cell] = cellSigErr;
      }

      const organReports: OrganTelemetry[] = this.program.organs.map((o) => {
        const cnt = orgCounts[o.id];
        let consensusVal: number | null = null;
        if (cnt > 0) {
          let bestCount = -1;
          for (const [val, vCnt] of orgValVotes[o.id].entries()) {
            if (vCnt > bestCount) {
              bestCount = vCnt;
              consensusVal = val;
            }
          }
        }
        const expectedVal = specVals[o.id];
        return {
          id: o.id,
          name: o.name,
          opLabel: o.opLabel,
          cellCount: cnt,
          consensusVal,
          expectedVal,
          matched: consensusVal !== null && consensusVal === expectedVal,
          centroidX: cnt > 0 ? orgSumX[o.id] / cnt : sumX / comp.cells.length,
          centroidY: cnt > 0 ? orgSumY[o.id] / cnt : sumY / comp.cells.length,
          isOutput: o.isOutput,
          isInput: o.op === 0,
          hue: o.hue,
        };
      });

      const allOutputsMatch =
        comp.cells.length > 0 &&
        this.program.outputIds.every((outId) => organReports[outId]?.matched);

      const label =
        comps.length === 1
          ? 'Organism α'
          : `Twin ${String.fromCharCode(0x03b1 + (cIdx % 24))}`;

      organisms.push({
        id: comp.headBioId,
        label,
        cellCount: comp.cells.length,
        headCell: comp.headCell,
        tailCell: comp.tailCell,
        dorsalCell: comp.dorsalCell,
        ventralCell: comp.ventralCell,
        centroidX: sumX / comp.cells.length,
        centroidY: sumY / comp.cells.length,
        diameter: maxD,
        ghostRootCount: compGhostCount,
        minGhostDist: compMinGhostDist,
        poleConvergedRatio: comp.cells.length > 0 ? compPoleOk / comp.cells.length : 1,
        signalConvergedRatio: compSigChecks > 0 ? compSigOk / compSigChecks : 1,
        allOutputsMatch,
        inputs: effectiveInputs,
        organs: organReports,
        specVals,
      });
    }

    const allOrganismsHealthy =
      organisms.length > 0 &&
      organisms.every((o) => o.ghostRootCount === 0 && o.allOutputsMatch);

    return {
      tick: this.tick,
      liveCells,
      totalCells: this.size,
      organismCount: organisms.length,
      totalGhostCells,
      minGhostDist: globalMinGhostDist,
      globalPoleConvergence: liveCells > 0 ? totalPoleMatched / liveCells : 1,
      globalSignalConvergence: totalSignalChecks > 0 ? totalSignalMatched / totalSignalChecks : 1,
      allOrganismsHealthy,
      organisms,
    };
  }
}
