# Turing-Tissue

[![LemmaScript verified](https://github.com/metareflection/turing-tissue/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/metareflection/turing-tissue/actions/workflows/verify.yml)

> **Verified Self-Healing Spatial Computing** — compile high-level dataflow programs into a 2D sheet of identical, coordinate-free cells communicating only via local gradients, backed by machine-checked Dafny self-stabilization proofs.

Live Observatory: **[turing-tissue.metareflection.club](https://turing-tissue.metareflection.club)** · **[TUTORIAL.md](TUTORIAL.md)** · **[ARCHITECTURE.md](ARCHITECTURE.md)**

*Dijkstra's Self-Stabilization (1974) × Alan Turing's Morphogenesis (1952) × Lewis Wolpert's French-Flag Model (1969) × Michael Levin's Planarian Regeneration.*

---

## What Happens When You Run It

- **Zero-GPS Self-Organization:** Cells have no global coordinates and no central coordinator—only immutable local polarity potentials and 4 von Neumann neighbor links. Each connected tissue fragment spontaneously elects four organizing poles (**Head**, **Tail**, **Dorsal**, **Ventral**), propagates exact pole-to-pole geodesic spans, and recovers an undistorted `[0..1000] × [0..1000]` body plan via Manhattan geodesic cancellation (`morphCoordDiff`).
- **Planarian Bisection (Twin Computers):** Slice the living computer right down the middle with the **Scalpel** (or click **✂ Bisect Twins**). Both severed halves flush each other's ghost roots, spontaneously grow a new Head or Tail on the cut face, proportionally re-differentiate every compiled organ, and become **two independent working computers** (click either Twin card to feed it distinct inputs!).
- **Surgical Wound Rerouting:** Punch a hole straight through the middle of a running 4-wire sorting network. Signal waves route automatically around the scar along shortest surviving paths, adjacent tissue re-differentiates into displaced gates, and the outputs heal back to exact sorted order.
- **Adversarial Memory Nuke & Lyapunov Flushing:** Click **⚡ Nuke Memory** (or paint with the **Chaos** brush) to inject fake super-high Ghost Roots (`dist = 0`) and garbage signal values into every live cell. Switch to the **Lyapunov Proof** lens (`Key 4`) to watch the proven Lyapunov distance witness strictly climb `+1/tick` until every ghost root is annihilated in `≤ H + 1` ticks.
- **Chimera Re-Grafting & Mitosis:** Paint a living cell bridge across two twins with **✚ Graft** and watch their rival organizers resolve a deterministic morphogen duel to re-unify into a single coherent organism—or toggle **🧬 Mitosis** to watch wounds physically regrow.
- **Live Spatial DSL Compiler:** Edit or write your own DAG program right in the Observatory sidebar (`add`, `sub`, `mul`, `min`, `max`, `absdiff`, `avg`, `gt`, `eq`, `mod`, `clamp`) and hot-compile it onto the living tissue without resetting its geometry.

---

## Machine-Checked Formal Guarantees (LemmaScript → Dafny 4.11)

The live browser canvas directly executes the **exact TypeScript kernel** in [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts)—where all 7 self-stabilization theorem lemmas are declared directly in TypeScript and discharged via LemmaScript into [`src/core/tissueKernel.dfy`](src/core/tissueKernel.dfy) (**99 verified, 0 errors**, strictly additions-only, zero `assume`, zero axioms):

| TS Lemma / Contract | Proven Guarantee |
|---|---|
| `theorem_ghostRootEradication` | From *any* arbitrary corrupted state (including fake `dist = 0` or negative distances), every Ghost Root's minimum distance across any closed component strictly increases `+1/tick` and is 100% annihilated in `≤ horizon + 1` ticks. |
| `theorem_trueHeadAnchoring` & `theorem_geodesicPathConvergence` | Once ghost roots flush, the true maximal cell in every fragment locks permanently to `(bioId, 0)` and every cell reachable along a surviving live path of length `L ≤ horizon` converges to `root == bioIds[head]` with `dist ≤ L` within `(horizon + 2) + L` ticks from arbitrary `st0`. |
| `theorem_planarianBisection` | Severing the tissue into disjoint components `compA`, `compB` guarantees *both* halves flush foreign roots independently and elect their own distinct Heads in `≤ horizon + 2` ticks. |
| `morphCoordDiff` & `classifyOrganCell` | Manhattan geodesic cancellation `(dA - dB + span) · 500 / span` guarantees bounded `[0..1000]` coordinates anchored to `0` at Pole A, `500` at midpoint, and `1000` at Pole B. |
| `theorem_signalWaveSelfStabilization` & `theorem_signalPathConvergence` | From *any* corrupted signal state, any cell reachable along a surviving live path of length `L < horizon` around wounds from an Organ-`k` cell achieves `hop ≤ L` and exact `val == targetVal` in `L + 1` ticks. |
| `isValidDAG` & `evalDAG` | Validates topological acyclicity and establishes exact functional reference semantics for every compiled organ. |
| `theorem_byzantineQuorumMasking` | `majority3`, `median3`, and `majority5` mask 1-of-3 and 2-of-5 unbounded Byzantine faults with zero residual error. |

---

## Running & Verifying Locally

Zero external `node_modules` required (uses Node.js ≥ 22 built-in TypeScript type stripping, plus `lsc` & `dafny` for verification):

```bash
# 1. Launch the interactive Surgical Observatory (http://127.0.0.1:4173)
npm run dev

# 2. Build a subpath-safe static site into dist/ (for GitHub Pages, Cloudflare Pages, etc.)
npm run build

# 3. Run the 10-scenario self-stabilization & surgical survival test suite
npm test

# 4. Re-verify the Dafny proofs & LemmaScript additions-only invariant
lsc check src/core/tissueKernel.ts
```

## Architecture

- [`src/core/tissueKernel.ts`](src/core/tissueKernel.ts) — Formally verified local cellular transition functions (Layer 1–4)
- [`src/core/tissueKernel.dfy`](src/core/tissueKernel.dfy) — Generated Dafny model + additions-only multi-step self-stabilization theorems
- [`src/compiler/dsl.ts`](src/compiler/dsl.ts) — High-level Tissue DSL parser, `isValidDAG` checker, and 2D morphogenetic fate-map compiler
- [`src/sim/tissueEngine.ts`](src/sim/tissueEngine.ts) — Live 2D grid runner, surgical interventions, and formal Lyapunov/oracle telemetry
- [`web/index.html`](web/index.html), [`web/style.css`](web/style.css), [`web/app.ts`](web/app.ts) — Bioluminescent Microscopy Observatory UI
- [`scripts/serve.mjs`](scripts/serve.mjs) — Zero-dependency ES Module dev server stripping TypeScript on the fly
- [`test/verify_and_test.ts`](test/verify_and_test.ts) — End-to-end automated survival & formal-oracle tests
