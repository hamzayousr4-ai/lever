// Lever exercise library. Illustrations + step text: RepDB (repdb.co).
// Coaching cues, mistakes, progression ladders and rules: Lever.
import { REPDB } from './repdb-data.js';

// Zero-equipment program: floor, a wall, and a sturdy chair braced against a wall.
export const EQUIPMENT = {};

export const PATHS = {
  push: { name: 'Push-up strength', pattern: 'Horizontal push' },
  vpush: { name: 'Overhead strength', pattern: 'Vertical push' },
  row: { name: 'Upper back', pattern: 'Pull (prone)' },
  power: { name: 'Jump & land', pattern: 'Power' },
  hams: { name: 'Hamstrings', pattern: 'Hinge (hamstring)' },
  rotate: { name: 'Anti-rotation core', pattern: 'Anti-rotation core' },
  squat: { name: 'Single-leg strength', pattern: 'Squat & lunge' },
  hinge: { name: 'Glutes & hamstrings', pattern: 'Hinge' },
  core: { name: 'Core strength', pattern: 'Anti-extension core' },
  lateral: { name: 'Side core', pattern: 'Lateral core' },
  skill: { name: 'Balance skills', pattern: 'Arm balance' }
};

// eq: any one of these is needed ([] = nothing). type: reps | hold (seconds). uni: per side.
const X = [
  // horizontal push
  ['pushup', 'Push-up', 'push-up', 'push', 1, [], 'reps', [10, 25], { cues: ['Squeeze glutes and brace like a plank', 'Lower until your chest is a fist from the floor', 'Push the floor away and finish with shoulder blades spread'], mistakes: ['Head poking forward', 'Elbows flaring straight out to the sides'], stress: { w: 1 } }],
  ['tempo_pu', 'Tempo push-up (3 s down, 1 s pause)', 'push-up', 'push', 2, [], 'reps', [6, 15], { tempo: '3-1-1', cues: ['Count three seconds on the way down', 'Pause one second just above the floor', 'Drive up fast without losing the plank'], mistakes: ['Rushing the lowering when it gets hard', 'Resting on the floor during the pause'], stress: { w: 1 } }],
  ['archer_pu', 'Archer push-up', 'archer-push-ups', 'push', 4, [], 'reps', [4, 10], { uni: true, cues: ['Wide hands, shift your chest toward the working arm', 'Keep the assisting arm straight and light', 'Full lockout before you switch sides'], mistakes: ['Bending the straight arm to cheat', 'Twisting the hips toward the floor'], stress: { w: 2, s: 1 } }],
  ['pp_pu', 'Pseudo-planche push-up', 'pseudo-planche-push-ups', 'push', 5, [], 'reps', [4, 10], { cues: ['Fingers turned out, hands beside your waist', 'Lean shoulders well past your hands', 'Keep that lean the whole way down and up'], mistakes: ['Losing the lean at the bottom', 'Wrists hurting — ease off and warm them up more'], stress: { w: 2, s: 2 } }],
  ['decline_pu', 'Decline push-up (feet on a chair)', 'decline-push-up', 'push', 3, [], 'reps', [6, 15], { cues: ['Sturdy chair against a wall, feet on the seat', 'Keep ribs down so your lower back stays flat', 'Chest close to the floor every rep'], mistakes: ['Using a chair that can roll or slide', 'Hips piking up to make it easier'], stress: { w: 1, s: 1 } }],
  ['incline_pu', 'Incline push-up (hands on a chair)', 'incline-push-ups', 'push', 1, [], 'reps', [10, 20], { alt: true, cues: ['Chair against a wall so it cannot slide', 'Body in one straight line', 'Chest to the seat edge each rep'], mistakes: ['Chair slipping — always brace it on a wall', 'Hips sagging'], stress: { w: 1 } }],
  ['bss', 'Bulgarian split squat (back foot on a chair)', 'bench-bulgarian-split-stretch', 'squat', 3, [], 'reps', [6, 15], { uni: true, cues: ['Chair against a wall, back foot laces-down on the seat', 'Slight forward lean, front heel stays down', 'Control the bottom, drive up through the front foot'], mistakes: ['Front foot too close to the chair', 'Bouncing off the back leg'], stress: { k: 1 } }],
  ['diamond_pu', 'Diamond push-up', 'diamond-push-ups', 'push', 3, [], 'reps', [6, 15], { cues: ['Thumbs and index fingers make a diamond', 'Elbows brush your ribs on the way down', 'Lower to your hands, not your face'], mistakes: ['Elbows flaring out', 'Shrugging up to the ears'], stress: { w: 2 } }],
  ['wide_pu', 'Wide push-up', 'wide-grip-push-ups', 'push', 1, [], 'reps', [10, 20], { alt: true, cues: ['Hands a bit wider than shoulders', 'Control the bottom position', 'Keep the plank tight'], mistakes: ['Going so wide the shoulders pinch', 'Bouncing out of the bottom'], stress: { w: 1, s: 1 } }],
  ['spider_pu', 'Spiderman push-up', 'spiderman-push-up', 'push', 3, [], 'reps', [6, 12], { alt: true, uni: true, cues: ['Bring one knee toward the same elbow as you lower', 'Keep hips level', 'Alternate sides each rep'], mistakes: ['Hips twisting', 'Knee drive replacing the push'], stress: { w: 1 } }],
  // vertical push
  ['pike_pu', 'Pike push-up', 'pike-push-ups', 'vpush', 1, [], 'reps', [6, 15], { cues: ['Hips high, head moves toward a spot in front of your hands', 'Elbows point back, not out', 'Press back up to a straight-arm pike'], mistakes: ['Turning it into a push-up by dropping the hips', 'Flaring elbows wide'], stress: { w: 1, s: 1 } }],
  ['tempo_pike', 'Tempo pike push-up (3 s down)', 'pike-push-ups', 'vpush', 2, [], 'reps', [5, 12], { tempo: '3-1-1', cues: ['Three-second lowering', 'Head forward of your hands at the bottom', 'Walk feet closer as you get stronger'], mistakes: ['Bending the knees to cheat the angle', 'Crashing the head'], stress: { w: 1, s: 1 } }],
  ['wall_hs', 'Wall handstand hold (chest to wall)', 'handstand-hold', 'vpush', 3, [], 'hold', [15, 45], { cues: ['Walk feet up the wall, hands 20–30 cm from it', 'Push tall through your shoulders, ribs in', 'Walk down calmly whenever you need to'], mistakes: ['Banana-shaped back', 'Staying up after your arms start to bend'], stress: { w: 2, s: 2 } }],
  ['dolphin', 'Dolphin hold', 'dolphin-pose', 'vpush', 1, [], 'hold', [20, 45], { alt: true, cues: ['Forearms down, hips high', 'Push the floor away', 'Breathe slowly'], mistakes: ['Collapsing into the shoulders', 'Holding your breath'], stress: { s: 1 } }],
  // dips
  // vertical pull
  // rows
  ['superman', 'Superman', 'superman', 'row', 1, [], 'reps', [10, 20], { cues: ['Lift arms, chest and legs together', 'Pull elbows back like a row at the top', 'Pause two seconds'], mistakes: ['Cranking the neck up', 'Swinging up with momentum'], stress: { b: 1 } }],
  ['back_ext', 'Superman with 3 s hold', 'superman', 'row', 2, [], 'reps', [8, 15], { tempo: '1-3-1', cues: ['Lift arms, chest and legs together', 'Hold three seconds, pulling elbows back like a row', 'Lower slowly and reset'], mistakes: ['Cranking the neck up', 'Shortening the hold'], stress: { b: 1 } }],
  ['locust', 'Locust hold', 'locust-pose', 'row', 3, [], 'hold', [20, 45], { cues: ['Arms back, palms down, chest lifted', 'Squeeze shoulder blades', 'Keep breathing'], mistakes: ['Neck strain', 'Holding the breath'], stress: { b: 1 } }],
  // squat / single leg
  ['squat', 'Bodyweight squat', 'bodyweight-squat', 'squat', 1, [], 'reps', [15, 30], { cues: ['Feet shoulder-width, knees track over toes', 'Hips below knees if comfortable', 'Stand tall and squeeze at the top'], mistakes: ['Knees caving in', 'Heels lifting'], stress: { k: 1 } }],
  ['split_squat', 'Split squat', 'split-squat', 'squat', 2, [], 'reps', [8, 15], { uni: true, cues: ['Long stance, back heel up', 'Drop the back knee straight down', 'Push through the front foot'], mistakes: ['Front knee caving in', 'Short stance'], stress: { k: 1 } }],
  ['cossack', 'Cossack squat', 'cossack-squat', 'squat', 3, [], 'reps', [5, 12], { alt: true, uni: true, cues: ['Wide stance, sit into one hip', 'Other leg straight, toes up', 'Chest proud'], mistakes: ['Heel lifting on the bent leg', 'Rounding the back'], stress: { k: 1 } }],
  ['shrimp', 'Shrimp squat', 'shrimp-squat', 'squat', 4, [], 'reps', [3, 10], { uni: true, cues: ['Hold the back foot behind you', 'Lower the back knee to the floor with control', 'Use a cushion under the knee'], mistakes: ['Crashing the knee down', 'Front heel lifting'], stress: { k: 2 } }],
  ['pistol', 'Pistol squat', 'pistol-squat', 'squat', 5, [], 'reps', [3, 8], { uni: true, cues: ['Reach arms forward to balance', 'Sit down slowly between heel and toes', 'Drive straight up'], mistakes: ['Knee collapsing inward', 'Falling backward — practise near a wall you can grab'], stress: { k: 2 } }],
  ['rev_lunge', 'Reverse lunge', 'bodyweight-reverse-lunge', 'squat', 2, [], 'reps', [8, 15], { uni: true, cues: ['Step back, drop the knee straight down', 'Front shin near vertical', 'Push back to standing'], mistakes: ['Wobbly short steps', 'Banging the knee'], stress: { k: 1 } }],
  ['wall_sit', 'Wall sit', 'wall-sit', 'squat', 1, [], 'hold', [30, 60], { alt: true, cues: ['Thighs parallel, back flat on the wall', 'Knees over ankles', 'Breathe'], mistakes: ['Hands on the thighs', 'Sliding up'], stress: { k: 1 } }],
  // hinge
  ['bridge', 'Glute bridge', 'glute-bridge', 'hinge', 1, [], 'reps', [12, 25], { cues: ['Heels close to your glutes', 'Squeeze glutes to lift, ribs down', 'Pause at the top'], mistakes: ['Arching the lower back', 'Pushing through the toes'], stress: {} }],
  ['sl_bridge', 'Single-leg glute bridge', 'single-leg-glute-bridge', 'hinge', 2, [], 'reps', [8, 15], { uni: true, cues: ['Free knee pulled toward the chest', 'Hips stay level', 'Two-second squeeze at the top'], mistakes: ['Hips tilting', 'Hamstring cramping — move the heel closer'], stress: {} }],
  ['sl_bridge_hold', 'Single-leg bridge hold', 'single-leg-glute-bridge-hold', 'hinge', 3, [], 'hold', [20, 45], { uni: true, cues: ['Hips high and level', 'Squeeze the working glute hard', 'Breathe steadily'], mistakes: ['Hips dropping', 'Back arching'], stress: {} }],
  ['sl_rdl', 'Single-leg RDL hold with reach', 'single-leg-rdl-hold', 'hams', 3, [], 'hold', [15, 40], { uni: true, cues: ['Hinge until body and back leg are level', 'Hips square to the floor', 'Soft standing knee'], mistakes: ['Opening the hip to the side', 'Rounding the back'], stress: { b: 1 } }],
  ['good_morning', 'Bodyweight good morning', 'bodyweight-good-morning', 'hams', 1, [], 'reps', [12, 20], { cues: ['Hands behind the head', 'Push hips back, flat back', 'Stand by squeezing glutes'], mistakes: ['Rounding the spine', 'Bending the knees a lot'], stress: { b: 1 } }],
  // core
  ['dead_bug', 'Dead bug', 'dead-bug', 'core', 1, [], 'reps', [8, 16], { uni: true, cues: ['Lower back pressed into the floor', 'Extend opposite arm and leg slowly', 'Exhale as you reach'], mistakes: ['Back peeling off the floor', 'Moving fast'], stress: {} }],
  ['hollow', 'Hollow body hold', 'hollow-body-hold', 'core', 2, [], 'hold', [20, 45], { cues: ['Lower back glued down', 'Arms by ears, legs low but not touching', 'Bend knees slightly if the back lifts'], mistakes: ['Arching the lower back', 'Chin jammed to chest'], stress: {} }],
  ['v_ups', 'V-up', 'v-ups', 'core', 3, [], 'reps', [8, 20], { cues: ['Reach hands to feet at the top', 'Lower slowly to a hollow', 'Keep legs straight'], mistakes: ['Flopping down', 'Using momentum only'], stress: { b: 1 } }],
  ['leg_raise', 'Lying leg raise', 'lying-leg-raise', 'core', 1, [], 'reps', [10, 20], { alt: true, cues: ['Back flat', 'Lower legs slowly', 'Stop before the back arches'], mistakes: ['Back arching', 'Dropping the legs'], stress: {} }],
  ['plank', 'Plank', 'plank', 'core', 1, [], 'hold', [30, 60], { alt: true, cues: ['Forearms under shoulders', 'Squeeze glutes and quads', 'Ribs tucked'], mistakes: ['Hips sagging', 'Hips too high'], stress: {} }],
  // lateral
  ['side_plank', 'Side plank', 'side-plank', 'lateral', 1, [], 'hold', [20, 45], { uni: true, cues: ['Elbow under shoulder', 'Hips high in one straight line', 'Top hand on the hip'], mistakes: ['Hips sagging', 'Rolling forward'], stress: {} }],
  ['sp_leg', 'Side plank with leg lift', 'side-plank-leg-lift', 'lateral', 2, [], 'reps', [6, 15], { uni: true, cues: ['Hold the side plank', 'Lift the top leg slowly', 'Hips never drop'], mistakes: ['Rolling back', 'Fast swinging'], stress: {} }],
  ['sp_leg_hold', 'Side plank leg-lift hold', 'side-plank-leg-lift-hold', 'lateral', 3, [], 'hold', [15, 40], { uni: true, cues: ['Top leg lifted and still', 'Push the floor away', 'Breathe'], mistakes: ['Hips dropping', 'Leg drifting forward'], stress: {} }],
  // skill
  ['crow', 'Crow pose', 'crow-pose', 'skill', 1, [], 'hold', [5, 20], { cues: ['Hands shoulder-width, fingers spread', 'Knees high on the backs of your arms', 'Lean forward until the feet float — pillow in front of your face'], mistakes: ['Looking down at your feet', 'Leaning so far you tip — it is fine to roll forward onto the pillow'], stress: { w: 2 } }],
  ['planche_lean', 'Planche lean', 'planche-lean-floor', 'skill', 2, [], 'hold', [10, 30], { cues: ['Straight arms, fingers turned out', 'Lean shoulders forward of your hands', 'Round the upper back slightly'], mistakes: ['Bending elbows', 'Leaning further than the wrists tolerate'], stress: { w: 2, s: 1 } }],
  // power — low volume, done fresh, landing quality first
  ['jump_stick', 'Squat jump, stick the landing', 'jump-squat', 'power', 1, [], 'reps', [3, 6], { impact: true, cues: ['Dip, then jump as high as you can', 'Land softly and freeze for two seconds', 'Knees out over toes on every landing'], mistakes: ['Knees caving in on landing', 'Rushing into the next rep'], stress: { k: 1 } }],
  ['jump_cont', 'Continuous squat jumps', 'jump-squat', 'power', 2, [], 'reps', [5, 10], { impact: true, cues: ['Land and jump again straight away', 'Quiet, springy landings', 'Stop the set when the height drops'], mistakes: ['Heavy, loud landings', 'Grinding out reps after you slow down'], stress: { k: 2 } }],
  ['split_jump', 'Split jump', 'plyo-lunge', 'power', 3, [], 'reps', [4, 8], { impact: true, uni: true, cues: ['Start in a lunge, jump and switch legs in the air', 'Land softly in the opposite lunge', 'Back knee hovers, never slams the floor'], mistakes: ['Short stance on landing', 'Front knee caving'], stress: { k: 2 } }],
  // hamstrings
  ['sl_rdl_reps', 'Single-leg RDL (slow)', 'single-leg-rdl-hold', 'hams', 2, [], 'reps', [6, 12], { uni: true, tempo: '3-1-1', cues: ['Reach forward as the back leg rises', 'Feel the stretch in the standing hamstring', 'Hips square, back flat'], mistakes: ['Rotating the hip open', 'Rounding the back to reach lower'], stress: { b: 1 } }],
  // anti-rotation
  ['bird_dog', 'Bird dog', 'bird-dog', 'rotate', 1, [], 'reps', [6, 12], { uni: true, cues: ['Reach opposite arm and leg long', 'Keep a cup of water balanced on your lower back', 'Two-second pause, then switch'], mistakes: ['Hips rocking side to side', 'Arching the lower back'], stress: {} }],
  ['bird_dog_hold', 'Bird dog hold', 'bird-dog-hold', 'rotate', 2, [], 'hold', [15, 30], { alt: true, uni: true, cues: ['Long line from fingers to heel', 'Hips level, no rotation', 'Breathe without moving'], mistakes: ['Lifting the leg too high', 'Shoulders shrugging'], stress: {} }],
  ['sa_plank', 'Single-arm plank', 'single-arm-plank', 'rotate', 3, [], 'hold', [10, 30], { uni: true, cues: ['Feet wide, one hand reaches forward', 'Hips square to the floor', 'Squeeze glutes hard'], mistakes: ['Hips rotating up', 'Feet too close together'], stress: { w: 1 } }],
  // ---- added in ladder v2: smaller steps between levels ----
  ['close_pu', 'Close-grip push-up', 'close-grip-push-ups', 'push', 2, [], 'reps', [8, 18], { cues: ['Hands just inside shoulder-width', 'Elbows stay tight to your ribs', 'Chest touches between your hands'], mistakes: ['Elbows flaring out', 'Half reps at the bottom'], stress: { w: 1 } }],
  ['decline_tempo', 'Decline push-up, 3 s down (feet on a chair)', 'decline-push-up', 'push', 3, [], 'reps', [5, 12], { tempo: '3-1-1', cues: ['Chair against a wall, feet on the seat', 'Three seconds down, one-second pause near the floor', 'Ribs down the whole time'], mistakes: ['Dropping fast in the last few centimetres', 'Lower back sagging'], stress: { w: 1, s: 1 } }],
  ['archer_tempo', 'Archer push-up, 3 s down', 'archer-push-ups', 'push', 4, [], 'reps', [3, 8], { uni: true, tempo: '3-1-1', cues: ['Shift to the working arm before you lower', 'Three seconds down, assisting arm stays straight', 'Press up without twisting'], mistakes: ['Pushing with the straight arm', 'Hips rotating'], stress: { w: 1, s: 1 } }],
  ['pause_pike', 'Pike push-up, 2 s pause at the bottom', 'pike-push-ups', 'vpush', 2, [], 'reps', [5, 12], { tempo: '2-2-1', cues: ['Lower until your head nearly touches the floor', 'Hold two seconds without resting your head', 'Press back to a straight-arm pike'], mistakes: ['Resting the head on the floor', 'Hips dropping during the pause'], stress: { w: 1, s: 1 } }],
  ['wall_hs_long', 'Wall handstand hold, long (chest to wall)', 'handstand-hold', 'vpush', 4, [], 'hold', [40, 75], { cues: ['Same setup, hands closer to the wall as you improve', 'Push tall, squeeze legs together', 'Come down before your shape breaks'], mistakes: ['Banana back', 'Sinking into the shoulders'], stress: { w: 2, s: 1 } }],
  ['rev_tabletop', 'Reverse tabletop hold', 'reverse-tabletop-hold', 'row', 2, [], 'hold', [20, 45], { cues: ['Hands under shoulders, fingers toward your feet', 'Push hips up until your body is a flat table', 'Pull shoulders back and down'], mistakes: ['Hips sagging', 'Shoulders shrugging to the ears'], stress: { w: 1, s: 1 } }],
  ['rev_plank', 'Reverse plank', 'reverse-plank', 'row', 4, [], 'hold', [20, 45], { cues: ['Legs straight, heels down, hips up', 'Chest open, shoulders pulled back', 'One straight line from shoulders to heels'], mistakes: ['Hips dropping', 'Head falling back'], stress: { w: 1, s: 1 } }],
  ['locust_long', 'Locust hold, long', 'locust-pose', 'row', 4, [], 'hold', [40, 75], { cues: ['Arms back, chest and legs lifted', 'Squeeze shoulder blades together', 'Breathe slowly, neck long'], mistakes: ['Neck cranked up', 'Legs dropping halfway through'], stress: { b: 1 } }],
  ['iso_split', 'Split squat hold', 'isometric-split-squat', 'squat', 1, [], 'hold', [20, 45], { uni: true, cues: ['Long stance, back knee a few centimetres off the floor', 'Front heel down, torso tall', 'Hold still and breathe'], mistakes: ['Back knee resting on the floor', 'Front knee caving in'], stress: { k: 1 } }],
  ['bss_tempo', 'Bulgarian split squat, 3 s down', 'bench-bulgarian-split-stretch', 'squat', 4, [], 'reps', [5, 12], { uni: true, tempo: '3-1-1', cues: ['Chair against a wall, back foot on the seat', 'Three seconds down, pause at the bottom', 'Drive up through the front heel'], mistakes: ['Rushing the way down', 'Front heel lifting'], stress: { k: 1 } }],
  ['pistol_tempo', 'Pistol squat, 3 s down', 'pistol-squat', 'squat', 5, [], 'reps', [2, 6], { uni: true, tempo: '3-1-1', cues: ['Three seconds down, no dropping at the bottom', 'Arms forward to balance', 'Drive straight up'], mistakes: ['Collapsing into the bottom', 'Knee drifting in'], stress: { k: 2 } }],
  ['sl_bridge_pause', 'Single-leg glute bridge, 3 s squeeze', 'single-leg-glute-bridge', 'hinge', 2, [], 'reps', [6, 12], { uni: true, tempo: '1-3-1', cues: ['Free knee pulled in', 'Three-second squeeze at the top, hips level', 'Lower slowly'], mistakes: ['Hips tilting', 'Arching the back to get higher'], stress: {} }],
  ['gm_tempo', 'Good morning, 3 s down', 'bodyweight-good-morning', 'hams', 1, [], 'reps', [10, 16], { tempo: '3-1-1', cues: ['Hands behind the head, soft knees', 'Three seconds pushing the hips back', 'Feel the hamstrings stretch, then stand tall'], mistakes: ['Rounding the back', 'Squatting instead of hinging'], stress: { b: 1 } }],
  ['bear_hold', 'Bear plank hold', 'bear-plank-hold', 'rotate', 2, [], 'hold', [20, 45], { cues: ['Hands under shoulders, knees under hips', 'Lift knees 3 cm off the floor', 'Back flat — keep a cup of water steady on it'], mistakes: ['Hips shooting up', 'Holding the breath'], stress: { w: 1 } }],
  ['sa_plank_long', 'Single-arm plank, long', 'single-arm-plank', 'rotate', 4, [], 'hold', [25, 45], { uni: true, cues: ['Feet a little narrower than before', 'Hips square to the floor', 'Squeeze glutes and the plank arm'], mistakes: ['Hips rotating open', 'Shoulder sagging'], stress: { w: 1, s: 1 } }],
  ['boat', 'Boat hold', 'boat-pose', 'core', 1, [], 'hold', [20, 45], { cues: ['Lean back, knees bent, shins up', 'Chest proud, arms forward', 'Balance on your sit bones'], mistakes: ['Rounding the back', 'Holding the breath'], stress: {} }],
  ['v_sit', 'V-sit hold', 'v-sit', 'core', 4, [], 'hold', [15, 40], { cues: ['Legs straight and lifted, chest up', 'Reach arms toward your shins', 'Breathe and stay still'], mistakes: ['Rounding the lower back', 'Legs sinking'], stress: { b: 1 } }],
  ['hollow_long', 'Hollow body hold, long', 'hollow-body-hold', 'core', 4, [], 'hold', [45, 75], { cues: ['Lower back glued to the floor', 'Arms by your ears, legs low', 'If the back lifts, end the set'], mistakes: ['Back arching', 'Chin jammed down'], stress: {} }],
  ['side_plank_long', 'Side plank, long', 'side-plank', 'lateral', 2, [], 'hold', [45, 75], { uni: true, cues: ['Elbow under shoulder', 'Hips high, body in one line', 'Top arm up to the ceiling'], mistakes: ['Hips sagging', 'Rolling forward'], stress: {} }],
  ['crow_long', 'Crow pose, long hold', 'crow-pose', 'skill', 2, [], 'hold', [15, 30], { cues: ['Knees high on the backs of your arms', 'Gaze forward, not down', 'Pillow in front of your face'], mistakes: ['Looking down', 'Elbows flaring out'], stress: { w: 2 } }],
  ['planche_lean_deep', 'Planche lean, deeper', 'planche-lean-floor', 'skill', 4, [], 'hold', [15, 30], { cues: ['Straight arms, fingers turned out', 'Lean further than before, shoulders well past hands', 'Stop if your wrists complain'], mistakes: ['Bent elbows', 'Hips piking up'], stress: { w: 2, s: 1 } }],
  // ---- added in ladder v3: stronger options where the old ones were redundant or the ladder stopped short ----
  ['wall_hspu', 'Wall handstand push-up (back to the wall)', 'handstand-push-ups', 'vpush', 5, [], 'reps', [2, 8], { tempo: '3-1-1', cues: ['Push tall through your shoulders, ribs in', 'Kick up with your back to the wall, hands 15 cm from it', 'Lower for three seconds until your head lightly touches a folded towel', 'Press back to straight arms — if you can\'t yet, come down and do the lowering only'], mistakes: ['Elbows flaring wide', 'Arching into a banana shape to press'], stress: { w: 2, s: 2 },
    steps: ['Fold a towel on the floor about 15 cm from a wall.', 'Place your hands shoulder-width apart either side of it and kick up so your heels rest on the wall.', 'Squeeze your legs together and push tall through your shoulders.', 'Bend your elbows and lower for three seconds until your head lightly touches the towel.', 'Press back up to straight arms without arching.', 'Come down with control. If you cannot press up yet, do only the slow lowering, then kick up again.'],
    primary: ['anterior_deltoid', 'lateral_deltoid', 'triceps_brachii'], secondary: ['trapezius', 'serratus_anterior', 'rectus_abdominis'], desc: 'The hardest overhead press without equipment: your full bodyweight, upside down against a wall.' }],
  ['broad_jump', 'Broad jump, stick the landing', 'broad-jump', 'power', 2, [], 'reps', [3, 6], { impact: true, cues: ['Land softly and freeze for two seconds', 'Swing the arms and jump forward as far as you can', 'Knees out over toes on every landing'], mistakes: ['Landing stiff-legged', 'Knees caving in on the landing'], stress: { k: 1 },
    steps: ['Clear about two metres of floor in front of you.', 'Stand with feet hip-width apart.', 'Swing your arms back and dip into a quarter squat.', 'Swing the arms forward and jump forward as far as you can.', 'Land on both feet, knees bent and out over your toes, and freeze for two seconds.', 'Walk back and reset before the next jump.'],
    primary: ['quadriceps', 'gluteus_maximus'], secondary: ['hamstrings', 'gastrocnemius'], desc: 'Horizontal power: a full-effort jump forward with a controlled, frozen landing.' }],
  ['tuck_jump', 'Tuck jump', 'tuck-jump', 'power', 4, [], 'reps', [4, 8], { impact: true, cues: ['Quiet, springy landings', 'Jump and pull both knees to your chest', 'Land soft and reset before the next one'], mistakes: ['Kicking the heels back instead of lifting the knees', 'Heavy, loud landings'], stress: { k: 1 },
    steps: ['Stand with feet hip-width apart.', 'Dip and jump straight up as high as you can.', 'At the top, pull both knees up toward your chest.', 'Open the legs again before you land.', 'Land softly through the balls of the feet with bent knees.', 'Reset for a moment, then jump again.'],
    primary: ['quadriceps', 'gluteus_maximus', 'hip_flexors'], secondary: ['gastrocnemius', 'rectus_abdominis'], desc: 'The top of the jump ladder: maximum height with the knees driven to the chest.' }],
  ['shoulder_tap', 'Plank shoulder taps', 'plank-shoulder-tap', 'rotate', 3, [], 'reps', [6, 15], { uni: true, tempo: '2-0-2', cues: ['Hips square to the floor', 'Feet wide, tap the opposite shoulder slowly', 'Keep a cup of water steady on your lower back'], mistakes: ['Hips rocking side to side', 'Tapping fast to hide the wobble'], stress: { w: 1 },
    steps: ['Start in a high plank with hands under your shoulders and feet wider than hip-width.', 'Squeeze your glutes and brace as if someone might push you.', 'Lift one hand and slowly tap the opposite shoulder.', 'Put the hand back down without your hips rocking.', 'Repeat with the other hand. One tap each side is one rep.'],
    primary: ['transverse_abdominis', 'obliques'], secondary: ['anterior_deltoid', 'serratus_anterior', 'rectus_abdominis'], desc: 'Anti-rotation under load: every tap takes away a support and your core must stop the twist.' }],
  ['chair_dip', 'Chair dip', 'bench-dips', 'push', 2, [], 'reps', [8, 20], { alt: true, cues: ['Chest proud', 'Chair against a wall, hands on the front edge', 'Lower until your elbows reach 90 degrees, then press up'], mistakes: ['Shoulders rolling forward at the bottom', 'Going deeper than your shoulders like'], stress: { s: 2, w: 1 },
    steps: ['Put a sturdy chair against a wall and sit on its front edge.', 'Place your hands beside your hips, fingers forward, and slide your hips off the seat.', 'Walk your feet out with knees bent.', 'Bend your elbows straight back and lower until they reach about 90 degrees.', 'Press back up until your arms are straight.', 'Straighten your legs to make it harder.'],
    primary: ['triceps_brachii'], secondary: ['anterior_deltoid', 'pectoralis_major'], desc: 'A triceps-focused press between push-up days, using only a chair.' }],
  ['step_up', 'Step-up onto a chair', 'step-ups', 'squat', 2, [], 'reps', [8, 15], { alt: true, uni: true, cues: ['Push through the front foot', 'Chair against a wall, whole foot on the seat', 'Step down slowly, no push from the back leg'], mistakes: ['Pushing off the floor with the back foot', 'Front knee caving in'], stress: { k: 1 },
    steps: ['Put a sturdy chair against a wall.', 'Place one whole foot on the seat.', 'Lean slightly forward and stand up on that leg until it is straight.', 'Bring the other foot up only to tap the seat.', 'Step down slowly with the same foot that came up last.', 'Do all reps on one leg, then switch.'],
    primary: ['quadriceps', 'gluteus_maximus'], secondary: ['hamstrings', 'gluteus_medius'], desc: 'A single-leg squat pattern with a clear target: stand all the way up on the working leg.' }],
  ['rev_nordic', 'Reverse Nordic curl', 'reverse-nordic-curl', 'squat', 3, [], 'reps', [5, 12], { alt: true, tempo: '3-1-1', cues: ['Kneel tall on a cushion, hips locked straight', 'Lean back slowly in one line from knees to head', 'Come back up before you lose the line'], mistakes: ['Bending at the hips to cheat', 'Dropping back further than you can control'], stress: { k: 2 },
    steps: ['Kneel on a cushion with knees hip-width apart and toes pointed back.', 'Squeeze your glutes so your body is straight from knees to head.', 'Lean back slowly, keeping that straight line.', 'Go only as far as you can still pull yourself back.', 'Use your thighs to return to tall kneeling.'],
    primary: ['quadriceps'], secondary: ['hip_flexors', 'rectus_abdominis'], desc: 'Long-length quad strength that also toughens the knees, with no equipment at all.' }],
  ['skater_hop', 'Skater hops', 'skater-hop', 'fin', 2, [], 'reps', [12, 30], { impact: true, cues: ['Light on the balls of the feet', 'Bound sideways from foot to foot', 'Land softly on one leg and hold your balance'], mistakes: ['Landing on a straight knee', 'Short, choppy hops'], stress: { k: 1 },
    steps: ['Stand on your right leg with a slight bend in the knee.', 'Bound sideways to the left and land softly on your left leg.', 'Let the right leg swing behind you as you land.', 'Bound back to the right.', 'Each landing is one rep.'],
    primary: ['gluteus_medius', 'quadriceps'], secondary: ['gluteus_maximus', 'gastrocnemius', 'adductors'], desc: 'Side-to-side power and balance: conditioning that also trains landing on one leg.' }],
  ['nordic', 'Nordic curl (heels under a sofa or bed)', 'nordic-hamstring-curl', 'hams', 4, [], 'reps', [3, 8], { tempo: '4-0-1', cues: ['Hips square, back flat', 'Kneel on a cushion, heels hooked under a sofa or bed', 'Lower for four seconds in one straight line from knees to head', 'Catch yourself with your hands, push back up, repeat'], mistakes: ['Bending at the hips to make it easier', 'Dropping fast at the end instead of fighting all the way down'], stress: { k: 1 },
    steps: ['Kneel on a cushion and hook your heels under a heavy sofa or bed (or have someone hold your ankles).', 'Keep your body straight from knees to head, glutes squeezed.', 'Lower forward as slowly as you can, fighting with your hamstrings.', 'When you can no longer hold it, catch yourself with your hands like a push-up.', 'Push off lightly and pull back up with your hamstrings.', 'If you cannot pull back up yet, do only the slow lowering.'],
    primary: ['hamstrings'], secondary: ['gluteus_maximus', 'gastrocnemius'], desc: 'The strongest hamstring exercise without equipment: your bodyweight lowered by the hamstrings alone.' }],
  // conditioning
  ['burpee', 'Burpee', 'burpees', 'fin', 2, [], 'reps', [5, 12], { impact: true, cues: ['Hands down, jump back to plank', 'Chest to floor, then up', 'Soft landing on the jump'], mistakes: ['Sloppy plank', 'Stiff-legged landings'], stress: { w: 1, k: 1 } }],
  ['climbers', 'Mountain climbers', 'mountain-climbers', 'fin', 1, [], 'reps', [16, 40], { cues: ['Shoulders over hands', 'Drive knees fast under the chest', 'Hips low'], mistakes: ['Bouncing hips high', 'Hands drifting forward'], stress: { w: 1 } }],
  ['jump_squat', 'Jump squat', 'jump-squat', 'fin', 2, [], 'reps', [6, 12], { impact: true, cues: ['Quarter-to-half squat, then jump', 'Land soft through the whole foot', 'Reset between reps'], mistakes: ['Knees caving on landing', 'Loud landings'], stress: { k: 2 } }],
  ['plyo_pu', 'Plyometric push-up', 'plyo-push-up', 'fin', 3, [], 'reps', [4, 10], { impact: true, cues: ['Explode so the hands leave the floor', 'Land with soft elbows', 'Stay rigid'], mistakes: ['Landing on locked arms', 'Sagging hips'], stress: { w: 2 } }],
  ['bear_crawl', 'Bear crawl', 'bear-crawl', 'fin', 1, [], 'hold', [20, 40], { cues: ['Knees hover 5 cm off the floor', 'Opposite hand and foot move together', 'Back flat like a table'], mistakes: ['Hips high', 'Rushing'], stress: { w: 1 } }],
  ['high_knees', 'High knees', 'high-knees', 'fin', 1, [], 'hold', [20, 40], { impact: true, cues: ['Knees to hip height', 'Pump the arms', 'Light on the balls of the feet'], mistakes: ['Leaning back', 'Heavy stomping'], stress: { k: 1 } }]
];

