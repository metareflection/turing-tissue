# Building Turing-Tissue: Implementation Tutorial

This tutorial walks through how **Turing-Tissue** compiles high-level dataflow programs into a 2D sheet of identical, coordinate-free cells—and how it machine-checks that the sheet self-heals after surgical cuts, hole punches, Planarian bisections, and total memory corruption.

By the end, you will understand every layer of the stack:

1. **The zero-drift architecture** (how the exact TypeScript checked by Dafny runs live in the browser)
2. **Layer 1:** Self-stabilizing morphogenetic pole election and the Ghost-Root Lyapunov proof
3. **Layer 2:** Manhattan geodesic cancellation (`morphCoordDiff`) for undistorted scale-invariant organs
4. **Layer 3:** Compiling declarative DAGs into self-stabilizing signal waves that route around wounds
5. **Layer 4:** Local Byzantine fault masking (`majority5`) under continuous radiation
6. **The LemmaScript → Dafny additions-only proof workflow**
7. **The simulation engine, live Lyapunov oracle, and browser Observatory**
8. **How to extend Turing-Tissue** (adding a new verified opcode, topology, or lens)

---

## 1. Architecture: Four Layers, One Verified Source of Truth

A classic pitfall in formal methods demos is **model drift**: proving theorems about an idealized model in a proof assistant while running a subtly different implementation in the browser.

Turing-Tissue avoids this using **LemmaScript (`lsc`)** and Node 26's built-in TypeScript type stripping:

```text
                       src/core/tissueKernel.ts
                    (annotated pure TS + methods)
                       /                     \
       lsc gen-check / regen             scripts/serve.mjs
               |                    (stripTypeScriptTypes)
               v                               v
   src/core/tissueKernel.dfy.gen         Browser ES Module
     + additions-only proofs           (runs at 60 FPS via
   src/core/tissueKernel.dfy           TissueEngine & app.ts)
               |
         dafny verify
               v
     75 verified, 0 errors
```

Every cellular rule lives in [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts). Nothing outside that file implements cellular state transitions.

### Why Flat Neighbor Tables Instead of `(x, y)` Coordinates?

Look at the signature of `stepPoleGrid` (`src/core/tissueKernel.ts:136`):

```ts
export function stepPoleGrid(
  alive: boolean[],
  bioIds: number[],
  roots: number[],
  dists: number[],
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): PoleGridOut
```

Cells are indexed `0 .. n-1`, and each cell's 4 von Neumann neighbors are stored in flat arrays `n0..n3` (with `-1` for grid borders), plus a liveness bit `alive[i]`.

This representation buys two huge wins at once:
- **True coordinate-freedom:** The kernel never receives `width`, `height`, `x`, or `y`. A cell literally cannot cheat by reading its screen position.
- **Arbitrary wound topologies for free:** Cutting a hole, carving a C-shape, or slicing the sheet into two Planarian halves simply flips entries of `alive` to `false`. Every theorem we prove in Dafny quantifies over *all* valid topologies (`ValidTopology`) and *all* closed fragments (`ComponentClosed`).

---

## 2. Layer 1: Self-Stabilizing Pole Election & Ghost-Root Flushing

### The Problem: The Ghost-Root Trap

Suppose we want every disconnected tissue fragment to elect a unique **Head** (the live cell with the largest immutable `bioId`) and compute every cell's shortest-path geodesic distance `dist` to that Head.

If you write the naive distributed rule:
> "Adopt `max(myBioId, neighbor.root)` and `neighbor.dist + 1`"

it works on an intact sheet—and **fails catastrophically the instant you slice off the Head**. The severed tail still remembers the dead Head's giant `rootId`. Adjacent cells in the tail keep echoing that stale `rootId` back and forth forever (the classic distributed **count-to-infinity / ghost root** bug).

### The Solution: Bounded-Horizon Self-Stabilizing BFS

In `src/core/tissueKernel.ts:40–106`, we bound distances by a finite `horizon` ($H$, set to `96` in the `48 × 30` sheet, safely larger than any wound-detour diameter):

