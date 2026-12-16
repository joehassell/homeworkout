// SimpleWorkoutGen — Exercise Database, part 3: Mobility Ground Flow moves.
// Appended to DB (js/exercises.js) after js/exercises-extended.js.
//
// Every move here has cat 'animal' (or 'flow' for the flow sequence) and only
// the 'groundflow' type, so no other workout type can pick them. `flow_role`
// tells the Mobility Ground Flow generator (js/app/generator/groundflow.js)
// where a move goes:
//   wrist      – wrist prep, warm-up only
//   stretch    – reaching stretches, warm-up only
//   activation – static holds, main block
//   travel     – travelling crawls and walks, main block
//   switch     – transitions between positions, main block
//   flow       – the closing flow of each round, main block
// Existing animal moves in js/exercises.js carry a flow_role too.

DB.push(...[
  // ── Wrist prep ──────────────────────────────────────────
  {name:"Wrist Circles & Rocks",cat:"animal",flow_role:"wrist",equip:["bodyweight","mat"],muscles:["wrists","forearms"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'early_only',
   info:"Kneel on all fours with hands under shoulders. Circle your wrists both ways, then rock your body slowly forward and back over your hands. Turn your fingers to point toward your knees and rock gently again. Keep the pressure light and stay in a pain-free range. This prepares your wrists for weight bearing."},

  // ── Activations ─────────────────────────────────────────
  {name:"Static Beast Hold",cat:"animal",flow_role:"activation",equip:["bodyweight","mat"],muscles:["core","shoulders","quads"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'early_only',
   info:"Start on all fours with hands under shoulders and knees under hips. Tuck your toes and lift your knees one inch off the floor. Keep your back flat and your head in line with your spine. Breathe steadily and hold. For more challenge, lift one hand or one foot at a time without shifting your hips."},
  {name:"Static Crab Hold",cat:"animal",flow_role:"activation",equip:["bodyweight","mat"],muscles:["triceps","shoulders","glutes"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists','shoulders'],pregnancy_safe:'no',
   info:"Sit with your feet flat and hands on the floor behind you, fingers pointing away from your body. Press through your hands and feet to lift your hips an inch off the floor. Keep your chest open and shoulders down away from your ears. Hold with steady breathing. Lift one hand at a time for more challenge."},
  {name:"Loaded Beast",cat:"animal",flow_role:"activation",equip:["bodyweight","mat"],muscles:["shoulders","core","quads"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists','knees'],pregnancy_safe:'early_only',
   info:"From the static beast position, knees hovering, shift your hips back toward your heels while keeping your knees off the floor. Then drive forward until your shoulders pass over your hands. Move slowly back and forth. Keep your back flat and your knees low the whole time. This loads your shoulders and legs for the moves to come."},

  // ── Reaching stretches ──────────────────────────────────
  {name:"Beast Reach",cat:"animal",flow_role:"stretch",equip:["bodyweight","mat"],muscles:["shoulders","lats","hamstrings"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'early_only',
   info:"From the beast position, push your hips up and back to lengthen your spine, then reach one arm forward and slightly up. Hold the stretch for a breath, return to the beast, and reach with the other arm. Keep the movement slow and controlled. You should feel the stretch through your shoulders, back and the backs of your legs."},
  {name:"Ape Reach",cat:"animal",flow_role:"stretch",equip:["bodyweight"],muscles:["hips","upper back","adductors"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:true,requires_floor:false,min_fitness:'beginner',contraindicated_for:['hips','knees'],pregnancy_safe:'early_only',
   info:"Sink into a deep squat with your feet wide and hands on the floor in front of you. Keep one hand down and rotate your chest open as you reach the other arm up toward the ceiling. Follow your hand with your eyes. Return and repeat on the other side. Keep your heels down and your chest long."},

  // ── Travelling forms ────────────────────────────────────
  {name:"Lateral Ape",cat:"animal",flow_role:"travel",equip:["bodyweight"],muscles:["quads","glutes","shoulders"],types:["groundflow"],diff:2,
   impact:'low',complexity:2,joint_load:'medium',cv_demand:'high',requires_balance:false,requires_floor:false,min_fitness:'beginner',contraindicated_for:['wrists','hips','knees'],pregnancy_safe:'no',
   info:"Start in a deep squat facing sideways to your path, hands on the floor beside you. Place both hands on the floor in the direction you are travelling, then hop or step your feet over to land softly in the squat again. Stay low throughout. Travel several moves one way, then come back the other way."},

  {name:"Slow Beast Crawl",cat:"animal",flow_role:"travel",equip:["bodyweight","mat"],muscles:["shoulders","core","quads"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'no',
   info:"From the beast position, knees hovering, crawl forward four small steps moving opposite hand and foot together, then crawl back four steps. Go slowly, about two seconds per step. Keep your hips level and your knees low. If your knees touch down, pause, reset and carry on."},

  // ── Switches ────────────────────────────────────────────
  {name:"Half Kickthrough",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["core","obliques","hips"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'no',
   info:"Start on all fours with knees down. Lift one hand and turn your hips as you slide the opposite leg through toward the side, keeping your bottom knee on the floor. Reach the free arm up and open your chest. Return to all fours and repeat on the other side. This is a gentle version of the side kickthrough."},
  {name:"Side Kickthrough",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["core","obliques","shoulders"],types:["groundflow"],diff:2,
   impact:'none',complexity:3,joint_load:'medium',cv_demand:'medium',requires_balance:true,requires_floor:true,min_fitness:'beginner',contraindicated_for:['wrists','shoulders'],pregnancy_safe:'no',
   info:"Start in the beast position. Lift one hand, rotate your hips and thread the opposite leg through underneath you, kicking it straight out to the side. Your free hand comes back toward your shoulder or points forward. Pull the leg back and return to the beast. Repeat on the other side. Stay light on your supporting hand."},
  {name:"Underswitch",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["core","glutes","shoulders"],types:["groundflow"],diff:2,
   impact:'none',complexity:3,joint_load:'medium',cv_demand:'medium',requires_balance:true,requires_floor:true,min_fitness:'beginner',contraindicated_for:['wrists','shoulders'],pregnancy_safe:'no',
   info:"From the beast position, lift one hand and thread the opposite leg under your body as you turn to face the ceiling. Land with your free foot flat and lift your hips into a crab position. Reverse the movement to come back to the beast, then switch sides. Move smoothly and keep your hips high as you turn."},
  {name:"Scorpion Reach",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["hips","lower back","shoulders"],types:["groundflow"],diff:2,
   impact:'none',complexity:3,joint_load:'medium',cv_demand:'low',requires_balance:true,requires_floor:true,min_fitness:'beginner',contraindicated_for:['wrists','shoulders','lower_back'],pregnancy_safe:'no',
   info:"Start in the beast position. Lift one foot, open your hips and reach that leg up, back and across your body toward the opposite side, bending the knee as you go. Look over your shoulder toward the foot. Return to the beast with control and repeat on the other side. Only go as far as feels comfortable for your back."},
  {name:"Front Step",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["hips","quads","core"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:true,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists','hips'],pregnancy_safe:'early_only',
   info:"From the beast position, lift one hand and step the opposite foot forward toward that hand, landing in a low lunge. Reach the free hand up or forward. Step back into the beast and repeat on the other side. Keep your hips low and your movement smooth from one side to the other."},

  // ── Flow ────────────────────────────────────────────────
  {name:"Flow Sequence",cat:"flow",flow_role:"flow",equip:["bodyweight","mat"],muscles:["full body"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'no',
   info:"Link the moves from this round into one continuous flow. Move from one to the next without stopping, returning to the beast between them. Go slowly enough to stay controlled and keep breathing. If you lose the order, pause in the beast and pick it up again."},
]);
