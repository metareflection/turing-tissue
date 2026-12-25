//@ backend dafny

// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Formally Verified Self-Healing Spatial Computing Kernel
//
// Every local cellular transition AND every self-stabilization theorem
// statement lives in this TypeScript file and is machine-checked via
// LemmaScript → Dafny (`lsc check src/core/tissueKernel.ts`).
//
// Five sections:
//   1. Layer 1 — Self-Stabilizing Morphogenetic Pole Election (`stepPoleGrid`)
//   2. Layer 2 — Scale-Invariant French-Flag Morphogenesis (`morphCoordDiff`)
//   3. Layer 3 — Compiled Spatial DAG Semantics & Signal Waves (`stepSignalGrid`)
//   4. Layer 4 — Local Byzantine Quorum Masking (`majority3`/`median3`/`majority5`)
//   5. Self-Stabilization Predicates, Multi-Step Iterators, & Theorem Lemmas
//      (TypeScript lemma functions returning `true` with all specs in
//      `//@ requires` / `//@ ensures`, discharged in `tissueKernel.dfy`).
// ═══════════════════════════════════════════════════════════════════════════

export interface PoleCellOut {
  root: number;
  dist: number;
}

export interface SignalCellOut {
  val: number;
  hop: number;
}

export interface PoleGridOut {
  roots: number[];
  dists: number[];
}

export interface SignalGridOut {
  vals: number[];
  hops: number[];
}

// ═══════════════════════════════════════════════════════════════════════════
// LAYER 1: Self-Stabilizing Morphogenetic Pole Election
// ═══════════════════════════════════════════════════════════════════════════

/** True iff candidate (r1, d1) strictly improves on (r2, d2). */
//@ pure
export function poleBetter(r1: number, d1: number, r2: number, d2: number): boolean {
  return r1 > r2 || (r1 === r2 && d1 < d2);
}

/**
 * Pure helper combining current best (bestR, bestD) with one neighbor
 * offering (nbR, nbD) if alive and strictly below horizon.
 */
//@ pure
export function absorbPoleNeighbor(
  bestR: number,
  bestD: number,
  nbAlive: boolean,
  nbR: number,
  nbD: number,
  horizon: number,
): PoleCellOut {
  //@ requires bestD >= 0 && bestD <= horizon
  //@ requires horizon >= 1
  //@ ensures \result.root >= bestR
  //@ ensures \result.dist >= 0 && \result.dist <= horizon
  //@ ensures \result.dist === 0 ==> \result.root === bestR && bestD === 0
  //@ ensures \result.root === bestR ==> \result.dist <= bestD
  if (nbAlive && nbD >= 0 && nbD < horizon) {
    const candD = nbD + 1;
    if (poleBetter(nbR, candD, bestR, bestD)) {
      return { root: nbR, dist: candD };
    }
  }
  return { root: bestR, dist: bestD };
}

/**
 * Local cellular transition for ONE organizing pole (Head, Tail, Dorsal, or
 * Ventral) at a single cell with 4 von Neumann neighbors.
 *
 * Key verified properties:
 *   - Bounds:            0 <= dist <= horizon and root >= myBioId (live cells)
 *   - Zero Authenticity: live cell outputs dist === 0 <==> root === myBioId
 *   - Ghost Progress:    if root !== myBioId, cell strictly inherited (root, nbD+1)
 *                        from an eligible live neighbor with 0 <= nbD < horizon.
 */
//@ pure
export function stepPoleCell(
  myAlive: boolean,
  myBioId: number,
  a0: boolean, r0: number, d0: number,
  a1: boolean, r1: number, d1: number,
  a2: boolean, r2: number, d2: number,
  a3: boolean, r3: number, d3: number,
  horizon: number,
): PoleCellOut {
  //@ requires horizon >= 1
  //@ ensures \result.dist >= 0 && \result.dist <= horizon
  //@ ensures myAlive ==> \result.root >= myBioId
  //@ ensures myAlive ==> (\result.dist === 0 <==> \result.root === myBioId)
  //@ ensures (myAlive && \result.root !== myBioId) ==> \result.dist >= 1
  //@ ensures (myAlive && \result.root !== myBioId) ==> ((a0 && d0 >= 0 && d0 < horizon && r0 === \result.root && d0 + 1 === \result.dist) || (a1 && d1 >= 0 && d1 < horizon && r1 === \result.root && d1 + 1 === \result.dist) || (a2 && d2 >= 0 && d2 < horizon && r2 === \result.root && d2 + 1 === \result.dist) || (a3 && d3 >= 0 && d3 < horizon && r3 === \result.root && d3 + 1 === \result.dist))
  if (!myAlive) {
    return { root: myBioId, dist: horizon };
  }
  const s0 = absorbPoleNeighbor(myBioId, 0, a0, r0, d0, horizon);
  const s1 = absorbPoleNeighbor(s0.root, s0.dist, a1, r1, d1, horizon);
  const s2 = absorbPoleNeighbor(s1.root, s1.dist, a2, r2, d2, horizon);
  const s3 = absorbPoleNeighbor(s2.root, s2.dist, a3, r3, d3, horizon);
  return s3;
}

/** Safely reads neighbor liveness when neighbor index may be -1 (border). */
//@ pure
export function nbAliveAt(alive: boolean[], idx: number): boolean {
  //@ requires -1 <= idx && idx < alive.length
  return idx >= 0 && alive[idx];
}

/** Safely reads neighbor integer register when neighbor index may be -1 (border). */
//@ pure
export function nbIntAt(arr: number[], idx: number): number {
  //@ requires -1 <= idx && idx < arr.length
  return idx >= 0 ? arr[idx] : 0;
}

/**
 * One synchronous cellular round of Pole Election over an arbitrary 4-neighbor
 * tissue graph (arbitrary holes, cuts, disconnected fragments).
 *
 * Marked `//@ pure` + `//@ inline-ensures` so it compiles as a Dafny
 * `function by method` — the exact executable loop is verified directly against
 * its cellwise functional semantics and can be iterated inside TS theorem specs.
 */
