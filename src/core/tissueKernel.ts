//@ backend dafny

// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Formally Verified Self-Healing Spatial Computing Kernel
//
// Every local cellular transition executed in the live browser tissue is
// defined in this file and machine-checked via LemmaScript → Dafny.
//
// Four formal layers:
//   1. Self-Stabilizing Morphogenetic Pole Election (Ghost-Root Eradication
//      & Geodesic Spanning-Tree Convergence across arbitrary wounds/cuts)
//   2. Scale-Invariant French-Flag Morphogenesis (Head/Tail/Dorsal axes)
//   3. Compiled Spatial DAG Execution & Self-Stabilizing Signal Waves
//      (Hop-Count Ghost Flushing + Inductive DAG Soundness)
//   4. Local Byzantine Noise Masking (Exact 3-of-3 / 3-of-5 Majority & Median)
// ═══════════════════════════════════════════════════════════════════════════

// ── Opcode Constants ────────────────────────────────────────────────────────
// 0 = INPUT, 1 = CONST, 2 = ADD, 3 = SUB, 4 = MUL, 5 = MIN, 6 = MAX,
// 7 = ABS_DIFF, 8 = AVG, 9 = CMP_GT (1 or 0), 10 = EQ (1 or 0),
// 11 = MOD (safe), 12 = MAJ3_SELF (wait: binary ops keep clean 2-input DAG),
// 12 = CLAMP_POS (max(x - y, 0))

export interface PoleCellOut {
  root: number;
  dist: number;
}

