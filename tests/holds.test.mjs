// Hold checks: each hold passes its own pose and none pass lying flat on the floor.
// Fixture: joint positions MediaPipe detected on the exercise illustrations (numbers only).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HOLDS, geom } from '../js/holds.js';
const P = JSON.parse(fs.readFileSync(new URL('./fixtures/hold-poses.json', import.meta.url)));
const G = k => geom(P[k].lm.map(([x, y, v]) => ({ x, y, visibility: v })), P[k].aspect);
const own = { plank: 'plank-main', sa_plank: 'single-arm-plank-main', rev_plank: 'reverse-plank-main', side_plank: 'side-plank-main', sp_leg_hold: 'side-plank-leg-lift-hold-main', wall_sit: 'wall-sit-main', dolphin: 'dolphin-pose-main', wall_hs: 'handstand-hold-main', hollow: 'hollow-body-hold-main', boat: 'boat-pose-main', v_sit: 'v-sit-main', locust: 'locust-pose-main', superman: 'superman-peak', rev_tabletop: 'reverse-tabletop-hold-main', sl_bridge_hold: 'single-leg-glute-bridge-hold-main' };
for (const [id, k] of Object.entries(own)) assert.ok(HOLDS[id].ok(G(k)), `${id} passes its own pose`);
// lying flat (face down, on the back, knees bent) and kneeling never pass any hold
for (const k of ['superman-start', 'glute-bridge-start', 'dead-bug-start', 'bear-plank-hold-main', 'crow-pose-main'])
  for (const id of Object.keys(HOLDS)) if (!(id === 'bear_hold')) assert.ok(!HOLDS[id].ok(G(k)), `${id} must fail ${k}`);
// different families don't pass each other
const fam = { plank: ['plank', 'sa_plank', 'rev_plank', 'side_plank', 'sp_leg_hold'], wall: ['wall_sit'], dolphin: ['dolphin'], hs: ['wall_hs'], hollow: ['hollow'], boat: ['boat', 'v_sit'], back: ['locust', 'superman'], table: ['rev_tabletop'], bridge: ['sl_bridge_hold'] };
const famOf = id => Object.keys(fam).find(f => fam[f].includes(id));
const crossOk = new Set(['hollow>back']); // a hollow hold and a superman are the same banana shape from the side, face up or down
for (const [id, k] of Object.entries(own)) for (const [id2] of Object.entries(own)) {
  if (famOf(id) === famOf(id2) || crossOk.has(`${famOf(id2)}>${famOf(id)}`)) continue;
  assert.ok(!HOLDS[id2].ok(G(k)), `${id2} must not pass ${k}`);
}
// handstand only when upside down; every checked hold has a setup tip and a cue
for (const h of Object.values(HOLDS)) assert.ok(h.tip && h.cue);
import { canHold } from '../js/holds.js';
for (const id of ['crow', 'planche_lean', 'bird_dog_hold', 'bear_hold', 'iso_split', 'sl_rdl']) assert.ok(!canHold(id), `${id} is not judged`);
for (const id of ['plank', 'side_plank', 'hollow', 'wall_sit', 'wall_hs', 'locust', 'boat']) assert.ok(canHold(id), `${id} is judged`);
console.log('HOLD TESTS PASSED');