//@ pure
export function stepPoleGrid(
  alive: boolean[],
  bioIds: number[],
  roots: number[],
  dists: number[],
  n0: number[],
  n1: number[],
  n2: number[],
  n3: number[],
  horizon: number,
): PoleGridOut {
  //@ requires alive.length === bioIds.length
  //@ requires alive.length === roots.length
  //@ requires alive.length === dists.length
  //@ requires alive.length === n0.length
  //@ requires alive.length === n1.length
  //@ requires alive.length === n2.length
  //@ requires alive.length === n3.length
  //@ requires horizon >= 1
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n0[k] && n0[k] < alive.length)
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n1[k] && n1[k] < alive.length)
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n2[k] && n2[k] < alive.length)
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n3[k] && n3[k] < alive.length)
  //@ ensures \result.roots.length === alive.length
  //@ ensures \result.dists.length === alive.length
  //@ ensures forall(k, 0 <= k && k < alive.length ==> 0 <= \result.dists[k] && \result.dists[k] <= horizon)
  //@ ensures forall(k, 0 <= k && k < alive.length && alive[k] ==> \result.roots[k] >= bioIds[k])
  //@ ensures forall(k, 0 <= k && k < alive.length && alive[k] ==> (\result.dists[k] === 0 <==> \result.roots[k] === bioIds[k]))
  //@ ensures forall(k, 0 <= k && k < alive.length ==> \result.roots[k] === stepPoleCell(alive[k], bioIds[k], nbAliveAt(alive, n0[k]), nbIntAt(roots, n0[k]), nbIntAt(dists, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(roots, n1[k]), nbIntAt(dists, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(roots, n2[k]), nbIntAt(dists, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(roots, n3[k]), nbIntAt(dists, n3[k]), horizon).root)
  //@ ensures forall(k, 0 <= k && k < alive.length ==> \result.dists[k] === stepPoleCell(alive[k], bioIds[k], nbAliveAt(alive, n0[k]), nbIntAt(roots, n0[k]), nbIntAt(dists, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(roots, n1[k]), nbIntAt(dists, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(roots, n2[k]), nbIntAt(dists, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(roots, n3[k]), nbIntAt(dists, n3[k]), horizon).dist)
  //@ type i nat

  const len = alive.length;
  const nextRoots: number[] = [];
  const nextDists: number[] = [];
  let i = 0;

  while (i < len) {
    //@ invariant 0 <= i && i <= len
    //@ invariant nextRoots.length === i
    //@ invariant nextDists.length === i
    //@ invariant forall(k, 0 <= k && k < i ==> 0 <= nextDists[k] && nextDists[k] <= horizon)
    //@ invariant forall(k, 0 <= k && k < i && alive[k] ==> nextRoots[k] >= bioIds[k])
    //@ invariant forall(k, 0 <= k && k < i && alive[k] ==> (nextDists[k] === 0 <==> nextRoots[k] === bioIds[k]))
    //@ invariant forall(k, 0 <= k && k < i ==> nextRoots[k] === stepPoleCell(alive[k], bioIds[k], nbAliveAt(alive, n0[k]), nbIntAt(roots, n0[k]), nbIntAt(dists, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(roots, n1[k]), nbIntAt(dists, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(roots, n2[k]), nbIntAt(dists, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(roots, n3[k]), nbIntAt(dists, n3[k]), horizon).root)
    //@ invariant forall(k, 0 <= k && k < i ==> nextDists[k] === stepPoleCell(alive[k], bioIds[k], nbAliveAt(alive, n0[k]), nbIntAt(roots, n0[k]), nbIntAt(dists, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(roots, n1[k]), nbIntAt(dists, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(roots, n2[k]), nbIntAt(dists, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(roots, n3[k]), nbIntAt(dists, n3[k]), horizon).dist)
    //@ decreases len - i

    const out = stepPoleCell(
      alive[i],
      bioIds[i],
      nbAliveAt(alive, n0[i]), nbIntAt(roots, n0[i]), nbIntAt(dists, n0[i]),
      nbAliveAt(alive, n1[i]), nbIntAt(roots, n1[i]), nbIntAt(dists, n1[i]),
      nbAliveAt(alive, n2[i]), nbIntAt(roots, n2[i]), nbIntAt(dists, n2[i]),
      nbAliveAt(alive, n3[i]), nbIntAt(roots, n3[i]), nbIntAt(dists, n3[i]),
      horizon,
    );
    nextRoots.push(out.root);
    nextDists.push(out.dist);
    i = i + 1;
  }

  return { roots: nextRoots, dists: nextDists };
}

// ═══════════════════════════════════════════════════════════════════════════
// LAYER 2: Scale-Invariant French-Flag Morphogenesis
// ═══════════════════════════════════════════════════════════════════════════

/** Normalized ratio morphogen coordinate in [0..1000] from pole distances (dA, dB). */
//@ pure
export function morphCoord(dA: number, dB: number): number {
  //@ requires dA >= 0 && dB >= 0
  //@ ensures 0 <= \result && \result <= 1000
  //@ ensures (dA === 0 && dB > 0) ==> \result === 0
  //@ ensures (dB === 0 && dA > 0) ==> \result === 1000
  const total = dA + dB;
  if (total === 0) return 0;
  return Math.floor((dA * 1000) / total);
}

/**
 * Exact geodesic-difference morphogen coordinate in [0..1000].
 *
 * Uses Manhattan triangle-inequality cancellation (`dA - dB` eliminates
 * orthogonal distance bias), recovering undistorted [0..1000]^2 body plans
 * across rectangles, ovals, and bisected fragments using only local distances
 * `(dA, dB)` and the self-stabilized pole-to-pole span `span = dA(PoleB)`.
 */
//@ pure
export function morphCoordDiff(dA: number, dB: number, span: number): number {
  //@ requires dA >= 0 && dB >= 0
  //@ ensures 0 <= \result && \result <= 1000
  //@ ensures (span > 0 && dA === 0 && dB === span) ==> \result === 0
  //@ ensures (span > 0 && dB === 0 && dA === span) ==> \result === 1000
  //@ ensures (span > 0 && dA === dB) ==> \result === 500
  if (span <= 0) {
    return morphCoord(dA, dB);
  }
  const num = dA - dB + span;
  if (num <= 0) return 0;
  if (num >= 2 * span) return 1000;
  return Math.floor((num * 500) / span);
}

/** Maps a normalized coordinate in [0..1000] into `numBins >= 1` French-Flag bins. */
//@ pure
export function frenchFlagBin(coord: number, numBins: number): number {
  //@ requires 0 <= coord && coord <= 1000
  //@ requires numBins >= 1
  //@ ensures 0 <= \result && \result < numBins
  //@ ensures coord === 0 ==> \result === 0
  //@ ensures coord === 1000 ==> \result === numBins - 1
  if (coord === 1000) return numBins - 1;
  return Math.floor((coord * numBins) / 1001);
}

/**
 * Classifies a cell at morphogenetic coordinates (u, v) in [0..1000]^2 into
 * its compiled organ ID from the program's 2D fate map, or -1 for cytoplasm.
 */
export function classifyOrganCell(
  u: number,
  v: number,
  uMin: number[],
  uMax: number[],
  vMin: number[],
  vMax: number[],
): number {
  //@ requires 0 <= u && u <= 1000
  //@ requires 0 <= v && v <= 1000
  //@ requires uMin.length === uMax.length
  //@ requires uMin.length === vMin.length
  //@ requires uMin.length === vMax.length
  //@ ensures -1 <= \result && \result < uMin.length
  //@ ensures \result >= 0 ==> (uMin[\result] <= u && u <= uMax[\result] && vMin[\result] <= v && v <= vMax[\result])
  //@ type i nat
  let i = 0;
  while (i < uMin.length) {
    //@ invariant 0 <= i && i <= uMin.length
    //@ decreases uMin.length - i
    if (uMin[i] <= u && u <= uMax[i] && vMin[i] <= v && v <= vMax[i]) {
      return i;
    }
    i = i + 1;
  }
  return -1;
}