```ts
export function poleBetter(r1: number, d1: number, r2: number, d2: number): boolean {
  return r1 > r2 || (r1 === r2 && d1 < d2);
}

export function absorbPoleNeighbor(
  bestR: number, bestD: number,
  nbAlive: boolean, nbR: number, nbD: number,
  horizon: number,
): PoleCellOut {
  if (nbAlive && nbD >= 0 && nbD < horizon) {
    const candD = nbD + 1;
    if (poleBetter(nbR, candD, bestR, bestD)) {
      return { root: nbR, dist: candD };
    }
  }
  return { root: bestR, dist: bestD };
}
```

Each live cell starts from its own self-root candidate `(myBioId, 0)` and folds its 4 neighbors through `absorbPoleNeighbor` (`stepPoleCell`, `tissueKernel.ts:83`). Dead cells are ignored via `nbAlive`.

Notice the two subtle guards that make the entire proof work:
1. **Self-priority at `dist = 0`:** Only the cell that *owns* `myBioId` starts at `dist = 0`. Any neighbor offering `nbR` offers `nbD + 1 >= 1`.
2. **Strict horizon cutoff (`nbD >= 0 && nbD < horizon`):** Neighbors with negative corrupted distances (e.g., `-999`) or exhausted distances (`>= horizon`) are rejected immediately.

### How the Dafny Proof Works

The single-cell postcondition `stepPoleCell_ensures` (`src/core/tissueKernel.dfy:67`) establishes **Zero-Distance Authenticity**:

```dafny
myAlive ==> (out.dist == 0 <==> out.root == myBioId)
```

and **Witness Lineage**: if `out.root != myBioId`, then `out.dist >= 1` and *some* live neighbor `nb` had `0 <= d_nb < horizon`, `r_nb == out.root`, and `d_nb + 1 == out.dist`.

Now watch what happens to any **Ghost Root** `R` (any ID not owned by any live cell in a closed component `comp`, defined by `IsGhostRoot` at `tissueKernel.dfy:678`)—whether `R` came from a severed Head or from clicking **⚡ Nuke Memory** to inject `R = 950,000,000, dist = 0` everywhere:

1. **`GhostBaseStep` (`tissueKernel.dfy:702`):** After **1 tick** from *literally any state* (even adversarial `dist = -999` or `dist = 0`), no cell in `comp` owns `R`, so no cell can output `(R, 0)`. Thus every cell claiming `R` has `dist >= 1`.
2. **`GhostLyapunovStep` (`tissueKernel.dfy:733`):** If every live cell in `comp` claiming `R` currently has `dist >= minD`, then any cell that claims `R` on the next tick must have inherited it from a live neighbor inside `comp` (guaranteed by `ComponentClosed`) whose distance was `>= minD`. Therefore its new distance is `>= minD + 1`!
3. **`Theorem_GhostRootEradication` (`tissueKernel.dfy:796`):** By induction on `t` from `1` to `horizon + 1`, the minimum distance of `R` acts as a **strict Lyapunov potential** climbing `1 -> 2 -> ... -> H`. Once `minD == H`, no cell can relay `R` (since `nbD < horizon` fails), and `R` vanishes completely (`GhostEradicated`) in `<= horizon + 1` ticks!
4. **`Theorem_TrueHeadAnchoring` & `Theorem_GeodesicWaveStep` (`tissueKernel.dfy:831–920`):** Once all ghost roots exceeding the true maximal cell `head` are flushed, `head` permanently locks to `(bioIds[head], 0)` and propagates exact shortest-path distances outward at 1 hop per tick.
5. **`Theorem_PlanarianBisection` (`tissueKernel.dfy:933`):** Given *two* disjoint closed components `compA` and `compB` (created by slicing the tissue in half), applying Theorems 1 and 2 to each component independently proves that after `horizon + 2` ticks, **both halves** flush each other's ghost roots and lock to their own independent Heads `headA` and `headB`.

In the live Observatory, switch to **4 · Lyapunov Proof** (`Key 4`) and click **⚡ Nuke Memory**—you can watch the telemetry readout `Lyapunov min_d = 1 / 96 → 2 / 96 → ... → 96 / 96 → Φ = 0` verify this exact induction on screen.