export interface SignalCellOut {
  val: number;
  hop: number;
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
 * Local cellular transition for ONE organizing pole (Head = +bioId,
 * Tail = -bioId, Dorsal = +dorId) at a single cell with 4 neighbors.
 *
 * Key verified properties:
 *   - Bounds:          0 <= dist <= horizon and root >= myBioId (for live cells)
 *   - Zero Authenticity: live cell outputs dist === 0 <==> root === myBioId
 *   - Ghost Progress:  if root !== myBioId, cell strictly inherited (root, nbD+1)
 *                      from an eligible live neighbor with nbD >= 0 && nbD < horizon.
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

/**
 * Helper reading neighbor alive/root/dist safely when index may be -1 (border).
 */
//@ pure
export function nbAliveAt(alive: boolean[], idx: number): boolean {
  //@ requires -1 <= idx && idx < alive.length
  return idx >= 0 && alive[idx];
}

//@ pure
export function nbIntAt(arr: number[], idx: number): number {
  //@ requires -1 <= idx && idx < arr.length
  return idx >= 0 ? arr[idx] : 0;
}

/**
 * One synchronous cellular round of Pole Election over an arbitrary 4-neighbor
 * tissue graph (arbitrary holes, cuts, disconnected fragments).
 *
 * Returns interleaved `[nextRoot_0, nextDist_0, ...]`? No — cleaner: separate
 * verified functions `stepPoleRoots` & `stepPoleDists` or direct single-pass
 * `stepPoleGrid` writing into fresh arrays via a record!
 */
export interface PoleGridOut {
  roots: number[];
  dists: number[];
}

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

/**
 * Computes the normalized morphogenetic axis coordinate u in [0..1000]
 * from geodesic distances to two opposing poles (e.g., Head dA and Tail dB).
 *
 * Scale-invariant regeneration guarantee:
 *   - 0 <= u <= 1000 always
 *   - At Head (dA === 0, dB > 0): u === 0
 *   - At Tail (dB === 0, dA > 0): u === 1000
 *   - Monotone in dA when dA + dB is fixed.
 */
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
 * Uses the Manhattan triangle-inequality cancellation:
 *   dA - dB eliminates orthogonal distance bias, recovering full undistorted
 *   [0..1000] x [0..1000] body plans across rectangles, ovals, and bisected
 *   fragments using only local distances (dA, dB) and self-stabilized pole
 *   span `span = dA(PoleB)`.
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

/**
 * Maps a normalized coordinate `coord` in [0..1000] into `numBins >= 1`
 * equal French-Flag zones `0 .. numBins-1`.
 *
 * Guarantees completeness (every coordinate lands in a valid bin) and
 * boundary anchoring (coord === 0 ==> bin 0; coord === 1000 ==> bin numBins - 1).
 */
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
 * its compiled organ ID from the program's 2D fate map (uMin..uMax, vMin..vMax),
 * returning -1 if the cell is conductive connective cytoplasm.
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

/**
 * Total, deterministic ALU evaluation for a compiled organ opcode.
 * Values are bounded integers; division/mod by zero is guarded total.
 */
//@ pure
export function evalOp(op: number, x: number, y: number, constVal: number, inputVal: number): number {
  if (op === 0) return inputVal;            // INPUT
  if (op === 1) return constVal;            // CONST
  if (op === 2) return x + y;               // ADD
  if (op === 3) return x - y;               // SUB
  if (op === 4) return x * y;               // MUL
  if (op === 5) return x <= y ? x : y;      // MIN
  if (op === 6) return x >= y ? x : y;      // MAX
  if (op === 7) return x >= y ? x - y : y - x; // ABS_DIFF
  if (op === 8) return Math.floor((x + y) / 2); // AVG
  if (op === 9) return x > y ? 1 : 0;       // CMP_GT
  if (op === 10) return x === y ? 1 : 0;    // EQ
  if (op === 11) {                          // SAFE_MOD
    const m = y > 0 ? y : 1;
    return x - Math.floor(x / m) * m;
  }
  return x >= y ? x - y : 0;                // CLAMP_SUB (default op 12)
}

/**
 * Checks that a compiled Tissue Program is a well-formed topological DAG:
 * every non-INPUT/non-CONST node strictly depends only on earlier nodes (< k).
 */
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

/**
 * Reference high-level semantics of a compiled Tissue Program.
 * Computes the exact mathematical value for every organ 0 .. N-1.
 */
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

/**
 * Pure helper absorbing one neighbor's signal (nbVal, nbHop) into current
 * best minimum-hop signal wave.
 */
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
 * - If cell is alive and IS differentiated as organ k (`isSource`), it
 *   directly evaluates its compiled gate and emits `(sourceVal, hop = 0)`.
 * - Otherwise, it relays the strictly shortest live neighbor wave `(nbVal, nbHop + 1)`.
 *
 * Key verified properties:
 *   - Bounds:             0 <= hop <= horizon
 *   - Source Authenticity: live cell outputs hop === 0 <==> isSource
 *   - Wave Soundness:     any live non-source cell with hop < horizon inherited
 *                         (val, nbHop + 1) from an eligible live neighbor with
 *                         nbHop >= 0 && nbHop < horizon!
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

export interface SignalGridOut {
  vals: number[];
  hops: number[];
}

/**
 * One synchronous cellular round for signal channel `chanId` over the tissue.
 * Every cell differentiated as `organ[i] === chanId` evaluates `evalOp` on its
 * local upstream signal channels `in1Vals[i], in2Vals[i]` and broadcasts at hop 0;
 * all other live cells route the wave around holes & wounds along shortest paths.
 */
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

/**
 * Exact 3-input majority filter (masks any 1 Byzantine/radiation corruption
 * among 3 redundant readings in 0 extra ticks).
 */
//@ pure
export function majority3(a: number, b: number, c: number): number {
  //@ ensures (a === b || a === c) ==> \result === a
  //@ ensures (b === c) ==> \result === b
  if (a === b || a === c) return a;
  return b;
}

/**
 * Exact 3-input median (masks any 1 unbounded Byzantine outlier in analog/integer
 * sensor readings — output always lies within [min, max] of the 2 healthy cells).
 */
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

/**
 * Exact 5-input majority quorum (masks up to 2 simultaneous Byzantine faults
 * across a 5-cell von Neumann neighborhood: self + N, S, E, W).
 */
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