// ═══════════════════════════════════════════════════════════════════════════
// LAYER 3: Compiled Spatial DAG Semantics & Self-Stabilizing Signal Waves
// ═══════════════════════════════════════════════════════════════════════════

/** Total, deterministic ALU evaluation for a compiled organ opcode. */
//@ pure
export function evalOp(op: number, x: number, y: number, constVal: number, inputVal: number): number {
  if (op === 0) return inputVal;               // INPUT
  if (op === 1) return constVal;               // CONST
  if (op === 2) return x + y;                  // ADD
  if (op === 3) return x - y;                  // SUB
  if (op === 4) return x * y;                  // MUL
  if (op === 5) return x <= y ? x : y;         // MIN
  if (op === 6) return x >= y ? x : y;         // MAX
  if (op === 7) return x >= y ? x - y : y - x; // ABS_DIFF
  if (op === 8) return Math.floor((x + y) / 2); // AVG
  if (op === 9) return x > y ? 1 : 0;          // CMP_GT
  if (op === 10) return x === y ? 1 : 0;       // EQ
  if (op === 11) {                             // SAFE_MOD
    const m = y > 0 ? y : 1;
    return x - Math.floor(x / m) * m;
  }
  return x >= y ? x - y : 0;                   // CLAMP_SUB (default op 12)
}

/** Checks that a compiled Tissue Program is a topologically ordered DAG. */
export function isValidDAG(ops: number[], in1: number[], in2: number[]): boolean {
  //@ requires ops.length === in1.length && ops.length === in2.length
  //@ ensures \result <==> forall(k, 0 <= k && k < ops.length ==> (ops[k] <= 1 || (0 <= in1[k] && in1[k] < k && 0 <= in2[k] && in2[k] < k)))
  //@ type i nat
  let i = 0;
  while (i < ops.length) {
    //@ invariant 0 <= i && i <= ops.length
    //@ invariant forall(k, 0 <= k && k < i ==> (ops[k] <= 1 || (0 <= in1[k] && in1[k] < k && 0 <= in2[k] && in2[k] < k)))
    //@ decreases ops.length - i
    if (ops[i] > 1) {
      if (in1[i] < 0 || in1[i] >= i || in2[i] < 0 || in2[i] >= i) {
        return false;
      }
    }
    i = i + 1;
  }
  return true;
}

/** Reference high-level functional interpreter for a compiled Tissue Program. */
export function evalDAG(
  ops: number[],
  in1: number[],
  in2: number[],
  consts: number[],
  inputs: number[],
): number[] {
  //@ requires ops.length === in1.length
  //@ requires ops.length === in2.length
  //@ requires ops.length === consts.length
  //@ requires ops.length === inputs.length
  //@ requires forall(k, 0 <= k && k < ops.length ==> (ops[k] <= 1 || (0 <= in1[k] && in1[k] < k && 0 <= in2[k] && in2[k] < k)))
  //@ ensures \result.length === ops.length
  //@ ensures forall(k, 0 <= k && k < ops.length ==> (ops[k] <= 1 ==> \result[k] === evalOp(ops[k], 0, 0, consts[k], inputs[k])))
  //@ ensures forall(k, 0 <= k && k < ops.length ==> (ops[k] > 1 ==> \result[k] === evalOp(ops[k], \result[in1[k]], \result[in2[k]], consts[k], inputs[k])))
  //@ type i nat

  const vals: number[] = [];
  let i = 0;
  while (i < ops.length) {
    //@ invariant 0 <= i && i <= ops.length
    //@ invariant vals.length === i
    //@ invariant forall(k, 0 <= k && k < i ==> (ops[k] <= 1 ==> vals[k] === evalOp(ops[k], 0, 0, consts[k], inputs[k])))
    //@ invariant forall(k, 0 <= k && k < i ==> (ops[k] > 1 ==> vals[k] === evalOp(ops[k], vals[in1[k]], vals[in2[k]], consts[k], inputs[k])))
    //@ decreases ops.length - i

    if (ops[i] <= 1) {
      vals.push(evalOp(ops[i], 0, 0, consts[i], inputs[i]));
    } else {
      vals.push(evalOp(ops[i], vals[in1[i]], vals[in2[i]], consts[i], inputs[i]));
    }
    i = i + 1;
  }
  return vals;
}

/** Pure helper absorbing one neighbor's signal (nbVal, nbHop) into minimum-hop wave. */
//@ pure
export function absorbSignalNeighbor(
  bestVal: number,
  bestHop: number,
  nbAlive: boolean,
  nbVal: number,
  nbHop: number,
  horizon: number,
): SignalCellOut {
  //@ requires bestHop >= 1 && bestHop <= horizon
  //@ requires horizon >= 1
  //@ ensures \result.hop >= 1 && \result.hop <= horizon
  //@ ensures \result.hop <= bestHop
  //@ ensures (\result.hop === bestHop && \result.val === bestVal) || (nbAlive && nbHop >= 0 && nbHop < horizon && \result.hop === nbHop + 1 && \result.val === nbVal)
  if (nbAlive && nbHop >= 0 && nbHop < horizon) {
    const candHop = nbHop + 1;
    if (candHop < bestHop) {
      return { val: nbVal, hop: candHop };
    }
  }
  return { val: bestVal, hop: bestHop };
}

/**
 * Local cellular transition for ONE signal channel k at a single cell.
 *
 * - Differentiated organ-k cells emit `(sourceVal, hop = 0)`.
 * - Other live cells relay the strictly shortest live neighbor wave `(nbVal, nbHop + 1)`.
 */