---

## 3. Layer 2: Morphogenesis & The Manhattan Geodesic Discovery

Once each fragment elects a Head (`H`) and Tail (`T`) along the Anterior–Posterior axis, plus a Dorsal (`D`) and Ventral (`V`) pole along the orthogonal axis, how does a cell turn raw geodesic distances `(dH, dT, dD, dV)` into a 2D body-plan coordinate `(u, v) ∈ [0..1000]²`?

### Why the Obvious French-Flag Ratio Distorts Corners

Our first attempt was the classic ratio (`morphCoord`, `tissueKernel.ts:216`):

$$u_{\text{ratio}} = \left\lfloor \frac{1000 \cdot d_H}{d_H + d_T} \right\rfloor$$

When we ran the **4-Wire Bitonic Sorter** on a `48 × 30` grid with `H` at center-left `(0, 15)` and `T` at center-right `(47, 15)`, **the corner organs vanished!** Why?

On a 4-connected Manhattan grid:
- $d_H(x, y) = x + |y - y_m|$
- $d_T(x, y) = (W - 1 - x) + |y - y_m|$

At the top-left corner `(0, 0)`, $d_H = 15$ and $d_T = 62$, so $u_{\text{ratio}} = 15/77 \approx 195$ (not `0`!), and $v_{\text{ratio}} \approx 311$ (not `0`!). The ratio maps the rectangle onto an inscribed diamond, leaving the extreme corners empty.

### Exact Cartesian Recovery via Geodesic Cancellation

Look at what happens when you **subtract** $d_H$ and $d_T$ instead:

$$d_H(x, y) - d_T(x, y) = \big(x + |y - y_m|\big) - \big((W - 1 - x) + |y - y_m|\big) = 2x - (W - 1)$$

**The orthogonal $|y - y_m|$ term cancels out identically!**

And by the triangle inequality on *any* connected graph (even with holes!), $|d_H(c) - d_T(c)| \le D_{HT}$ where $D_{HT} = d_H(\text{Tail})$ is the geodesic span between Head and Tail. Shifting and scaling gives `morphCoordDiff` (`src/core/tissueKernel.ts:236`):

```ts
export function morphCoordDiff(dA: number, dB: number, span: number): number {
  if (span <= 0) return morphCoord(dA, dB);
  const num = dA - dB + span;
  if (num <= 0) return 0;
  if (num >= 2 * span) return 1000;
  return Math.floor((num * 500) / span);
}
```

Check the corners:
- At `(0, 0)`: $d_H = 15, d_T = 62, D_{HT} = 47 \implies d_H - d_T + D_{HT} = 0 \implies u = 0$!
- At `(47, 0)`: $d_H = 62, d_T = 15, D_{HT} = 47 \implies d_H - d_T + D_{HT} = 94 \implies u = 1000$!
- Along the midline ($d_H = d_T$): $u = 500$!

And how does every cell learn `spanAP` ($D_{HT}$) and `spanDV` ($D_{DV}$) locally without global state?
We reuse our **already-verified `stepSignalGrid`** (`src/sim/tissueEngine.ts:300–334`)! The unique Tail cell (`tailPole.dists[i] === 0`) acts as the source and broadcasts its own `headPole.dists[i]` across its fragment; the unique Ventral cell broadcasts `dorsalPole.dists[i]`.

### Biological Planar Cell Polarity

In `TissueEngine` (`src/sim/tissueEngine.ts:154–176`), each cell is initialized with four immutable intrinsic polarity potentials (`headBioIds`, `tailBioIds`, `dorsalBioIds`, `ventralBioIds`) biased gently along the four cardinal edges with center-peaked tie-breakers:

```ts
headBioIds[i]    = (width - 1 - x)  * 10000 + (height - dy) * 10 + tieY;
tailBioIds[i]    = x                * 10000 + (height - dy) * 10 + tieY;
dorsalBioIds[i]  = (height - 1 - y) * 10000 + (width - dx)  * 10 + tieX;
ventralBioIds[i] = y                * 10000 + (width - dx)  * 10 + tieX;
```

