// Hold checks: is the body actually in the position? Pure functions over MediaPipe's 2D landmarks, so the
// camera screen, the placement test and the tests all share them. Each check was calibrated against the pose
// model on the exercise illustrations: every hold passes its own picture and fails lying flat on the floor.
const tilt = (a, b, aspect) => { const dx = Math.abs((a.x - b.x) * aspect), dy = Math.abs(a.y - b.y); return Math.atan2(dy, dx) * 180 / Math.PI; }; // 0 = horizontal
const ang = (a, b, c, aspect) => { const v1 = [(a.x - b.x) * aspect, a.y - b.y], v2 = [(c.x - b.x) * aspect, c.y - b.y]; return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1)))) * 180 / Math.PI; };
// Body shape from the better-seen side. Heights are image-y differences per body length (shoulder to ankle),
// positive when the first point is higher up in the picture.
export function geom(lm, aspect = 4 / 3) {
  const vis = s => [11, 23, 25, 27].map(i => lm[i + s]?.visibility ?? 0).reduce((a, b) => a + b) / 4;
  const s = vis(0) >= vis(1) ? 0 : 1; if (vis(s) < 0.45) return null;
  const [sh, el, hip, kn, an] = [11 + s, 13 + s, 23 + s, 25 + s, 27 + s].map(i => lm[i]);
  const len = Math.hypot((sh.x - hip.x) * aspect, sh.y - hip.y) + Math.hypot((hip.x - kn.x) * aspect, hip.y - kn.y) + Math.hypot((kn.x - an.x) * aspect, kn.y - an.y) || 1;
  return {
    hip: ang(sh, hip, kn, aspect), knee: ang(hip, kn, an, aspect), torso: tilt(sh, hip, aspect), legs: tilt(hip, an, aspect),
    up: (an.y - sh.y) / len,                          // shoulders above ankles (plank on arms > 0, lying flat ~ 0)
    // elbow below shoulder: weight on the arms. The lower of the two elbows, so a raised free arm doesn't hide it.
    arm: Math.max(lm[13].y - lm[11].y, lm[14].y - lm[12].y) / len,
    hipUp: (Math.min(sh.y, an.y) - hip.y) / len,      // hips above both shoulders and ankles (dolphin, bridge)
    inv: (sh.y - an.y) / len,                         // feet above shoulders (handstand)
  };
}
const plank = { tip: 'Side-on to the camera, on your forearms or hands, body in one straight line.', ok: g => g.hip > 135 && g.knee > 145 && g.torso < 40 && g.arm > 0.14 && g.up > 0.04, cue: 'Up on your arms, body in one straight line' };
const side = { tip: 'Face the camera, propped on one forearm, hips lifted so your body is a straight line.', ok: g => g.hip > 135 && g.knee > 140 && g.torso < 55 && g.arm > 0.1 && g.up > 0.08, cue: 'Lift your hips, body in one straight line' };
const hollow = { tip: 'Lie on your back side-on to the camera, lower back pressed down, shoulders and legs lifted.', ok: g => g.hip > 125 && g.torso < 40 && g.legs < 40 && g.torso + g.legs > 24 && g.arm < 0.1 && g.up < 0.15 && g.hipUp < 0.02, cue: 'Lie back, lift shoulders and legs, body long' };
const boat = { tip: 'Sit side-on to the camera, lean back and lift your shins into a V.', ok: g => g.hip > 45 && g.hip < 125 && g.torso > 15 && g.torso < 75 && g.legs > 10 && g.hipUp < -0.1, cue: 'Lean back and lift into a V' };
const superman = { tip: 'Lie face down side-on to the camera, arms forward, lift chest and legs.', ok: g => g.hip > 145 && g.torso < 32 && g.legs < 32 && g.torso + g.legs > 24 && g.up < 0.2, cue: 'Lie face down and lift chest and legs' };
export const HOLDS = {
  hollow, hollow_long: hollow, boat, v_sit: boat, superman, locust: superman, locust_long: superman,
  rev_tabletop: { tip: 'Side-on to the camera: hands under shoulders, feet flat, push your hips up into a flat table.', ok: g => g.hip > 140 && g.knee > 55 && g.knee < 130 && g.torso < 45 && g.up > 0.2, cue: 'Hips up — make a flat table' },
  plank, sa_plank: plank, sa_plank_long: plank,
  rev_plank: { ...plank, tip: 'Side-on to the camera, sitting with hands behind you, then lift your hips until your body is straight.', cue: 'Hips up, body in one straight line' },
  side_plank: side, side_plank_long: side, sp_leg_hold: side,
  wall_sit: { tip: 'Side-on to the camera, back flat against the wall, thighs level with the floor.', ok: g => g.knee > 60 && g.knee < 125 && g.hip > 60 && g.hip < 130 && g.torso > 55, cue: 'Slide down until your thighs are level' },
  dolphin: { tip: 'Side-on to the camera, on your forearms, hips pushed high into an upside-down V.', ok: g => g.hipUp > 0.12 && g.hip < 125 && g.arm > 0.04, cue: 'Hips up high, on your forearms' },
  wall_hs: { tip: 'Side-on to the camera, chest to the wall, arms straight, body stacked upside down.', ok: g => g.inv > 0.45 && g.torso > 55, cue: 'Walk up the wall until your body is upside down' },
  sl_bridge_hold: { tip: 'Lie on your back side-on to the camera, one foot planted, hips pushed up high.', ok: g => g.hipUp > 0.06 && g.hip > 150 && g.knee > 45 && g.knee < 130, cue: 'Push your hips up high' },
};
HOLDS.wall_hs_long = HOLDS.wall_hs;
export const canHold = exId => !!HOLDS[exId];