//@ pure
export function stepSignalCell(
  myAlive: boolean,
  isSource: boolean,
  sourceVal: number,
  a0: boolean, v0: number, h0: number,
  a1: boolean, v1: number, h1: number,
  a2: boolean, v2: number, h2: number,
  a3: boolean, v3: number, h3: number,
  horizon: number,
): SignalCellOut {
  //@ requires horizon >= 1
  //@ ensures \result.hop >= 0 && \result.hop <= horizon
  //@ ensures myAlive ==> (\result.hop === 0 <==> isSource)
  //@ ensures (myAlive && isSource) ==> (\result.val === sourceVal && \result.hop === 0)
  //@ ensures (myAlive && !isSource && \result.hop < horizon) ==> ((a0 && h0 >= 0 && h0 < horizon && v0 === \result.val && h0 + 1 === \result.hop) || (a1 && h1 >= 0 && h1 < horizon && v1 === \result.val && h1 + 1 === \result.hop) || (a2 && h2 >= 0 && h2 < horizon && v2 === \result.val && h2 + 1 === \result.hop) || (a3 && h3 >= 0 && h3 < horizon && v3 === \result.val && h3 + 1 === \result.hop))
  if (!myAlive) {
    return { val: 0, hop: horizon };
  }
  if (isSource) {
    return { val: sourceVal, hop: 0 };
  }
  const s0 = absorbSignalNeighbor(0, horizon, a0, v0, h0, horizon);
  const s1 = absorbSignalNeighbor(s0.val, s0.hop, a1, v1, h1, horizon);
  const s2 = absorbSignalNeighbor(s1.val, s1.hop, a2, v2, h2, horizon);
  const s3 = absorbSignalNeighbor(s2.val, s2.hop, a3, v3, h3, horizon);
  return s3;
}

/**
 * One synchronous cellular round for signal channel `chanId` over the tissue.
 * Compiled as a Dafny `function by method` so `signalSteps` and TS theorems
 * reason directly over the exact executable loop.
 */
//@ pure
export function stepSignalGrid(
  alive: boolean[],
  organs: number[],
  chanId: number,
  op: number,
  constVal: number,
  inputVal: number,
  in1Vals: number[],
  in2Vals: number[],
  vals: number[],
  hops: number[],
  n0: number[],
  n1: number[],
  n2: number[],
  n3: number[],
  horizon: number,
): SignalGridOut {
  //@ requires alive.length === organs.length
  //@ requires alive.length === in1Vals.length
  //@ requires alive.length === in2Vals.length
  //@ requires alive.length === vals.length
  //@ requires alive.length === hops.length
  //@ requires alive.length === n0.length
  //@ requires alive.length === n1.length
  //@ requires alive.length === n2.length
  //@ requires alive.length === n3.length
  //@ requires horizon >= 1
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n0[k] && n0[k] < alive.length)
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n1[k] && n1[k] < alive.length)
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n2[k] && n2[k] < alive.length)
  //@ requires forall(k, 0 <= k && k < alive.length ==> -1 <= n3[k] && n3[k] < alive.length)
  //@ ensures \result.vals.length === alive.length
  //@ ensures \result.hops.length === alive.length
  //@ ensures forall(k, 0 <= k && k < alive.length ==> 0 <= \result.hops[k] && \result.hops[k] <= horizon)
  //@ ensures forall(k, 0 <= k && k < alive.length && alive[k] ==> (\result.hops[k] === 0 <==> organs[k] === chanId))
  //@ ensures forall(k, 0 <= k && k < alive.length && alive[k] && organs[k] === chanId ==> \result.vals[k] === evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal))
  //@ ensures forall(k, 0 <= k && k < alive.length ==> \result.vals[k] === stepSignalCell(alive[k], organs[k] === chanId, evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal), nbAliveAt(alive, n0[k]), nbIntAt(vals, n0[k]), nbIntAt(hops, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(vals, n1[k]), nbIntAt(hops, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(vals, n2[k]), nbIntAt(hops, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(vals, n3[k]), nbIntAt(hops, n3[k]), horizon).val)
  //@ ensures forall(k, 0 <= k && k < alive.length ==> \result.hops[k] === stepSignalCell(alive[k], organs[k] === chanId, evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal), nbAliveAt(alive, n0[k]), nbIntAt(vals, n0[k]), nbIntAt(hops, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(vals, n1[k]), nbIntAt(hops, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(vals, n2[k]), nbIntAt(hops, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(vals, n3[k]), nbIntAt(hops, n3[k]), horizon).hop)
  //@ type i nat

  const len = alive.length;
  const nextVals: number[] = [];
  const nextHops: number[] = [];
  let i = 0;

  while (i < len) {
    //@ invariant 0 <= i && i <= len
    //@ invariant nextVals.length === i
    //@ invariant nextHops.length === i
    //@ invariant forall(k, 0 <= k && k < i ==> 0 <= nextHops[k] && nextHops[k] <= horizon)
    //@ invariant forall(k, 0 <= k && k < i && alive[k] ==> (nextHops[k] === 0 <==> organs[k] === chanId))
    //@ invariant forall(k, 0 <= k && k < i && alive[k] && organs[k] === chanId ==> nextVals[k] === evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal))
    //@ invariant forall(k, 0 <= k && k < i ==> nextVals[k] === stepSignalCell(alive[k], organs[k] === chanId, evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal), nbAliveAt(alive, n0[k]), nbIntAt(vals, n0[k]), nbIntAt(hops, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(vals, n1[k]), nbIntAt(hops, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(vals, n2[k]), nbIntAt(hops, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(vals, n3[k]), nbIntAt(hops, n3[k]), horizon).val)
    //@ invariant forall(k, 0 <= k && k < i ==> nextHops[k] === stepSignalCell(alive[k], organs[k] === chanId, evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal), nbAliveAt(alive, n0[k]), nbIntAt(vals, n0[k]), nbIntAt(hops, n0[k]), nbAliveAt(alive, n1[k]), nbIntAt(vals, n1[k]), nbIntAt(hops, n1[k]), nbAliveAt(alive, n2[k]), nbIntAt(vals, n2[k]), nbIntAt(hops, n2[k]), nbAliveAt(alive, n3[k]), nbIntAt(vals, n3[k]), nbIntAt(hops, n3[k]), horizon).hop)
    //@ decreases len - i

    const isSrc = organs[i] === chanId;
    const srcVal = evalOp(op, in1Vals[i], in2Vals[i], constVal, inputVal);
    const out = stepSignalCell(
      alive[i],
      isSrc,
      srcVal,
      nbAliveAt(alive, n0[i]), nbIntAt(vals, n0[i]), nbIntAt(hops, n0[i]),
      nbAliveAt(alive, n1[i]), nbIntAt(vals, n1[i]), nbIntAt(hops, n1[i]),
      nbAliveAt(alive, n2[i]), nbIntAt(vals, n2[i]), nbIntAt(hops, n2[i]),
      nbAliveAt(alive, n3[i]), nbIntAt(vals, n3[i]), nbIntAt(hops, n3[i]),
      horizon,
    );
    nextVals.push(out.val);
    nextHops.push(out.hop);
    i = i + 1;
  }

  return { vals: nextVals, hops: nextHops };
}

// ═══════════════════════════════════════════════════════════════════════════
// LAYER 4: Local Byzantine Noise Masking (Exact Majority / Median)
// ═══════════════════════════════════════════════════════════════════════════

/** Exact 3-input majority filter (masks any 1 Byzantine corruption). */
//@ pure
export function majority3(a: number, b: number, c: number): number {
  //@ ensures (a === b || a === c) ==> \result === a
  //@ ensures (b === c) ==> \result === b
  if (a === b || a === c) return a;
  return b;
}