export const MOBILITY = {
  1: { focus: 'General: warm up, wake up the wrists', list: [['jumping-jacks', 'Jumping jacks', '45 s'], ['inchworm', 'Inchworm', '5 reps'], ['worlds-greatest-stretch', "World's greatest stretch", '3 per side'], ['cat-cow', 'Cat-cow', '30 s'], ['kneeling-wrist-stretch', 'Wrist warm-up', '45 s'], ['leg-swing-front-to-back', 'Leg swings', '10 per side']] },
  3: { focus: 'Shoulders and upper back for handstands and planche leans', list: [['jumping-jacks', 'Jumping jacks', '30 s'], ['thread-the-needle', 'Thread the needle', '5 per side'], ['downward-dog-to-plank', 'Down dog to plank', '8 reps'], ['kneeling-wrist-stretch', 'Wrist warm-up', '60 s'], ['deep-squat-hold', 'Deep squat hold', '45 s'], ['worlds-greatest-stretch', "World's greatest stretch", '3 per side']] },
  5: { focus: 'Deeper range: hips, hamstrings and thoracic spine', list: [['inchworm', 'Inchworm', '5 reps'], ['thoracic-bridge', 'Thoracic bridge', '3 per side'], ['low-lunge-to-half-split', 'Low lunge to half split', '5 per side'], ['frog-stretch', 'Frog stretch', '45 s'], ['downward-dog-to-plank', 'Down dog to plank', '8 reps'], ['kneeling-wrist-stretch', 'Wrist warm-up', '60 s']] }
};
export const mobilityFor = week => MOBILITY[week >= 5 ? 5 : week >= 3 ? 3 : 1];
export const WARMUP = [
  ['jumping-jacks', 'Jumping jacks', '45 s'], ['inchworm', 'Inchworm', '5 reps'], ['worlds-greatest-stretch', "World's greatest stretch", '3 per side'],
  ['cat-cow', 'Cat-cow', '30 s'], ['kneeling-wrist-stretch', 'Wrist warm-up', '45 s'], ['leg-swing-front-to-back', 'Leg swings', '10 per side']
];
export const COOLDOWN = [
  ['childs-pose', "Child's pose", '40 s'], ['doorway-chest-stretch', 'Doorway chest stretch', '30 s per side'], ['kneeling-hip-flexor-stretch', 'Hip flexor stretch', '30 s per side'],
  ['pigeon-stretch', 'Pigeon stretch', '30 s per side'], ['standing-quad-stretch', 'Quad stretch', '30 s per side']
];