This mirrors biological planar cell polarity (Wnt/β-catenin gradients in *Schmidtea mediterranea*):
- Slice vertically down the middle → the left fragment keeps its Head on the far left and elects a **new Tail centered on the right cut face**; the right fragment keeps its Tail on the far right and elects a **new Head centered on the left cut face**.
- Both halves rescale `u ∈ [0..1000]` proportionally, so `classifyOrganCell` (`tissueKernel.ts:274`) automatically differentiates **every single organ** proportionally inside each half!

---

## 4. Layer 3: Compiling DAGs into Self-Stabilizing Signal Waves

### Why Tissues Don't Use Wires

If a compiler routed signals along 1-cell-wide wires, a single scalpel nick would sever the circuit permanently. Instead, Turing-Tissue compiles a program into:
1. **Spatially redundant organs** (each node in the DAG occupies a generous tile `(uMin..uMax, vMin..vMax)` containing dozens of cells), and
2. **Flooding shortest-path signal waves** (one channel `(val_k, hop_k)` per organ `k`).

### The Spatial DSL Compiler (`src/compiler/dsl.ts`)

Take the **Bio-ALU Pipeline**:

```text
in a = 14
in b = 6
in c = 4

sum  = add(a, b)
diff = absdiff(a, b)
hi   = max(b, c)
prod = mul(sum, c)
bias = add(diff, hi)
out  = sub(prod, bias)
```

`compileTissueDSL` (`src/compiler/dsl.ts:214`) compiles this in four steps:
1. **Parse** `in`, `const`, and binary op statements into flat parallel arrays `ops`, `in1`, `in2`, `consts`, `defaultInputs`.
2. **Verify acyclicity** by calling the Dafny-verified `isValidDAG(ops, in1, in2)` (`tissueKernel.ts:334`), guaranteeing `0 <= in1[k] < k` and `0 <= in2[k] < k` for every gate `k`.
3. **Compute pipeline depth** (`layer[k] = 1 + max(layer[in1[k]], layer[in2[k]])`) so inputs sit at the Head (`layer 0`) and outputs sit at the Tail (`layer L - 1`).
4. **Tile `[0..1000]²` into organ fate boxes** (`uMin..uMax` by layer along the Head→Tail axis, `vMin..vMax` by parallel lane along Dorsal→Ventral), leaving thin conductive cytoplasm channels between zones so you can visually watch signal impulses travel between organs.

Because `loadProgram` (`tissueEngine.ts:199`) updates only the fate map and signal channels without touching `alive` or the 4 morphogenetic poles, you can **hot-compile a brand-new program onto an already-bisected or punctured tissue** and watch the living cells immediately redifferentiate in place.

### Self-Stabilizing Signal Wave Propagation (`stepSignalCell`, `stepSignalGrid`)

For channel `k` (`src/core/tissueKernel.ts:435–550`), every live cell runs one simple local rule:
- **If I am differentiated as Organ `k` (`organs[i] === k`):**
  Evaluate `evalOp(op, in1Vals[i], in2Vals[i], constVal, inputVal)` directly on the upstream waves arriving at my cell, and emit `(val = result, hop = 0)`.
- **Otherwise (conductive cytoplasm / other organs):**
  Find the live neighbor with strictly minimum `0 <= nbHop < horizon` (`absorbSignalNeighbor`), and emit `(val = nbVal, hop = nbHop + 1)`.

### Inductive End-to-End Correctness Proof

Notice the exact structural duality with Layer 1! In `src/core/tissueKernel.dfy:1052–1211`, we define:

```dafny
predicate SignalCleanBelow(targetVal: int, cleanRadius: int, alive: seq<bool>, comp: seq<bool>, st: SignalGridOut)
{
  forall k :: 0 <= k < |alive| && alive[k] && comp[k] && st.hops[k] < cleanRadius ==> st.vals[k] == targetVal
}
```