/** Exact 3-input median (masks any 1 unbounded outlier). */
//@ pure
export function median3(a: number, b: number, c: number): number {
  //@ ensures (a === b || a === c) ==> \result === a
  //@ ensures (b === c) ==> \result === b
  //@ ensures (\result === a || \result === b || \result === c)
  //@ ensures (a <= b && b <= c) ==> \result === b
  //@ ensures (c <= b && b <= a) ==> \result === b
  if (a <= b) {
    if (b <= c) return b;
    if (a <= c) return c;
    return a;
  } else {
    if (a <= c) return a;
    if (b <= c) return c;
    return b;
  }
}

/** Exact 5-input majority quorum (masks up to 2 simultaneous Byzantine faults). */
//@ pure
export function majority5(a: number, b: number, c: number, d: number, e: number): number {
  //@ ensures ((a === b ? 1 : 0) + (a === c ? 1 : 0) + (a === d ? 1 : 0) + (a === e ? 1 : 0) >= 2) ==> \result === a
  //@ ensures ((b === a ? 1 : 0) + (b === c ? 1 : 0) + (b === d ? 1 : 0) + (b === e ? 1 : 0) >= 2) ==> \result === b
  //@ ensures ((c === a ? 1 : 0) + (c === b ? 1 : 0) + (c === d ? 1 : 0) + (c === e ? 1 : 0) >= 2) ==> \result === c
  const ca = 1 + (a === b ? 1 : 0) + (a === c ? 1 : 0) + (a === d ? 1 : 0) + (a === e ? 1 : 0);
  if (ca >= 3) return a;
  const cb = 1 + (b === c ? 1 : 0) + (b === d ? 1 : 0) + (b === e ? 1 : 0);
  if (cb >= 3) return b;
  const cc = 1 + (c === d ? 1 : 0) + (c === e ? 1 : 0);
  if (cc >= 3) return c;
  return a;
}

// ═══════════════════════════════════════════════════════════════════════════
// SECTION 5: Self-Stabilization Predicates, Iterators, & Theorem Lemmas
//
// All predicates are executable pure TS functions with checked inline `forall`
// equivalences (`//@ inline-ensures`), and every master theorem is declared
// here as a lemma function returning `true` with all hypotheses in
// `//@ requires` and conclusions in `//@ ensures`.
// ═══════════════════════════════════════════════════════════════════════════

// ── Topology, Component Closure, & Live Geodesic Paths ──────────────────────

//@ pure
//@ inline-ensures
export function validTopologyFrom(
  alive: boolean[], n0: number[], n1: number[], n2: number[], n3: number[], i: number,
): boolean {
  //@ type i nat
  //@ requires alive.length === n0.length && alive.length === n1.length && alive.length === n2.length && alive.length === n3.length
  //@ requires i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length ==> (-1 <= n0[k] && n0[k] < alive.length && -1 <= n1[k] && n1[k] < alive.length && -1 <= n2[k] && n2[k] < alive.length && -1 <= n3[k] && n3[k] < alive.length))
  if (i >= alive.length) return true;
  const ok =
    -1 <= n0[i] && n0[i] < alive.length &&
    -1 <= n1[i] && n1[i] < alive.length &&
    -1 <= n2[i] && n2[i] < alive.length &&
    -1 <= n3[i] && n3[i] < alive.length;
  return ok && validTopologyFrom(alive, n0, n1, n2, n3, i + 1);
}

//@ pure
//@ inline-ensures
export function validTopology(
  alive: boolean[], n0: number[], n1: number[], n2: number[], n3: number[],
): boolean {
  //@ ensures \result === (alive.length === n0.length && alive.length === n1.length && alive.length === n2.length && alive.length === n3.length && forall(k, 0 <= k && k < alive.length ==> (-1 <= n0[k] && n0[k] < alive.length && -1 <= n1[k] && n1[k] < alive.length && -1 <= n2[k] && n2[k] < alive.length && -1 <= n3[k] && n3[k] < alive.length)))
  if (alive.length !== n0.length || alive.length !== n1.length || alive.length !== n2.length || alive.length !== n3.length) {
    return false;
  }
  return validTopologyFrom(alive, n0, n1, n2, n3, 0);
}

//@ pure
export function isNeighbor(
  k: number, nb: number, n0: number[], n1: number[], n2: number[], n3: number[],
): boolean {
  //@ requires n0.length === n1.length && n0.length === n2.length && n0.length === n3.length
  //@ requires 0 <= k && k < n0.length
  return nb >= 0 && (nb === n0[k] || nb === n1[k] || nb === n2[k] || nb === n3[k]);
}

//@ pure
export function componentClosedFrom(
  alive: boolean[], comp: boolean[], n0: number[], n1: number[], n2: number[], n3: number[], i: number,
): boolean {
  //@ type i nat
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires comp.length === alive.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] ==> ((!nbAliveAt(alive, n0[k]) || comp[n0[k]]) && (!nbAliveAt(alive, n1[k]) || comp[n1[k]]) && (!nbAliveAt(alive, n2[k]) || comp[n2[k]]) && (!nbAliveAt(alive, n3[k]) || comp[n3[k]])))
  if (i >= alive.length) return true;
  const ok =
    !alive[i] || !comp[i] ||
    ((!nbAliveAt(alive, n0[i]) || comp[n0[i]]) &&
     (!nbAliveAt(alive, n1[i]) || comp[n1[i]]) &&
     (!nbAliveAt(alive, n2[i]) || comp[n2[i]]) &&
     (!nbAliveAt(alive, n3[i]) || comp[n3[i]]));
  return ok && componentClosedFrom(alive, comp, n0, n1, n2, n3, i + 1);
}

/** A tissue fragment `comp` is closed under live adjacency (e.g., a severed Planarian twin). */
//@ pure
export function componentClosed(
  alive: boolean[], comp: boolean[], n0: number[], n1: number[], n2: number[], n3: number[],
): boolean {
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ ensures \result === (comp.length === alive.length && forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] ==> ((!nbAliveAt(alive, n0[k]) || comp[n0[k]]) && (!nbAliveAt(alive, n1[k]) || comp[n1[k]]) && (!nbAliveAt(alive, n2[k]) || comp[n2[k]]) && (!nbAliveAt(alive, n3[k]) || comp[n3[k]]))))
  if (comp.length !== alive.length) return false;
  return componentClosedFrom(alive, comp, n0, n1, n2, n3, 0);
}