export const EX = {};
for (const [id, name, img, path, lv, eq, type, r, o] of X) {
  const rd = REPDB[img] || {};
  EX[id] = {
    id, name, img, path, lv, eq, type, r, uni: !!o.uni, tempo: o.tempo || '', alt: !!o.alt, impact: !!o.impact,
    cues: o.cues, mistakes: o.mistakes, stress: o.stress || {}, frames: rd.frames || ['main'],
    steps: o.steps || rd.steps || [], tips: o.tips || rd.tips || [], primary: o.primary || rd.primary || [], secondary: o.secondary || rd.secondary || [], desc: o.desc || rd.desc || ''
  };
}

// Ladders: each step is a list of options; the first one the user has equipment for is used.
// Ladders v2: small steps — each level is one clear notch harder than the last.
// Handstand push-ups are deliberately not on any ladder (the only illustration needs parallettes).
export const LADDERS = {
  push: [['pushup'], ['tempo_pu'], ['close_pu'], ['diamond_pu'], ['decline_pu'], ['decline_tempo'], ['archer_pu'], ['archer_tempo'], ['pp_pu']],
  vpush: [['pike_pu'], ['tempo_pike'], ['pause_pike'], ['wall_hs'], ['wall_hs_long'], ['wall_hspu']],
  row: [['superman'], ['back_ext'], ['rev_tabletop'], ['locust'], ['rev_plank'], ['locust_long']],
  squat: [['squat'], ['iso_split'], ['split_squat'], ['rev_lunge'], ['bss'], ['bss_tempo'], ['shrimp'], ['pistol'], ['pistol_tempo']],
  hinge: [['bridge'], ['sl_bridge'], ['sl_bridge_pause'], ['sl_bridge_hold']],
  hams: [['good_morning'], ['gm_tempo'], ['sl_rdl_reps'], ['sl_rdl'], ['nordic']],
  power: [['jump_stick'], ['broad_jump'], ['jump_cont'], ['split_jump'], ['tuck_jump']],
  rotate: [['bird_dog'], ['bear_hold'], ['shoulder_tap'], ['sa_plank'], ['sa_plank_long']],
  core: [['dead_bug'], ['boat'], ['hollow'], ['v_ups'], ['v_sit'], ['hollow_long']],
  lateral: [['side_plank'], ['sp_leg'], ['side_plank_long'], ['sp_leg_hold']],
  skill: [['crow'], ['crow_long'], ['planche_lean'], ['planche_lean_deep']]
};
// v2 ladders, used once to carry saved programs onto v3 by exercise (an exercise that left its ladder keeps its position).
export const LADDERS_V2 = {
  vpush: ['pike_pu', 'tempo_pike', 'pause_pike', 'wall_hs', 'wall_hs_long'], power: ['jump_stick', 'jump_cont', 'split_jump'],
  rotate: ['bird_dog', 'bird_dog_hold', 'bear_hold', 'sa_plank', 'sa_plank_long']
};
// v1 ladders, used once to carry saved programs onto v2 by exercise (not by position).
export const LADDERS_V1 = {
  push: ['pushup', 'tempo_pu', 'decline_pu', 'archer_pu', 'pp_pu'], vpush: ['pike_pu', 'tempo_pike', 'wall_hs'], row: ['superman', 'back_ext', 'locust'],
  squat: ['squat', 'split_squat', 'bss', 'shrimp', 'pistol'], hinge: ['bridge', 'sl_bridge', 'sl_bridge_hold'], hams: ['good_morning', 'sl_rdl_reps', 'sl_rdl'],
  power: ['jump_stick', 'jump_cont', 'split_jump'], rotate: ['bird_dog', 'bird_dog_hold', 'sa_plank'], core: ['dead_bug', 'hollow', 'v_ups'],
  lateral: ['side_plank', 'sp_leg', 'sp_leg_hold'], skill: ['crow', 'planche_lean']
};

