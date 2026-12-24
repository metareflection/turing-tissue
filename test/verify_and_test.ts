// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Automated Self-Stabilization & Surgical Survival Tests
//
// Verifies runtime behavior of the exact Dafny-verified kernel across:
//   1. All 5 built-in Tissue Programs converging to exact `evalDAG` outputs
//   2. Catastrophic Memory Nuke (Ghost-Root Lyapunov minGhostDist strictly
//      rising 1 -> 2 -> ... -> H -> FLUSHED within <= horizon + 1 ticks!)
//   3. Planarian Vertical Bisection -> 2 independent Twin Computers, both
//      regenerating complete axes, re-differentiating all organs, and
//      independently computing distinct answers on distinct inputs!
//   4. Center Hole Punch -> signals reroute around excised void & heal
//   5. Chimera Re-Grafting -> bridging two twins back into 1 coherent organism
//   6. Custom DSL compilation + live hot-swap without resetting tissue shape
// ═══════════════════════════════════════════════════════════════════════════

import assert from 'node:assert/strict';
import { compileTissueDSL, evaluateProgramSpec, PRESET_PROGRAMS } from '../src/compiler/dsl.ts';
import { TissueEngine } from '../src/sim/tissueEngine.ts';

function runTest(name: string, fn: () => void): void {
  const t0 = performance.now();
  fn();
  const ms = (performance.now() - t0).toFixed(1);
  console.log(`  ✓ ${name} (${ms} ms)`);
}

console.log('\nTuring-Tissue Verification & Survival Suite\n');

// Test 1: All 5 preset programs converge cleanly to exact verified evalDAG outputs
for (const preset of PRESET_PROGRAMS) {
  runTest(`Preset convergence: ${preset.title}`, () => {
    const prog = compileTissueDSL(preset.source, preset);
    const expected = evaluateProgramSpec(prog);
    const engine = new TissueEngine(48, 30, prog);

    const m = engine.stepMany(160);
    assert.equal(m.organismCount, 1, 'Expected 1 intact organism');
    assert.equal(m.totalGhostCells, 0, 'Expected 0 ghost roots');
    assert.equal(m.globalPoleConvergence, 1, 'Expected 100% morphogenetic pole convergence');
    assert.equal(m.allOrganismsHealthy, true, 'Expected healthy organism');

    const org = m.organisms[0];
    for (const outId of prog.outputIds) {
      assert.equal(
        org.organs[outId].consensusVal,
        expected[outId],
        `Output ${prog.organs[outId].name} mismatch: got ${org.organs[outId].consensusVal}, want ${expected[outId]}`,
      );
    }
  });
}

// Test 2: Catastrophic Memory Nuke -> Lyapunov Ghost Flushing strictly monotone & bounded
runTest('Catastrophic Memory Nuke: Ghost-Root Lyapunov monotonicity & <= H+1 eradication', () => {
  const prog = compileTissueDSL(PRESET_PROGRAMS[1].source, PRESET_PROGRAMS[1]); // Bio-ALU
  const engine = new TissueEngine(48, 30, prog);
  engine.stepMany(120);
  assert.equal(engine.lastMetrics.allOrganismsHealthy, true);

  // Blast EVERY live cell with adversarial Ghost Roots (dist=0) and garbage signals!
  engine.nukeAllMemory();
  assert.ok(engine.lastMetrics.totalGhostCells > 500, 'Expected widespread ghost corruption');
  assert.equal(engine.lastMetrics.minGhostDist, 0, 'Initial adversarial ghost dist should be 0');

  let prevMin = 0;
  let flushedAtTick = -1;
  for (let step = 1; step <= engine.horizon + 2; step++) {
    const m = engine.step();
    if (m.totalGhostCells === 0) {
      flushedAtTick = step;
      break;
    }
    assert.ok(
      m.minGhostDist !== null && m.minGhostDist >= prevMin + 1,
      `Lyapunov violation at step ${step}: minGhostDist=${m.minGhostDist}, prev=${prevMin}`,
    );
    prevMin = m.minGhostDist;
  }

  assert.ok(
    flushedAtTick > 0 && flushedAtTick <= engine.horizon + 1,
    `Ghost roots must be eradicated in <= ${engine.horizon + 1} ticks (got ${flushedAtTick})`,
  );

  // Allow geodesic & signal waves to finish healing
  const healed = engine.stepMany(160);
  assert.equal(healed.totalGhostCells, 0);
  assert.equal(healed.globalPoleConvergence, 1);
  assert.equal(healed.allOrganismsHealthy, true, 'Bio-ALU must fully heal to exact output after nuke');
});

