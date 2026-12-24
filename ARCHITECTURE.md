# Turing-Tissue Architecture

A bird's-eye map of the codebase, data flow, formal trust boundary, and build pipeline—with direct links to every key module, function, and Dafny theorem.

For the conceptual walkthrough and mathematical derivations, see [TUTORIAL.md](TUTORIAL.md).

---

## 1. Repository Map

| Path | Role | Verification Status |
|---|---|---|
| [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts) | All local cellular transitions (Layers 1–4), DAG validation, and reference interpreter | **Verified** (LemmaScript source of truth) |
| [`src/core/tissueKernel.dfy.gen`](src/core/tissueKernel.dfy.gen) | Auto-generated Dafny model from `tissueKernel.ts` (never hand-edited) | **Generated** (`lsc gen-check`) |
| [`src/core/tissueKernel.dfy`](src/core/tissueKernel.dfy) | `.dfy.gen` + additions-only multi-step self-stabilization theorems | **Verified** (`75 verified, 0 errors`, zero `assume`/axioms) |
| [`src/compiler/dsl.ts`](src/compiler/dsl.ts) | Tissue DSL parser, 5 preset circuits, topological layer & 2D fate-map compiler | Unverified shell (calls verified `isValidDAG` & `evalDAG`) |
| [`src/sim/tissueEngine.ts`](src/sim/tissueEngine.ts) | Live `48×30` grid runner, surgical tools, mitosis/radiation, ground-truth BFS/Lyapunov oracle | Unverified shell (delegates every cell step to `tissueKernel.ts`) |
| [`web/index.html`](web/index.html) | Static dark-field Observatory layout (canvas stage, toolbars, 3-tab sidebar) | Unverified UI |
| [`web/style.css`](web/style.css) | Bioluminescent dark-field styling, CSS Grid desktop & stacked mobile layouts | Unverified UI |
| [`web/app.ts`](web/app.ts) | 60 FPS Canvas 2D renderer (4 lenses), pointer surgery, live DSL editor, DOM telemetry | Unverified UI |
| [`web/CNAME`](web/CNAME) | GitHub Pages custom domain (`turing-tissue.metareflection.club`) | Deployment config |
| [`scripts/serve.mjs`](scripts/serve.mjs) | Zero-dependency Node dev server stripping TS types on the fly (`stripTypeScriptTypes`) | Dev tooling |
| [`scripts/build.mjs`](scripts/build.mjs) | Zero-dependency static site builder emitting subpath-safe plain JS in `dist/` | Build tooling |
| [`test/verify_and_test.ts`](test/verify_and_test.ts) | 10 automated self-stabilization, bisection, hole-punch, and chimera survival tests | Runtime oracle suite |
| [`lemmascript.json`](lemmascript.json) & [`LemmaScript-files.txt`](LemmaScript-files.txt) | LemmaScript config (`unread-annotations: error`) and batch file manifest | Verification config |
| [`.github/workflows/verify.yml`](.github/workflows/verify.yml) | CI: calls `midspiral/LemmaScript/.github/workflows/verify.yml@main` + `npm test` + `npm run build` | CI verification |
| [`.github/workflows/pages.yml`](.github/workflows/pages.yml) | CI: runs `npm test` + `npm run build` and deploys `dist/` to GitHub Pages | CI deployment |

---

## 2. System & Zero-Drift Execution Graph

The browser executes the **exact** [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts) functions verified by Dafny, with no separate model or bundler translation layer:

```text
                       src/core/tissueKernel.ts
                    (Layers 1–4 cellular transitions)
                       /                         \
       lsc gen-check / check               scripts/serve.mjs (dev)
                 |                         scripts/build.mjs (dist/)
                 v                          (stripTypeScriptTypes)
     src/core/tissueKernel.dfy.gen                     |
       + additions-only proofs                         v
     src/core/tissueKernel.dfy       src/compiler/dsl.ts   src/sim/tissueEngine.ts
                 |                           \                   /
           dafny verify                       \                 /
                 v                             v               v
       75 verified, 0 errors                      web/app.ts
                                          (60 FPS Canvas 2D + DOM)
```

---

## 3. Formally Verified Core (`src/core/`)