Assuming upstream channels `in1, in2` have stabilized to `evalDAG[in1], evalDAG[in2]` across Organ `k` (`SourcesComputeTarget`, `tissueKernel.dfy:1066`):
1. **`SignalCleanBase` (`tissueKernel.dfy:1078`):** After **1 tick** from *any* corrupted signal memory, only actual Organ `k` cells can emit `hop == 0`, and they emit `targetVal`. So `SignalCleanBelow(targetVal, 1)` holds immediately.
2. **`SignalLyapunovStep` (`tissueKernel.dfy:1109`):** For `1 <= r < horizon`, `SignalCleanBelow(targetVal, r)` implies `SignalCleanBelow(targetVal, r + 1)` on the next tick—every corrupted signal wave is pushed outward by `+1` hop per tick!
3. **`Theorem_SignalWaveSelfStabilization` (`tissueKernel.dfy:1151`):** By induction on `t`, after `t` ticks every live cell in `comp` with `hop < t` holds the exact compiled value `targetVal = evalDAG[k]`.
4. **`Theorem_SignalWaveRerouting` (`tissueKernel.dfy:1183`):** Whenever a live neighbor has `hop = d < horizon`, a live cell achieves `hop <= d + 1` on the next tick—proving signals automatically flow around holes along shortest surviving paths.

By induction over the DAG's topological layers `0, 1, ..., L-1`, the entire cellular tissue converges to the exact high-level functional semantics `evalDAG` (`tissueKernel.ts:357`)!

---

## 5. Layer 4: Continuous Byzantine Radiation Masking

Layers 1–3 guarantee **asymptotic self-stabilization** once faults stop. What if radiation flips random cells *every* tick?

In `src/core/tissueKernel.ts:559–604`, we implement and verify three pure voting filters (`majority3`, `median3`, `majority5`). When **☢ Radiation** is enabled in the Observatory, `TissueEngine` passes each cell's signal and its 4 live von Neumann neighbors through `majority5` (`tissueEngine.ts:407–422`):

```ts
filtered[i] = majority5(vals[i], v0, v1, v2, v3);
```

`Theorem_ByzantineQuorumMasking` (`tissueKernel.dfy:1218`) proves that up to **2 simultaneous arbitrary corruptions** inside a 5-cell neighborhood are masked instantaneously with zero residual error—preventing scattered radiation spikes from corrupting downstream organs.

*(Try this in the UI: turn on **☢ Radiation: 4%** and toggle **🛡 majority5: ON / OFF** while watching the Convergence Trace sparkline!)*

---

## 6. The LemmaScript → Dafny Verification Workflow

LemmaScript uses a **two-file additions-only workflow** (`lemmascript.json`):

| File | Role |
|---|---|
| `src/core/tissueKernel.ts` | Executable TypeScript with `//@ pure`, `//@ requires`, `//@ ensures`, `//@ invariant`, `//@ decreases` annotations |
| `src/core/tissueKernel.dfy.gen` | Machine-generated by `lsc` from `tissueKernel.ts` (never edited by hand; acts as merge anchor) |
| `src/core/tissueKernel.dfy` | Starts as a copy of `.dfy.gen`, then adds pure multi-step proof models (`PoleRound`, `PoleSteps`, `SignalRound`, `SignalSteps`) and inductive theorems at the bottom |

A key bridge in `tissueKernel.dfy` is **`StepPoleGridMatchesRound` (`tissueKernel.dfy:647`)**:
- `stepPoleGrid` is compiled to an imperative Dafny `method` (matching the TypeScript `while` loop), whose postcondition proves every cell `k` matches `stepPoleCell(...)`.
- `PoleRound` is a pure functional `function` over `seq<int>` so Dafny can iterate it recursively in `PoleSteps(t, ...)` and run mathematical induction over time `t`.
- `StepPoleGridMatchesRound` proves `res == PoleRound(...)`, locking the multi-step temporal theorems directly onto the executable TypeScript loop.

Whenever you edit `src/core/tissueKernel.ts`, run:

```bash
# Regenerate .dfy.gen and 3-way merge into .dfy
lsc regen --backend=dafny --no-verify src/core/tissueKernel.ts

# Machine-check all proofs in Dafny
dafny verify src/core/tissueKernel.dfy

# Verify strictly additions-only diff (no modified generated lines, no assume/axioms)
lsc gen-check --backend=dafny src/core/tissueKernel.ts
```

---

## 7. Simulation Engine, Twin Overrides, & Zero-Build UI

### `TissueEngine` (`src/sim/tissueEngine.ts`)

Each call to `engine.step()` runs:
1. Optional mitosis (`stepMitosis`, growing new cells into adjacent void inside the superellipse dish) and radiation injection (`injectRadiation`).
2. **Layer 1:** 4 calls to `stepPoleGrid` (Head, Tail, Dorsal, Ventral) + 2 calls to `stepSignalGrid` (`spanAP`, `spanDV`).
3. **Layer 2:** `reclassifyAllOrgans()` using `morphCoordDiff` and `classifyOrganCell`.
4. **Layer 3:** `stepSignalGrid` for each compiled organ `0 .. N-1`.
   - **Per-Twin Inputs:** If you bisect the computer and click **Twin β** to give it a custom input (e.g., `x = 7` while **Twin α** has `x = 3`), `engine.step()` partitions live cells into closed connected components (`findConnectedComponents`) and calls the **exact verified `stepSignalGrid`** on each component's closed `mask` (`tissueEngine.ts:364–401`). Because `ComponentClosed` guarantees zero edges cross between fragments, running per-component masks is mathematically identical to a single global grid step.
5. **Layer 4:** Optional `majority5` pass during radiation.
6. **Formal Telemetry Oracle (`computeMetrics`, `tissueEngine.ts:570`):** Runs exact ground-truth BFS from each fragment's true poles, counts active Ghost Roots and their minimum distance `minGhostDist` (our live Lyapunov witness!), compares every cell's pole state and output signal waves against `evalDAG`, and populates `cellPoleError` / `cellSignalError` for the Proof Lens.

### Zero-Dependency Server (`scripts/serve.mjs`) & Canvas (`web/app.ts`)

`scripts/serve.mjs` is a 97-line Node HTTP server with zero dependencies. Whenever the browser requests any `.ts` file (`/app.ts`, `/src/sim/tissueEngine.ts`, `/src/core/tissueKernel.ts`), the server runs `stripTypeScriptTypes(source, { mode: 'strip' })` and responds with `application/javascript`.

In `web/app.ts`, the 60 FPS loop runs `stepsPerFrame` cellular ticks every other animation frame and paints the active lens:
- **1 · Anatomy & Signals:** Bioluminescent organ tiles colored by pipeline layer, highlighted wound membranes, quadratic dataflow arcs with traveling impulse beads, glowing `H`/`T`/`D`/`V` pole halos, and live centroid badges (`name=val`).
- **2 · Morphogen Fields:** Smooth Cyan→Indigo→Magenta `u` gradients with crisp `u`/`v` contour isolines.
- **3 · Signal Wavefront:** Single-channel hop ripples expanding outward from the selected organ, highlighting corrupted cells in crimson until flushed.
- **4 · Lyapunov Proof:** Formal verification X-ray—crimson for Ghost Roots, amber for unconverged poles, violet for unconverged signals, and emerald for provably converged cells.

---

## 8. Guided Experiments to Run in the Observatory

Start the server (`npm run dev`, open `http://127.0.0.1:4173`) and try these four experiments:

1. **Planarian Twin Computers:**
   Select **Horner Polynomial** → click **✂ Bisect Twins** → wait ~3s for both twins to converge → click **Twin β** in the *Living Computers* panel → change `x` from `4` to `7`. Watch **Twin α** output `out = 55` while **Twin β** independently computes `out = 136`!
2. **Watch a Lyapunov Proof Execute Live:**
   Switch to **4 · Lyapunov Proof** (`Key 4`) → click **⚡ Nuke Memory**. Watch the crimson Ghost-Root count stay high while `Lyapunov min_d` climbs `1 → 2 → … → 96`, then watch the entire sheet snap from crimson → amber (geodesic tree rebuild) → violet (signal wave cascade) → solid emerald (`100%`).