/** True iff `path[0 .. len-1]` is a live directed walk inside `comp` (`path[j-1]` is a neighbor of `path[j]`). */
//@ pure
//@ inline-ensures
export function isLivePathPrefix(
  path: number[], len: number, alive: boolean[], comp: boolean[],
  n0: number[], n1: number[], n2: number[], n3: number[],
): boolean {
  //@ type len nat
  //@ requires validTopology(alive, n0, n1, n2, n3) && comp.length === alive.length
  //@ requires len <= path.length
  //@ decreases len
  //@ ensures \result === (len >= 1 && forall(j, 0 <= j && j < len ==> (0 <= path[j] && path[j] < alive.length && alive[path[j]] && comp[path[j]])) && forall(j, 1 <= j && j < len ==> isNeighbor(path[j], path[j - 1], n0, n1, n2, n3)))
  if (len === 0) return false;
  const last = path[len - 1];
  const nodeOk = 0 <= last && last < alive.length && alive[last] && comp[last];
  if (len === 1) return nodeOk;
  const edgeOk = nodeOk && isNeighbor(last, path[len - 2], n0, n1, n2, n3);
  return edgeOk && isLivePathPrefix(path, len - 1, alive, comp, n0, n1, n2, n3);
}

// ── Pole Self-Stabilization Predicates & Multi-Step Iterator ────────────────

//@ pure
//@ inline-ensures
export function isGhostRootFrom(R: number, alive: boolean[], bioIds: number[], comp: boolean[], i: number): boolean {
  //@ type i nat
  //@ requires alive.length === bioIds.length && alive.length === comp.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] ==> bioIds[k] !== R)
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || bioIds[i] !== R) && isGhostRootFrom(R, alive, bioIds, comp, i + 1);
}

/** R is a Ghost Root in `comp` iff no live cell in `comp` owns `bioId === R`. */
//@ pure
//@ inline-ensures
export function isGhostRoot(R: number, alive: boolean[], bioIds: number[], comp: boolean[]): boolean {
  //@ requires alive.length === bioIds.length && alive.length === comp.length
  //@ ensures \result === forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] ==> bioIds[k] !== R)
  return isGhostRootFrom(R, alive, bioIds, comp, 0);
}

//@ pure
//@ inline-ensures
export function ghostAtLeastFrom(R: number, minD: number, alive: boolean[], comp: boolean[], st: PoleGridOut, i: number): boolean {
  //@ type i nat
  //@ requires alive.length === comp.length && alive.length === st.roots.length && alive.length === st.dists.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] && st.roots[k] === R ==> st.dists[k] >= minD)
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || st.roots[i] !== R || st.dists[i] >= minD) && ghostAtLeastFrom(R, minD, alive, comp, st, i + 1);
}

/** Lyapunov invariant: every live cell in `comp` claiming ghost root R has `dist >= minD`. */
//@ pure
//@ inline-ensures
export function ghostAtLeast(R: number, minD: number, alive: boolean[], comp: boolean[], st: PoleGridOut): boolean {
  //@ requires alive.length === comp.length && alive.length === st.roots.length && alive.length === st.dists.length
  //@ ensures \result === forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] && st.roots[k] === R ==> st.dists[k] >= minD)
  return ghostAtLeastFrom(R, minD, alive, comp, st, 0);
}

//@ pure
//@ inline-ensures
export function ghostEradicatedFrom(R: number, alive: boolean[], comp: boolean[], st: PoleGridOut, i: number): boolean {
  //@ type i nat
  //@ requires alive.length === comp.length && alive.length === st.roots.length && alive.length === st.dists.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] ==> st.roots[k] !== R)
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || st.roots[i] !== R) && ghostEradicatedFrom(R, alive, comp, st, i + 1);
}

/** Zero live cells in `comp` carry ghost root R. */
//@ pure
//@ inline-ensures
export function ghostEradicated(R: number, alive: boolean[], comp: boolean[], st: PoleGridOut): boolean {
  //@ requires alive.length === comp.length && alive.length === st.roots.length && alive.length === st.dists.length
  //@ ensures \result === forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] ==> st.roots[k] !== R)
  return ghostEradicatedFrom(R, alive, comp, st, 0);
}

//@ pure
//@ inline-ensures
export function isMaxHeadFrom(head: number, alive: boolean[], bioIds: number[], comp: boolean[], i: number): boolean {
  //@ type i nat
  //@ requires alive.length === bioIds.length && alive.length === comp.length && 0 <= head && head < alive.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] && k !== head ==> bioIds[k] < bioIds[head])
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || i === head || bioIds[i] < bioIds[head]) && isMaxHeadFrom(head, alive, bioIds, comp, i + 1);
}

/** `head` is the unique live cell with strictly maximum `bioId` in `comp`. */
//@ pure
//@ inline-ensures
export function isMaxHead(head: number, alive: boolean[], bioIds: number[], comp: boolean[]): boolean {
  //@ requires alive.length === bioIds.length && alive.length === comp.length
  //@ ensures \result === (0 <= head && head < alive.length && alive[head] && comp[head] && forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] && k !== head ==> bioIds[k] < bioIds[head]))
  if (head < 0 || head >= alive.length || !alive[head] || !comp[head]) return false;
  return isMaxHeadFrom(head, alive, bioIds, comp, 0);
}

//@ pure
//@ inline-ensures
export function noRootExceedsFrom(maxId: number, alive: boolean[], comp: boolean[], st: PoleGridOut, i: number): boolean {
  //@ type i nat
  //@ requires alive.length === comp.length && alive.length === st.roots.length && alive.length === st.dists.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] ==> st.roots[k] <= maxId)
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || st.roots[i] <= maxId) && noRootExceedsFrom(maxId, alive, comp, st, i + 1);
}

/** No live cell in `comp` claims any root strictly above `maxId`. */
//@ pure
//@ inline-ensures
export function noRootExceeds(maxId: number, alive: boolean[], comp: boolean[], st: PoleGridOut): boolean {
  //@ requires alive.length === comp.length && alive.length === st.roots.length && alive.length === st.dists.length
  //@ ensures \result === forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] ==> st.roots[k] <= maxId)
  return noRootExceedsFrom(maxId, alive, comp, st, 0);
}

/** Iterates the exact verified `stepPoleGrid` for `t` synchronous rounds from `st0`. */
//@ pure
//@ inline-ensures
export function poleSteps(
  t: number,
  alive: boolean[], bioIds: number[], st0: PoleGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): PoleGridOut {
  //@ type t nat
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires bioIds.length === alive.length && st0.roots.length === alive.length && st0.dists.length === alive.length
  //@ requires horizon >= 1
  //@ decreases t
  //@ ensures \result.roots.length === alive.length && \result.dists.length === alive.length
  if (t === 0) return st0;
  const prev = poleSteps(t - 1, alive, bioIds, st0, n0, n1, n2, n3, horizon);
  return stepPoleGrid(alive, bioIds, prev.roots, prev.dists, n0, n1, n2, n3, horizon);
}

// ── Signal Self-Stabilization Predicates & Multi-Step Iterator ──────────────