// Test 3: Planarian Vertical Bisection -> 2 Independent Twin Computers with different inputs!
runTest('Planarian Bisection: splits into 2 independent Twin Computers (Horner Polynomial)', () => {
  const prog = compileTissueDSL(PRESET_PROGRAMS[2].source, PRESET_PROGRAMS[2]); // Horner: a*x^2 + b*x + c
  const engine = new TissueEngine(48, 30, prog);
  engine.stepMany(140);
  assert.equal(engine.lastMetrics.organismCount, 1);

  // Slice straight down the middle!
  engine.bisectVertically();
  assert.equal(engine.lastMetrics.organismCount, 2, 'Expected 2 disconnected twins after bisection');

  // Give Twin α x = 3 (2*9 + 5*3 + 3 = 36) and Twin β x = 7 (2*49 + 5*7 + 3 = 136)!
  const [twinA, twinB] = engine.lastMetrics.organisms;
  const xOrganId = prog.organs.find((o) => o.name === 'x')!.id;
  engine.setOrganismInput(twinA.id, xOrganId, 3);
  engine.setOrganismInput(twinB.id, xOrganId, 7);

  const healed = engine.stepMany(260);
  assert.equal(healed.organismCount, 2);
  assert.equal(healed.totalGhostCells, 0);
  assert.equal(healed.globalPoleConvergence, 1);
  assert.equal(healed.allOrganismsHealthy, true);

  const outId = prog.outputIds[0];
  const repA = healed.organisms.find((o) => o.id === twinA.id)!;
  const repB = healed.organisms.find((o) => o.id === twinB.id)!;

  assert.equal(repA.organs[outId].consensusVal, 36, 'Twin α should compute 2*3^2 + 5*3 + 3 = 36');
  assert.equal(repB.organs[outId].consensusVal, 136, 'Twin β should compute 2*7^2 + 5*7 + 3 = 136');
});

// Test 4: Center Hole Punch -> 4-Wire Bitonic Sorter reroutes around hole & sorts accurately
runTest('Center Hole Punch: 4-Wire Sorter reroutes waves around excised void & heals', () => {
  const prog = compileTissueDSL(PRESET_PROGRAMS[0].source, PRESET_PROGRAMS[0]); // Bitonic Sorter
  const engine = new TissueEngine(48, 30, prog);
  engine.stepMany(140);

  engine.punchCenterHole();
  const healed = engine.stepMany(220);
  assert.equal(healed.organismCount, 1);
  assert.equal(healed.totalGhostCells, 0);
  assert.equal(healed.globalPoleConvergence, 1);
  assert.equal(healed.allOrganismsHealthy, true);

  const sorted = prog.outputIds.map((id) => healed.organisms[0].organs[id].consensusVal);
  assert.deepEqual(sorted, [17, 25, 42, 89], 'Expected exact sorted outputs [17, 25, 42, 89]');
});

// Test 5: Chimera Re-Grafting -> bridging two twins merges them back into 1 coherent computer
runTest('Chimera Re-Grafting: bridging 2 twins re-unifies into 1 coherent organism', () => {
  const prog = compileTissueDSL(PRESET_PROGRAMS[3].source, PRESET_PROGRAMS[3]); // Byzantine Quorum
  const engine = new TissueEngine(48, 30, prog);
  engine.stepMany(120);

  engine.bisectVertically();
  engine.stepMany(200);
  assert.equal(engine.lastMetrics.organismCount, 2);

  // Paint a living tissue bridge across the middle cut!
  engine.graftCircle(24, 15, 3.5);
  const merged = engine.stepMany(240);
  assert.equal(merged.organismCount, 1, 'Expected twins to merge back into 1 chimera');
  assert.equal(merged.totalGhostCells, 0);
  assert.equal(merged.globalPoleConvergence, 1);
  assert.equal(merged.allOrganismsHealthy, true);
  assert.equal(merged.organisms[0].organs[prog.outputIds[0]].consensusVal, 72);
  assert.equal(merged.organisms[0].organs[prog.outputIds[1]].consensusVal, 1);
});

// Test 6: Custom DSL live hot-swap without resetting tissue geometry
runTest('Custom DSL Compiler: live hot-swap on punctured tissue converges to exact spec', () => {
  const engine = new TissueEngine(48, 30);
  engine.stepMany(120);
  engine.punchCenterHole();

  const custom = compileTissueDSL(`
    in p = 11
    in q = 7
    const bias = 4
    s = add(p, q)
    d = sub(p, q)
    m = mul(s, d)
    out = add(m, bias)
  `, { id: 'custom', title: 'Difference of Squares + Bias' });

  engine.loadProgram(custom, true);
  const healed = engine.stepMany(200);
  assert.equal(healed.allOrganismsHealthy, true);
  // (11 + 7) * (11 - 7) + 4 = 18 * 4 + 4 = 76
  assert.equal(healed.organisms[0].organs[custom.outputIds[0]].consensusVal, 76);
});

console.log('\nAll 10 survival & formal-oracle tests PASSED!\n');