3. **Wound Rerouting:**
   Select **4-Wire Bitonic Sorter** → switch to **3 · Signal Wavefront** (`Key 3`) → pick channel `lo1` → click **◌ Punch Hole**. Watch the concentric hop wavefront literally bend around the circular scar while the sorted outputs `[17, 25, 42, 89]` heal back to green.
4. **Chimera Re-Grafting:**
   After bisecting into two twins, select **✚ Graft** (`Key R`) and draw a living tissue bridge connecting **Twin α** and **Twin β**. Watch the two competing Heads settle their deterministic morphogen duel and merge back into a single unified computer.

---

## 9. Extending Turing-Tissue

### Adding a New Verified Opcode (e.g., `xor` or `pow2`)

1. Add a new opcode branch to `evalOp` in [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts) (e.g., `if (op === 13) return x * x;`).
2. Add the opcode constant and parser entry to `OP`, `OP_NAMES`, and `PARSE_OP` in [`src/compiler/dsl.ts`](src/compiler/dsl.ts).
3. Regenerate and verify the Dafny proof:
   ```bash
   lsc regen --backend=dafny --no-verify src/core/tissueKernel.ts
   dafny verify src/core/tissueKernel.dfy
   lsc gen-check --backend=dafny src/core/tissueKernel.ts
   ```
4. Reload the browser and immediately use your new opcode in the Live Spatial DSL Compiler!

### Ideas for Next Radical Extensions

- **Hexagonal (6-Neighbor) Tissue:** Add `n4, n5` neighbor links to `stepPoleCell` and `stepSignalCell`—all four Lyapunov theorems carry over with two extra `absorb*Neighbor` folds, giving isotropic biological cell packing.
- **Self-Stabilizing Stateful Automata (Cyclic Programs):** Layer a verified self-stabilizing **phase clock / synchronizer** (Awerbuch α-synchronizer anchored at the Head pole) so organs can execute *recurrent* state machines (like a self-healing Fibonacci stream or Conway-inside-Turing-Tissue!) while surviving bisection.
- **Adversarial Contract Mutation Testing:** Mutate guards in `absorbPoleNeighbor` (e.g., drop `nbD < horizon` or `nbD >= 0`) and run `dafny verify` to watch Dafny pinpoint the exact Ghost-Root counterexample!

---

## 10. Further Reading

Turing-Tissue sits at the intersection of six research traditions. If you want to go deeper into the ideas behind each layer:

### Self-Stabilization & Distributed Spanning Trees (Layer 1 & Layer 3)
- **Edsger W. Dijkstra (1974)**, *"Self-stabilizing systems in spite of distributed control"*, *Communications of the ACM* 17(11), 643–644 — the 2-page paper that founded self-stabilization: recovering to legitimate states from *arbitrary* initial corruption without external reset.
- **Yehuda Afek, Shay Kutten, & Moti Yung (1990 / 1997)**, *"Memory-Efficient Self-Stabilizing Protocols for General Networks"* (*WDAG '90*) and *"The Local Detection Paradigm and Its Application to Self-Stabilization"* (*Theoretical Computer Science* 186) — foundational techniques for self-stabilizing leader election and spanning-tree construction without ghost-root deadlocks.
- **Shlomi Dolev (2000)**, *Self-Stabilization*, MIT Press — the canonical textbook covering self-stabilizing BFS trees, bounded-horizon flushing, Lyapunov convergence variants, and fault containment.

### Morphogenesis, Positional Information, & Planarian Regeneration (Layer 2)
- **Alan M. Turing (1952)**, *"The Chemical Basis of Morphogenesis"*, *Philosophical Transactions of the Royal Society B* 237(641), 37–72 — how local diffusion and reaction break symmetry to create global biological pattern from uniform tissue.
- **Lewis Wolpert (1969)**, *"Positional Information and the Spatial Pattern of Cellular Differentiation"*, *Journal of Theoretical Biology* 25(1), 1–47 — introduces the **French-Flag Model**, showing how cells read local morphogen gradients to differentiate into scale-invariant proportional organs.
- **Michael Levin (2021)**, *"Bioelectric signaling: Reprogrammable circuits underlying embryogenesis, regeneration, and cancer"*, *Cell* 184(8), 1971–1989 — explores bioelectric polarity networks in planarians and how anatomical body plans compute, store, and regenerate target morphology after surgical bisection.

### Amorphous, Spatial, & Aggregate Computing (Layers 1–3 as a Programming Paradigm)
- **Harold Abelson, Don Allen, Daniel Coore, Chris Hanson, George Homsy, Thomas F. Knight Jr., Radhika Nagpal, Erik Rauch, Gerald Jay Sussman, & Ron Weiss (2000)**, *"Amorphous Computing"*, *Communications of the ACM* 43(5), 74–82 — the classic MIT manifesto on compiling global computations onto irregular, coordinate-free sheets of unreliable local agents using gradients.
- **Radhika Nagpal (2002)**, *"Programmable Self-Assembly Using Biologically-Inspired Multiagent Control"*, *AAMAS '02* — compiles high-level geometric specifications (Origami Shape Language) into local morphogen-gradient cellular programs.
- **Mirko Viroli, Jacob Beal, Ferruccio Damiani, Giorgio Audrito, Roberto Casadei, & Danilo Pianini (2019)**, *"From Distributed Coordination to Field Calculus and Aggregate Computing"*, *Journal of Logical and Algebraic Methods in Programming* 109 — formalizes self-stabilizing spatial combinators (`G` gradient, `C` collect, `T` time) that compose into provably self-stabilizing distributed systems.

### Neural Cellular Automata (Learned vs. Formally Compiled Morphogenesis)
- **Alexander Mordvintsev, Ettore Randazzo, Eyvind Niklasson, & Michael Levin (2020)**, *"Growing Neural Cellular Automata"*, *Distill* — trains differentiable cellular update rules via gradient descent to grow and regenerate target images; a fascinating counterpoint to Turing-Tissue, where regeneration is *compiled and machine-checked* rather than learned empirically.

### Byzantine Fault Masking & Reliable Cellular Computation (Layer 4)
- **John von Neumann (1956)**, *"Probabilistic Logics and the Synthesis of Reliable Organisms from Unreliable Components"*, *Automata Studies* (Annals of Mathematics Studies 34) — the original mathematical blueprint for building reliable computation out of noisy local gates via majority multiplexing (`majority3` / `majority5`).
- **Leslie Lamport, Robert Shostak, & Marshall Pease (1982)**, *"The Byzantine Generals Problem"*, *ACM TOPLAS* 4(3), 382–401 — the classic analysis of quorum thresholds for masking arbitrary adversarial corruption.

### Machine-Checked Verification Layer (Dafny, Verified Protocols, & LemmaScript)
- **K. Rustan M. Leino (2010 / 2023)**, *"Dafny: An Automatic Program Verifier for Functional Correctness"* (*LPAR-16*) and *Program Proofs* (MIT Press, 2023) — the SMT-backed verifier and inductive proof idioms behind `src/core/tissueKernel.dfy`.
- **Chris Hawblitzel, Jon Howell, Manos Kapritsos, Jacob R. Lorch, Bryan Parno, Michael L. Roberts, Srinath Setty, & Brian Zill (2015)**, *"IronFleet: Proving Practical Distributed Systems Correct"*, *SOSP '15* — landmark Dafny verification of executable distributed protocols bridging state-machine refinement and liveness proofs.
- **James R. Wilcox, Doug Woos, Pavel Panchekha, Zachary Tatlock, Xi Wang, Michael D. Ernst, & Thomas Anderson (2015)**, *"Verdi: A Framework for Implementing and Formally Verifying Distributed Systems"*, *PLDI '15* — verified protocol composition and fault-model lifting for executable distributed systems.
- **LemmaScript** (`midspiral/LemmaScript`) — the TypeScript verification toolchain compiling `//@` contracts in `src/core/tissueKernel.ts` to Dafny and Lean 4 with an additions-only proof discipline so the exact verified code executes in the browser.