//@ pure
//@ inline-ensures
export function signalCleanBelowFrom(
  targetVal: number, cleanRadius: number, alive: boolean[], comp: boolean[], st: SignalGridOut, i: number,
): boolean {
  //@ type i nat
  //@ requires alive.length === comp.length && alive.length === st.vals.length && alive.length === st.hops.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] && st.hops[k] < cleanRadius ==> st.vals[k] === targetVal)
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || st.hops[i] >= cleanRadius || st.vals[i] === targetVal) &&
    signalCleanBelowFrom(targetVal, cleanRadius, alive, comp, st, i + 1);
}

/** Signal Lyapunov invariant: every live cell in `comp` with `hop < cleanRadius` holds `targetVal`. */
//@ pure
//@ inline-ensures
export function signalCleanBelow(
  targetVal: number, cleanRadius: number, alive: boolean[], comp: boolean[], st: SignalGridOut,
): boolean {
  //@ requires alive.length === comp.length && alive.length === st.vals.length && alive.length === st.hops.length
  //@ ensures \result === forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] && st.hops[k] < cleanRadius ==> st.vals[k] === targetVal)
  return signalCleanBelowFrom(targetVal, cleanRadius, alive, comp, st, 0);
}

//@ pure
//@ inline-ensures
export function sourcesComputeTargetFrom(
  targetVal: number, alive: boolean[], comp: boolean[], organs: number[], chanId: number,
  op: number, constVal: number, inputVal: number, in1Vals: number[], in2Vals: number[], i: number,
): boolean {
  //@ type i nat
  //@ requires alive.length === comp.length && alive.length === organs.length && alive.length === in1Vals.length && alive.length === in2Vals.length && i <= alive.length
  //@ decreases alive.length - i
  //@ ensures \result === forall(k, i <= k && k < alive.length && alive[k] && comp[k] && organs[k] === chanId ==> evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal) === targetVal)
  if (i >= alive.length) return true;
  return (!alive[i] || !comp[i] || organs[i] !== chanId || evalOp(op, in1Vals[i], in2Vals[i], constVal, inputVal) === targetVal) &&
    sourcesComputeTargetFrom(targetVal, alive, comp, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, i + 1);
}

/** Every live cell in `comp` differentiated as organ `chanId` computes `targetVal`. */
//@ pure
//@ inline-ensures
export function sourcesComputeTarget(
  targetVal: number, alive: boolean[], comp: boolean[], organs: number[], chanId: number,
  op: number, constVal: number, inputVal: number, in1Vals: number[], in2Vals: number[],
): boolean {
  //@ requires alive.length === comp.length && alive.length === organs.length && alive.length === in1Vals.length && alive.length === in2Vals.length
  //@ ensures \result === forall(k, 0 <= k && k < alive.length && alive[k] && comp[k] && organs[k] === chanId ==> evalOp(op, in1Vals[k], in2Vals[k], constVal, inputVal) === targetVal)
  return sourcesComputeTargetFrom(targetVal, alive, comp, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, 0);
}

/** Iterates the exact verified `stepSignalGrid` for `t` synchronous rounds from `st0`. */
//@ pure
//@ inline-ensures
export function signalSteps(
  t: number,
  alive: boolean[], organs: number[], chanId: number,
  op: number, constVal: number, inputVal: number,
  in1Vals: number[], in2Vals: number[], st0: SignalGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): SignalGridOut {
  //@ type t nat
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires organs.length === alive.length && in1Vals.length === alive.length && in2Vals.length === alive.length
  //@ requires st0.vals.length === alive.length && st0.hops.length === alive.length
  //@ requires horizon >= 1
  //@ decreases t
  //@ ensures \result.vals.length === alive.length && \result.hops.length === alive.length
  if (t === 0) return st0;
  const prev = signalSteps(t - 1, alive, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, st0, n0, n1, n2, n3, horizon);
  return stepSignalGrid(alive, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, prev.vals, prev.hops, n0, n1, n2, n3, horizon);
}

// ── Self-Stabilization Theorem Lemmas (Declared in TS, Discharged in Dafny) ─

/**
 * THEOREM 1 (Universal Finite-Time Ghost-Root Eradication):
 * From ANY arbitrary corrupted state `st0` (including fake `dist = 0` or
 * negative distances), after `horizon + 1` synchronous ticks of `stepPoleGrid`,
 * every ghost root `R` in any closed component `comp` is 100% eradicated.
 */
//@ pure
export function theorem_ghostRootEradication(
  alive: boolean[], bioIds: number[], comp: boolean[], st0: PoleGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number, R: number,
): boolean {
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires componentClosed(alive, comp, n0, n1, n2, n3)
  //@ requires bioIds.length === alive.length && st0.roots.length === alive.length && st0.dists.length === alive.length
  //@ requires horizon >= 1
  //@ requires isGhostRoot(R, alive, bioIds, comp)
  //@ ensures ghostEradicated(R, alive, comp, poleSteps(horizon + 1, alive, bioIds, st0, n0, n1, n2, n3, horizon))
  return true;
}

/**
 * THEOREM 2 (True-Head Anchoring & Closure):
 * Once all ghost roots above `bioIds[head]` are flushed, `noRootExceeds` is
 * closed under `stepPoleGrid` and the true Head locks permanently to `(bioIds[head], 0)`.
 */
//@ pure
export function theorem_trueHeadAnchoring(
  head: number,
  alive: boolean[], bioIds: number[], comp: boolean[], st: PoleGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): boolean {
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires componentClosed(alive, comp, n0, n1, n2, n3)
  //@ requires bioIds.length === alive.length && st.roots.length === alive.length && st.dists.length === alive.length
  //@ requires horizon >= 1
  //@ requires isMaxHead(head, alive, bioIds, comp)
  //@ requires noRootExceeds(bioIds[head], alive, comp, st)
  //@ ensures noRootExceeds(bioIds[head], alive, comp, stepPoleGrid(alive, bioIds, st.roots, st.dists, n0, n1, n2, n3, horizon))
  //@ ensures stepPoleGrid(alive, bioIds, st.roots, st.dists, n0, n1, n2, n3, horizon).roots[head] === bioIds[head]
  //@ ensures stepPoleGrid(alive, bioIds, st.roots, st.dists, n0, n1, n2, n3, horizon).dists[head] === 0
  return true;
}

/**
 * THEOREM 3 (Geodesic Wave Path Convergence from Arbitrary Corrupted State):
 * Starting from ANY arbitrary corrupted state `st0`, for ANY live path `path`
 * inside `comp` from `head` (`path[0] === head`) to `dst = path[path.length - 1]`
 * of length `L = path.length - 1 <= horizon`, after `(horizon + 2) + L` ticks
 * `dst` has provably adopted `bioIds[head]` with `dist <= L`!
 */