All cellular state updates are flat-array, coordinate-free functions over an arbitrary 4-neighbor graph (`n0..n3`, `-1` for borders) and liveness mask (`alive: boolean[]`).

### Executable TypeScript Kernels — [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts)
- **Layer 1 — Pole Election & Ghost Flushing:**
  [`poleBetter`](src/core/tissueKernel.ts#L40), [`absorbPoleNeighbor`](src/core/tissueKernel.ts#L49), [`stepPoleCell`](src/core/tissueKernel.ts#L83), [`stepPoleGrid`](src/core/tissueKernel.ts#L136)
- **Layer 2 — Scale-Invariant Morphogenesis:**
  [`morphCoord`](src/core/tissueKernel.ts#L216), [`morphCoordDiff`](src/core/tissueKernel.ts#L236) (Manhattan geodesic cancellation), [`frenchFlagBin`](src/core/tissueKernel.ts#L259), [`classifyOrganCell`](src/core/tissueKernel.ts#L274)
- **Layer 3 — Compiled DAG Semantics & Signal Waves:**
  [`evalOp`](src/core/tissueKernel.ts#L311), [`isValidDAG`](src/core/tissueKernel.ts#L334), [`evalDAG`](src/core/tissueKernel.ts#L357), [`absorbSignalNeighbor`](src/core/tissueKernel.ts#L398), [`stepSignalCell`](src/core/tissueKernel.ts#L435), [`stepSignalGrid`](src/core/tissueKernel.ts#L474)
- **Layer 4 — Byzantine Quorum Filters:**
  [`majority3`](src/core/tissueKernel.ts#L559), [`median3`](src/core/tissueKernel.ts#L571), [`majority5`](src/core/tissueKernel.ts#L593)

### Additions-Only Multi-Step Theorems — [`src/core/tissueKernel.dfy`](src/core/tissueKernel.dfy)
- **Topology & Pure Multi-Step Models:**
  [`ValidTopology`](src/core/tissueKernel.dfy#L555), [`ComponentClosed`](src/core/tissueKernel.dfy#L575), [`PoleRound`](src/core/tissueKernel.dfy#L592), [`PoleSteps`](src/core/tissueKernel.dfy#L627), [`StepPoleGridMatchesRound`](src/core/tissueKernel.dfy#L647), [`SignalRound`](src/core/tissueKernel.dfy#L975), [`SignalSteps`](src/core/tissueKernel.dfy#L1019)
- **Ghost-Root Lyapunov Eradication:**
  [`GhostBaseStep`](src/core/tissueKernel.dfy#L702) → [`GhostLyapunovStep`](src/core/tissueKernel.dfy#L733) → [`GhostLyapunovInduction`](src/core/tissueKernel.dfy#L764) → [`Theorem_GhostRootEradication`](src/core/tissueKernel.dfy#L796)
- **Head Anchoring, Geodesic Expansion, & Planarian Bisection:**
  [`Theorem_TrueHeadAnchoring`](src/core/tissueKernel.dfy#L831), [`Theorem_GeodesicWaveStep`](src/core/tissueKernel.dfy#L873), [`Theorem_PlanarianBisection`](src/core/tissueKernel.dfy#L933)
- **Signal Wave Self-Stabilization & Wound Detouring:**
  [`SignalCleanBase`](src/core/tissueKernel.dfy#L1078) → [`SignalLyapunovStep`](src/core/tissueKernel.dfy#L1109) → [`Theorem_SignalWaveSelfStabilization`](src/core/tissueKernel.dfy#L1151), [`Theorem_SignalWaveRerouting`](src/core/tissueKernel.dfy#L1183)
- **Byzantine Fault Masking:**
  [`Theorem_ByzantineQuorumMasking`](src/core/tissueKernel.dfy#L1218)

---

## 4. Trust Boundary

| Area | Status | Notes |
|---|---|---|
| Single-step bounds, zero-distance / source authenticity, `isValidDAG`, `evalDAG`, `morphCoordDiff`, `majority3`/`median3`/`majority5` | **Machine-checked in Dafny** | Verified directly on generated code from `tissueKernel.ts`. |
| Multi-step ghost eradication (`≤ H+1`), Planarian bisection (`≤ H+2`), single-channel signal stabilization (`SignalCleanBelow`), wound rerouting | **Machine-checked in Dafny** | Additions-only lemmas in `tissueKernel.dfy`; zero `assume` / axioms. |
| Method-to-function bridge | **Proven for poles; informal for signals** | `StepPoleGridMatchesRound` links `stepPoleGrid` to `PoleRound`; `SignalRound` mirrors `stepSignalGrid`'s cellwise `ensures` identically. |
| Arithmetic precision | **Trusted gap (Dafny `int` vs JS `number`)** | Proofs use unbounded integers; JS loses exact integer precision past `2^53 - 1` (e.g., deep `mul` chains). |
| Multi-layer DAG composition & organ non-emptiness | **Informal + runtime-tested** | `Theorem_SignalWaveSelfStabilization` assumes upstream channels hold `evalDAG` (`SourcesComputeTarget`) and that a surviving fragment is large enough to instantiate every organ. |
| DSL compiler, simulation loop, telemetry oracle, Canvas UI, Node type-stripping | **Unverified TypeScript** | Checked by the 10-scenario runtime survival suite in [`test/verify_and_test.ts`](test/verify_and_test.ts). |

---

## 5. Compiler & Simulation Engine (`src/compiler/`, `src/sim/`)

### Spatial DSL Compiler — [`src/compiler/dsl.ts`](src/compiler/dsl.ts)
- [`OP` / `OP_NAMES`](src/compiler/dsl.ts#L13-L43): 13 total opcodes (`INPUT`, `CONST`, `ADD`, `SUB`, `MUL`, `MIN`, `MAX`, `ABSDIFF`, `AVG`, `GT`, `EQ`, `MOD`, `CLAMP`).
- [`PRESET_PROGRAMS`](src/compiler/dsl.ts#L106): 5 built-in programs (4-Wire Bitonic Sorter, Bio-ALU Pipeline, Horner Polynomial, Byzantine Quorum Voter, Modular Checksum Guard).
- [`compileTissueDSL`](src/compiler/dsl.ts#L214): Parses DSL text, validates topological acyclicity with verified `isValidDAG`, assigns Head→Tail pipeline layers and Dorsal→Ventral parallel lanes into `[0..1000]²` organ tiles.
- [`evaluateProgramSpec`](src/compiler/dsl.ts#L451): Evaluates ground-truth expected outputs via verified `evalDAG`.

### Living Tissue Engine — [`src/sim/tissueEngine.ts`](src/sim/tissueEngine.ts)
- **Lifecycle:** [`TissueEngine`](src/sim/tissueEngine.ts#L91) initializes a `48×30` 4-connected grid with intrinsic edge-centered planar cell polarity potentials (`headBioIds`, `tailBioIds`, `dorsalBioIds`, `ventralBioIds`); [`loadProgram`](src/sim/tissueEngine.ts#L238) hot-swaps circuits without resetting live geometry; [`resetTissueShape`](src/sim/tissueEngine.ts#L256) creates the rounded superellipse bio-dish.
- **Data Flow of One Tick (`step()`, [`tissueEngine.ts#L314`](src/sim/tissueEngine.ts#L314)):**
  1. Optional [`stepMitosis`](src/sim/tissueEngine.ts#L530) (border regrowth) and [`injectRadiation`](src/sim/tissueEngine.ts#L571) (adversarial `hop = 0` corruption).
  2. **Layer 1:** 4× `stepPoleGrid` (`headPole`, `tailPole`, `dorsalPole`, `ventralPole`) + 2× `stepSignalGrid` (`spanAP`, `spanDV`).
  3. **Layer 2:** [`reclassifyAllOrgans`](src/sim/tissueEngine.ts#L506) computes `(u, v)` via `morphCoordDiff` and organ IDs via `classifyOrganCell`.
  4. **Layer 3:** `stepSignalGrid` per organ channel (using per-component closed `mask` slices from [`findConnectedComponents`](src/sim/tissueEngine.ts#L747) whenever per-twin input overrides are set via [`setOrganismInput`](src/sim/tissueEngine.ts#L734)).
  5. **Layer 4:** Optional `majority5` pass over each cell's 5-cell von Neumann neighborhood when radiation is active.
  6. **Telemetry Oracle:** [`computeMetrics`](src/sim/tissueEngine.ts#L832) runs ground-truth [`exactBFS`](src/sim/tissueEngine.ts#L814) per connected organism to compute live `ghostRootCount`, Lyapunov `minGhostDist`, pole/signal convergence ratios, and per-organ consensus vs. `evalDAG`.
- **Surgical Interventions:** [`exciseCircle`](src/sim/tissueEngine.ts#L591), [`graftCircle`](src/sim/tissueEngine.ts#L605), [`scrambleCircle`](src/sim/tissueEngine.ts#L635), [`bisectVertically`](src/sim/tissueEngine.ts#L668), [`punchCenterHole`](src/sim/tissueEngine.ts#L696), [`nukeAllMemory`](src/sim/tissueEngine.ts#L702).

---

## 6. Zero-Framework Observatory UI (`web/`)

No React, no Vite, no external runtime packages—just HTML, CSS, and Canvas 2D:

- **Layout & Theme:** [`web/index.html`](web/index.html) defines the microscopy stage and 3-tab sidebar; [`web/style.css`](web/style.css) styles the dark-field observatory and responsive stacked breakpoint (`max-width: 1180px`).
- **Canvas & Viewport Scaling:** [`resizeCanvas`](web/app.ts#L97) fits the `48×30` cell grid at retina DPR with reserved margins for twin banners and the bottom hint pill.
- **Pointer Surgery:** [`applyToolAlongSegment`](web/app.ts#L131) interpolates pointer drag segments across grid coordinates so fast Scalpel/Graft/Chaos strokes never leave gaps.
- **60 FPS Loop:** [`tickLoop`](web/app.ts#L981) steps `engine.step()` every other animation frame (`stepsPerFrame`), updates [`drawSparkline`](web/app.ts#L465) and [`updateTelemetryDOM`](web/app.ts#L501), and renders [`renderCanvas`](web/app.ts#L671).
- **4 Visual Lenses inside [`renderCanvas`](web/app.ts#L671):**
  - `anatomy` — bioluminescent organ tiles, wound-edge membrane rims, animated quadratic dataflow arcs + impulse beads, `H`/`T`/`D`/`V` pole halos, and `name=val` centroid badges.
  - `morphogen` — Cyan→Indigo→Magenta `u` gradients with `u`/`v` contour isolines.
  - `wave` — single-channel hop wavefront ripples with corrupted cells in crimson.
  - `lyapunov` — formal proof X-ray (crimson = Ghost Roots, amber = pole error, violet = signal error, emerald = converged).
- **Sidebar Panels:** [`loadCompiledProgram`](web/app.ts#L352) (presets + live DSL compiler), [`renderOrganismCards`](web/app.ts#L563) (click any twin card to assign independent inputs), and [`renderCellProbe`](web/app.ts#L607) (live zero-GPS cell register inspection).

---

## 7. Build, Test, & CI Pipeline

- **Dev Server ([`scripts/serve.mjs`](scripts/serve.mjs)):** Plain Node HTTP server on `127.0.0.1:4173` that strips TypeScript types on the fly via `node:module`'s `stripTypeScriptTypes(src, { mode: 'strip' })`.
- **Static Build ([`scripts/build.mjs`](scripts/build.mjs)):** Emits `dist/` (~146 KB across 6 files + `.nojekyll` + `CNAME`) with `.ts` → `.js` and `/src/...` → `./src/...` rewrites so it deploys cleanly at root or subpath mounts.
- **Automated Tests ([`test/verify_and_test.ts`](test/verify_and_test.ts)):** 10 scenarios checking all 5 presets, strict Ghost-Root Lyapunov monotonicity (`minGhostDist` rising `+1/tick` until flushed in `≤ H+1`), Planarian Twin bisection with distinct inputs (`36` vs `136`), center hole detouring, Chimera re-grafting, and custom DSL hot-swapping.
- **CI Workflows:**
  - [`.github/workflows/verify.yml`](.github/workflows/verify.yml) — delegates to `midspiral/LemmaScript/.github/workflows/verify.yml@main` (using [`LemmaScript-files.txt`](LemmaScript-files.txt) to enforce zero `.dfy.gen` drift, additions-only proofs, and Dafny 4.11 verification) plus `npm test` and `npm run build`.
  - [`.github/workflows/pages.yml`](.github/workflows/pages.yml) — builds and deploys `dist/` to `https://turing-tissue.metareflection.club`.