export const has = (eqList, equipment) => !eqList.length || eqList.some(e => equipment[e]);

export function ladderFor(path) {
  return (LADDERS[path] || []).map(o => o[0]);
}

export function activePaths() {
  return ['power', 'push', 'vpush', 'row', 'squat', 'hinge', 'hams', 'core', 'rotate', 'lateral', 'skill'];
}

export const LIMIT_STRESS = { wrists: 'w', shoulders: 's', knees: 'k', back: 'b' };

// Score alternatives for an exercise: same pattern first, similar level, equipment available, gentle on limitations.
export function alternatives(id, profile, avoidStress = []) {
  const ex = EX[id];
  const pattern = PATHS[ex.path]?.pattern;
  const lim = Object.entries(profile.limits || {}).filter(([, v]) => v).map(([k]) => LIMIT_STRESS[k]).concat(avoidStress);
  return Object.values(EX).filter(o => o.id !== id && o.path !== 'fin' && (o.path === ex.path || PATHS[o.path]?.pattern === pattern))
    .map(o => {
      let score = (o.path === ex.path ? 3 : 2) - Math.abs(o.lv - ex.lv) * 1.2;
      const why = [];
      why.push(o.path === ex.path ? `same movement (${pattern.toLowerCase()})` : `same pattern (${pattern.toLowerCase()})`);
      if (o.lv < ex.lv) why.push('a little easier');
      else if (o.lv > ex.lv) why.push('a little harder');
      else why.push('similar difficulty');
      for (const s of lim) {
        const d = (o.stress[s] || 0) - (ex.stress[s] || 0);
        if (d < 0) { score += 1.5; why.push(`less ${({ w: 'wrist', s: 'shoulder', k: 'knee', b: 'lower-back', n: 'neck' })[s]} load`); }
        if (d > 0) score -= 3;
      }
      return { id: o.id, score, why: why.join(', ') };
    }).sort((a, b) => b.score - a.score).slice(0, 5);
}

export function imgSrc(img, frame) { return `assets/ex/${img}-${frame}.webp`; }
