// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — High-Level DSL to Morphogenetic Fate-Map Compiler
//
// Compiles declarative DAG programs into:
//   1. Verified topological opcode/dependency tables (checked via `isValidDAG`)
//   2. Scale-invariant 2D morphogenetic fate maps (uMin..uMax, vMin..vMax)
//      mapping Anterior→Posterior (u) by pipeline layer and Dorsal→Ventral (v)
//      by parallel lanes within each layer.
// ═══════════════════════════════════════════════════════════════════════════

import { evalDAG, isValidDAG } from '../core/tissueKernel.ts';

export const OP = {
  INPUT: 0,
  CONST: 1,
  ADD: 2,
  SUB: 3,
  MUL: 4,
  MIN: 5,
  MAX: 6,
  ABSDIFF: 7,
  AVG: 8,
  GT: 9,
  EQ: 10,
  MOD: 11,
  CLAMP: 12,
} as const;

export const OP_NAMES: Record<number, string> = {
  [OP.INPUT]: 'IN',
  [OP.CONST]: 'CONST',
  [OP.ADD]: 'ADD',
  [OP.SUB]: 'SUB',
  [OP.MUL]: 'MUL',
  [OP.MIN]: 'MIN',
  [OP.MAX]: 'MAX',
  [OP.ABSDIFF]: 'DIFF',
  [OP.AVG]: 'AVG',
  [OP.GT]: 'GT',
  [OP.EQ]: 'EQ',
  [OP.MOD]: 'MOD',
  [OP.CLAMP]: 'CLAMP',
};

const PARSE_OP: Record<string, number> = {
  add: OP.ADD,
  sub: OP.SUB,
  mul: OP.MUL,
  min: OP.MIN,
  max: OP.MAX,
  absdiff: OP.ABSDIFF,
  diff: OP.ABSDIFF,
  avg: OP.AVG,
  gt: OP.GT,
  eq: OP.EQ,
  mod: OP.MOD,
  clamp: OP.CLAMP,
};

export interface CompiledOrgan {
  id: number;
  name: string;
  op: number;
  opLabel: string;
  in1: number;
  in2: number;
  constVal: number;
  defaultInput: number;
  layer: number;
  lane: number;
  isOutput: boolean;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  hue: number;
}

export interface CompiledProgram {
  id: string;
  title: string;
  subtitle: string;
  source: string;
  organs: CompiledOrgan[];
  ops: number[];
  in1: number[];
  in2: number[];
  consts: number[];
  defaultInputs: number[];
  uMin: number[];
  uMax: number[];
  vMin: number[];
  vMax: number[];
  outputIds: number[];
  inputIds: number[];
  numLayers: number;
}

export interface PresetSpec {
  id: string;
  title: string;
  subtitle: string;
  source: string;
}

export const PRESET_PROGRAMS: PresetSpec[] = [
  {
    id: 'sorter',
    title: '4-Wire Bitonic Sorter',
    subtitle: 'Self-assembling comparator network — slice out any gate and watch the tissue re-differentiate and heal the sort.',
    source: `# 4-Wire Sorting Network (Head -> Tail)
in a = 42
in b = 17
in c = 89
in d = 25

# Stage 1: pairwise comparators
lo1 = min(a, b)
hi1 = max(a, b)
lo2 = min(c, d)
hi2 = max(c, d)

# Stage 2: cross-lane comparators
m0 = min(lo1, lo2)
m1 = max(lo1, lo2)
m2 = min(hi1, hi2)
m3 = max(hi1, hi2)

# Stage 3: sorted outputs along Tail (out0 <= out1 <= out2 <= out3)
out0 = min(m0, m1)
out1 = min(m1, m2)
out2 = max(m1, m2)
out3 = max(m2, m3)
`,
  },
  {
    id: 'alu',
    title: 'Bio-ALU Pipeline',
    subtitle: 'Computes ((a + b) * c) - (|a - b| + max(b, c)). Scramble all memory to watch Lyapunov wave flushing.',
    source: `# Self-Healing Arithmetic Pipeline
in a = 14
in b = 6
in c = 4

sum = add(a, b)
diff = absdiff(a, b)
hi = max(b, c)
prod = mul(sum, c)
bias = add(diff, hi)
out = sub(prod, bias)
`,
  },
  {
    id: 'poly',
    title: 'Horner Polynomial',
    subtitle: 'Evaluates a*x^2 + b*x + c. Bisect into two twin organisms and give each twin a different x!',
    source: `# Horner Polynomial: a*x^2 + b*x + c
in x = 4
in a = 2
in b = 5
in c = 3

ax = mul(a, x)
ax_b = add(ax, b)
quad = mul(ax_b, x)
out = add(quad, c)
`,
  },
  {
    id: 'quorum',
    title: 'Byzantine Quorum Voter',
    subtitle: '3-sensor median filter masks a rogue sensor (s3 = 999) + spatial self-stabilization masks tissue wounds.',
    source: `# Byzantine-Resilient 3-Sensor Median + Alarm
in s1 = 72
in s2 = 72
in s3 = 999
const thresh = 50

lo12 = min(s1, s2)
hi12 = max(s1, s2)
hi_lo = min(hi12, s3)
out_med = max(lo12, hi_lo)
out_alarm = gt(out_med, thresh)
`,
  },
  {
    id: 'checksum',
    title: 'Modular Checksum Guard',
    subtitle: 'Computes (a*3 + b*5) mod 17 and verifies against expected digest.',
    source: `# Self-Healing Modular Integrity Verifier
in a = 9
in b = 6
in expect = 6
const k3 = 3
const k5 = 5
const prime = 17

pa = mul(a, k3)
pb = mul(b, k5)
tot = add(pa, pb)
out_hash = mod(tot, prime)
out_ok = eq(out_hash, expect)
`,
  },
];