//@ pure
export function theorem_geodesicPathConvergence(
  head: number, path: number[],
  alive: boolean[], bioIds: number[], comp: boolean[], st0: PoleGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): boolean {
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires componentClosed(alive, comp, n0, n1, n2, n3)
  //@ requires bioIds.length === alive.length && st0.roots.length === alive.length && st0.dists.length === alive.length
  //@ requires horizon >= 1
  //@ requires isMaxHead(head, alive, bioIds, comp)
  //@ requires isLivePathPrefix(path, path.length, alive, comp, n0, n1, n2, n3)
  //@ requires path[0] === head && path.length - 1 <= horizon
  //@ ensures poleSteps(horizon + 1 + path.length, alive, bioIds, st0, n0, n1, n2, n3, horizon).roots[path[path.length - 1]] === bioIds[head]
  //@ ensures poleSteps(horizon + 1 + path.length, alive, bioIds, st0, n0, n1, n2, n3, horizon).dists[path[path.length - 1]] <= path.length - 1
  return true;
}

/**
 * THEOREM 4 (Planarian Bisection Twin-Regeneration):
 * Slicing the tissue into two closed fragments `compA` and `compB` guarantees
 * from ANY corrupted state `st0` that after `horizon + 2` ticks, BOTH twins
 * flush all foreign roots and independently lock to their own Heads `headA`, `headB`.
 */
//@ pure
export function theorem_planarianBisection(
  headA: number, headB: number,
  alive: boolean[], bioIds: number[], compA: boolean[], compB: boolean[], st0: PoleGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): boolean {
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires componentClosed(alive, compA, n0, n1, n2, n3)
  //@ requires componentClosed(alive, compB, n0, n1, n2, n3)
  //@ requires bioIds.length === alive.length && st0.roots.length === alive.length && st0.dists.length === alive.length
  //@ requires horizon >= 1
  //@ requires isMaxHead(headA, alive, bioIds, compA)
  //@ requires isMaxHead(headB, alive, bioIds, compB)
  //@ ensures noRootExceeds(bioIds[headA], alive, compA, poleSteps(horizon + 2, alive, bioIds, st0, n0, n1, n2, n3, horizon))
  //@ ensures noRootExceeds(bioIds[headB], alive, compB, poleSteps(horizon + 2, alive, bioIds, st0, n0, n1, n2, n3, horizon))
  //@ ensures poleSteps(horizon + 2, alive, bioIds, st0, n0, n1, n2, n3, horizon).roots[headA] === bioIds[headA]
  //@ ensures poleSteps(horizon + 2, alive, bioIds, st0, n0, n1, n2, n3, horizon).dists[headA] === 0
  //@ ensures poleSteps(horizon + 2, alive, bioIds, st0, n0, n1, n2, n3, horizon).roots[headB] === bioIds[headB]
  //@ ensures poleSteps(horizon + 2, alive, bioIds, st0, n0, n1, n2, n3, horizon).dists[headB] === 0
  return true;
}

/**
 * THEOREM 5 (Signal Wave Cleaning & Lyapunov Flush):
 * From ANY corrupted signal state `st0`, after `t` ticks (`1 <= t <= horizon`),
 * every live cell in `comp` with `hop < t` carries the exact compiled `targetVal`.
 */
//@ pure
export function theorem_signalWaveSelfStabilization(
  t: number, targetVal: number,
  alive: boolean[], comp: boolean[], organs: number[], chanId: number,
  op: number, constVal: number, inputVal: number,
  in1Vals: number[], in2Vals: number[], st0: SignalGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): boolean {
  //@ type t nat
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires componentClosed(alive, comp, n0, n1, n2, n3)
  //@ requires organs.length === alive.length && in1Vals.length === alive.length && in2Vals.length === alive.length
  //@ requires st0.vals.length === alive.length && st0.hops.length === alive.length
  //@ requires horizon >= 1 && 1 <= t && t <= horizon
  //@ requires sourcesComputeTarget(targetVal, alive, comp, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals)
  //@ ensures signalCleanBelow(targetVal, t, alive, comp, signalSteps(t, alive, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, st0, n0, n1, n2, n3, horizon))
  return true;
}

/**
 * THEOREM 6 (End-to-End Signal Path Convergence Around Wounds):
 * From ANY corrupted signal state `st0`, if `path` is ANY surviving live path
 * in `comp` from ANY Organ-`chanId` cell (`organs[path[0]] === chanId`) to
 * `dst = path[path.length - 1]` of length `L = path.length - 1 < horizon`, then
 * after `path.length` ticks `dst` provably achieves `hop <= L` AND `val === targetVal`!
 */
//@ pure
export function theorem_signalPathConvergence(
  path: number[], targetVal: number,
  alive: boolean[], comp: boolean[], organs: number[], chanId: number,
  op: number, constVal: number, inputVal: number,
  in1Vals: number[], in2Vals: number[], st0: SignalGridOut,
  n0: number[], n1: number[], n2: number[], n3: number[],
  horizon: number,
): boolean {
  //@ requires validTopology(alive, n0, n1, n2, n3)
  //@ requires componentClosed(alive, comp, n0, n1, n2, n3)
  //@ requires organs.length === alive.length && in1Vals.length === alive.length && in2Vals.length === alive.length
  //@ requires st0.vals.length === alive.length && st0.hops.length === alive.length
  //@ requires horizon >= 1
  //@ requires sourcesComputeTarget(targetVal, alive, comp, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals)
  //@ requires isLivePathPrefix(path, path.length, alive, comp, n0, n1, n2, n3)
  //@ requires organs[path[0]] === chanId && path.length <= horizon
  //@ ensures signalSteps(path.length, alive, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, st0, n0, n1, n2, n3, horizon).hops[path[path.length - 1]] <= path.length - 1
  //@ ensures signalSteps(path.length, alive, organs, chanId, op, constVal, inputVal, in1Vals, in2Vals, st0, n0, n1, n2, n3, horizon).vals[path[path.length - 1]] === targetVal
  return true;
}

/**
 * THEOREM 7 (Byzantine Quorum Masking):
 * Up to 1 arbitrary corruption in a 3-cell quorum (or 2 corruptions in a
 * 5-cell von Neumann quorum) is masked with zero residual error.
 */
//@ pure
export function theorem_byzantineQuorumMasking(v: number, bad1: number, bad2: number): boolean {
  //@ ensures majority3(v, v, bad1) === v && majority3(v, bad1, v) === v && majority3(bad1, v, v) === v
  //@ ensures median3(v, v, bad1) === v && median3(v, bad1, v) === v && median3(bad1, v, v) === v
  //@ ensures majority5(v, v, v, bad1, bad2) === v && majority5(v, bad1, v, bad2, v) === v && majority5(bad1, bad2, v, v, v) === v
  return true;
}