// Curated bioluminescent hues per pipeline layer (cyan -> emerald -> amber -> violet -> rose)
const LAYER_HUES = [188, 152, 42, 276, 336, 212];

/**
 * Parses and compiles Tissue DSL text into a verified CompiledProgram.
 * Throws a clean diagnostic Error on syntax or reference errors.
 */
export function compileTissueDSL(
  source: string,
  meta: { id?: string; title?: string; subtitle?: string } = {},
): CompiledProgram {
  const lines = source.split(/\r?\n/);
  const nameToId = new Map<string, number>();

  interface RawNode {
    id: number;
    name: string;
    op: number;
    in1: number;
    in2: number;
    constVal: number;
    defaultInput: number;
    explicitOut: boolean;
  }

  const rawNodes: RawNode[] = [];
  const referenced = new Set<number>();

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const raw = lines[lineIdx].replace(/#.*$/, '').replace(/\/\/.*$/, '').trim();
    if (!raw) continue;

    // 1. Input declaration: `in name = 12`
    const inMatch = raw.match(/^in\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(-?\d+)$/);
    if (inMatch) {
      const name = inMatch[1];
      const val = parseInt(inMatch[2], 10);
      if (nameToId.has(name)) {
        throw new Error(`Line ${lineIdx + 1}: duplicate organ name '${name}'`);
      }
      const id = rawNodes.length;
      nameToId.set(name, id);
      rawNodes.push({
        id,
        name,
        op: OP.INPUT,
        in1: 0,
        in2: 0,
        constVal: 0,
        defaultInput: val,
        explicitOut: false,
      });
      continue;
    }

    // 2. Constant declaration: `const name = 5`
    const constMatch = raw.match(/^const\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(-?\d+)$/);
    if (constMatch) {
      const name = constMatch[1];
      const val = parseInt(constMatch[2], 10);
      if (nameToId.has(name)) {
        throw new Error(`Line ${lineIdx + 1}: duplicate organ name '${name}'`);
      }
      const id = rawNodes.length;
      nameToId.set(name, id);
      rawNodes.push({
        id,
        name,
        op: OP.CONST,
        in1: 0,
        in2: 0,
        constVal: val,
        defaultInput: 0,
        explicitOut: false,
      });
      continue;
    }

    // 3. Binary op assignment: `[out ]name = op(arg1, arg2)`
    const opMatch = raw.match(
      /^(?:(out)\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*,\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)$/,
    );
    if (opMatch) {
      const explicitOut = Boolean(opMatch[1]) || opMatch[2] === 'out' || opMatch[2].startsWith('out');
      const name = opMatch[2];
      const opKey = opMatch[3].toLowerCase();
      const arg1 = opMatch[4];
      const arg2 = opMatch[5];

      if (nameToId.has(name)) {
        throw new Error(`Line ${lineIdx + 1}: duplicate organ name '${name}'`);
      }
      const opCode = PARSE_OP[opKey];
      if (opCode === undefined) {
        throw new Error(
          `Line ${lineIdx + 1}: unknown op '${opMatch[3]}' (supported: ${Object.keys(PARSE_OP).join(', ')})`,
        );
      }
      const id1 = nameToId.get(arg1);
      const id2 = nameToId.get(arg2);
      if (id1 === undefined) {
        throw new Error(`Line ${lineIdx + 1}: undefined upstream organ '${arg1}' (DAG must be topologically ordered)`);
      }
      if (id2 === undefined) {
        throw new Error(`Line ${lineIdx + 1}: undefined upstream organ '${arg2}' (DAG must be topologically ordered)`);
      }

      const id = rawNodes.length;
      nameToId.set(name, id);
      referenced.add(id1);
      referenced.add(id2);
      rawNodes.push({
        id,
        name,
        op: opCode,
        in1: id1,
        in2: id2,
        constVal: 0,
        defaultInput: 0,
        explicitOut,
      });
      continue;
    }

    throw new Error(
      `Line ${lineIdx + 1}: cannot parse "${raw}". Expected "in x = 5", "const k = 3", or "y = add(x, k)".`,
    );
  }

  if (rawNodes.length === 0) {
    throw new Error('Program must define at least one organ.');
  }
  if (rawNodes.length > 20) {
    throw new Error(`Program has ${rawNodes.length} organs; maximum is 20 for spatial tissue density.`);
  }

  // Validate acyclicity using our formally verified kernel function!
  const ops = rawNodes.map((n) => n.op);
  const in1 = rawNodes.map((n) => n.in1);
  const in2 = rawNodes.map((n) => n.in2);
  const consts = rawNodes.map((n) => n.constVal);
  const defaultInputs = rawNodes.map((n) => n.defaultInput);

  if (!isValidDAG(ops, in1, in2)) {
    throw new Error('Verified DAG check failed: topological acyclicity violated.');
  }

  // Determine outputs (explicit `out*` nodes, or all sink nodes)
  const explicitOutputs = rawNodes.filter((n) => n.explicitOut).map((n) => n.id);
  const sinkOutputs = rawNodes.filter((n) => !referenced.has(n.id)).map((n) => n.id);
  const outputSet = new Set<number>(explicitOutputs.length > 0 ? explicitOutputs : sinkOutputs);
  if (outputSet.size === 0) {
    outputSet.add(rawNodes.length - 1);
  }

  // Compute pipeline layer for each node (Inputs/Consts at Layer 0, compute along AP axis)
  const layers: number[] = new Array(rawNodes.length).fill(0);
  let maxLayer = 0;
  for (const n of rawNodes) {
    if (n.op <= OP.CONST) {
      layers[n.id] = 0;
    } else {
      layers[n.id] = Math.max(layers[n.in1], layers[n.in2]) + 1;
      if (layers[n.id] > maxLayer) maxLayer = layers[n.id];
    }
  }

  // Group nodes by layer for 2D morphogenetic tile layout
  const numLayers = maxLayer + 1;
  const layerBuckets: RawNode[][] = Array.from({ length: numLayers }, () => []);
  for (const n of rawNodes) {
    layerBuckets[layers[n.id]].push(n);
  }

  // Assign generous, scale-invariant [0..1000]^2 morphogenetic fate tiles
  // with crisp conductive cytoplasm channels between layers/lanes
  const organs: CompiledOrgan[] = new Array(rawNodes.length);
  const uPad = numLayers > 4 ? 14 : 22;

  for (let l = 0; l < numLayers; l++) {
    const bucket = layerBuckets[l];
    const uLoBand = Math.floor((l * 1000) / numLayers);
    const uHiBand = Math.floor(((l + 1) * 1000) / numLayers);
    const uMin = l === 0 ? 0 : Math.min(uHiBand - 1, uLoBand + uPad);
    const uMax = l === numLayers - 1 ? 1000 : Math.max(uMin, uHiBand - uPad);

    const m = bucket.length;
    const vPad = m > 3 ? 16 : 24;
    for (let lane = 0; lane < m; lane++) {
      const node = bucket[lane];
      const vLoBand = Math.floor((lane * 1000) / m);
      const vHiBand = Math.floor(((lane + 1) * 1000) / m);
      const vMin = lane === 0 ? 0 : Math.min(vHiBand - 1, vLoBand + vPad);
      const vMax = lane === m - 1 ? 1000 : Math.max(vMin, vHiBand - vPad);

      const baseHue = LAYER_HUES[l % LAYER_HUES.length];
      const hue = (baseHue + lane * 14) % 360;

      organs[node.id] = {
        id: node.id,
        name: node.name,
        op: node.op,
        opLabel: OP_NAMES[node.op] ?? 'OP',
        in1: node.in1,
        in2: node.in2,
        constVal: node.constVal,
        defaultInput: node.defaultInput,
        layer: l,
        lane,
        isOutput: outputSet.has(node.id),
        uMin,
        uMax,
        vMin,
        vMax,
        hue,
      };
    }
  }

  return {
    id: meta.id ?? 'custom',
    title: meta.title ?? 'Custom Tissue Program',
    subtitle: meta.subtitle ?? 'User-compiled morphogenetic computation',
    source,
    organs,
    ops,
    in1,
    in2,
    consts,
    defaultInputs,
    uMin: organs.map((o) => o.uMin),
    uMax: organs.map((o) => o.uMax),
    vMin: organs.map((o) => o.vMin),
    vMax: organs.map((o) => o.vMax),
    outputIds: organs.filter((o) => o.isOutput).map((o) => o.id),
    inputIds: organs.filter((o) => o.op === OP.INPUT).map((o) => o.id),
    numLayers,
  };
}

/**
 * Evaluates ground-truth mathematical output of a compiled program using
 * the formally verified `evalDAG` reference interpreter.
 */
export function evaluateProgramSpec(
  prog: CompiledProgram,
  inputOverrides?: Record<number, number>,
): number[] {
  const inputs = prog.defaultInputs.map((def, idx) =>
    inputOverrides && inputOverrides[idx] !== undefined ? inputOverrides[idx] : def,
  );
  return evalDAG(prog.ops, prog.in1, prog.in2, prog.consts, inputs);
}
