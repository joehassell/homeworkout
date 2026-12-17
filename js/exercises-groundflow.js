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
  {name:"Wrist Circles & Rocks",image:"flow-wrist-circles-and-rocks.webp",cat:"animal",flow_role:"wrist",equip:["bodyweight","mat"],muscles:["wrists","forearms"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'early_only',
   info:"On all fours, circle your wrists both ways, then rock gently forward and back over your hands, fingers forward then turned back."},

  // ── Activations ─────────────────────────────────────────
  {name:"Static Beast Hold",image:"flow-static-beast-hold.webp",cat:"animal",flow_role:"activation",equip:["bodyweight","mat"],muscles:["core","shoulders","quads"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'early_only',
   info:"On hands and feet with knees just off the floor, back flat like a table top. Hold still and breathe."},
  {name:"Static Crab Hold",image:"flow-static-crab-hold.webp",cat:"animal",flow_role:"activation",equip:["bodyweight","mat"],muscles:["triceps","shoulders","glutes"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists','shoulders'],pregnancy_safe:'no',
   info:"Sitting with hands behind you and fingers pointing away, press up to lift your hips just off the floor and hold."},
  {name:"Loaded Beast",image:"flow-loaded-beast.webp",cat:"animal",flow_role:"activation",equip:["bodyweight","mat"],muscles:["shoulders","core","quads"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists','knees'],pregnancy_safe:'early_only',
   info:"From the beast hold, rock your hips back towards your heels, then forward until your shoulders pass your hands. Knees stay low."},

  // ── Reaching stretches ──────────────────────────────────
  {name:"Beast Reach",image:"flow-beast-reach.webp",cat:"animal",flow_role:"stretch",equip:["bodyweight","mat"],muscles:["shoulders","lats","hamstrings"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'early_only',
   info:"From the beast hold, push your hips up and back, then reach one arm forward and up. Return and switch arms."},
  {name:"Ape Reach",image:"flow-ape-reach.webp",cat:"animal",flow_role:"stretch",equip:["bodyweight"],muscles:["hips","upper back","adductors"],types:["groundflow"],diff:1,
   impact:'none',complexity:1,joint_load:'low',cv_demand:'low',requires_balance:true,requires_floor:false,min_fitness:'beginner',contraindicated_for:['hips','knees'],pregnancy_safe:'early_only',
   info:"In a deep squat with hands down, keep one hand on the floor and twist to reach the other arm to the ceiling. Switch sides."},

  // ── Travelling forms ────────────────────────────────────
  {name:"Lateral Ape",image:"flow-lateral-ape.webp",cat:"animal",flow_role:"travel",equip:["bodyweight"],muscles:["quads","glutes","shoulders"],types:["groundflow"],diff:2,
   impact:'low',complexity:2,joint_load:'medium',cv_demand:'high',requires_balance:false,requires_floor:false,min_fitness:'beginner',contraindicated_for:['wrists','hips','knees'],pregnancy_safe:'no',
   info:"From a deep squat, place your hands to one side and hop your feet over to land softly back in the squat. Travel and return."},

  {name:"Slow Beast Crawl",image:"flow-slow-beast-crawl.webp",cat:"animal",flow_role:"travel",equip:["bodyweight","mat"],muscles:["shoulders","core","quads"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'no',
   info:"In the beast position, crawl four slow steps forward and four back, moving opposite hand and foot together, about 2 seconds a step."},

  // ── Switches ────────────────────────────────────────────
  {name:"Half Kickthrough",image:"flow-half-kickthrough.webp",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["core","obliques","hips"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'no',
   info:"On all fours with knees down, lift one hand, turn your hips and slide the opposite leg through to the side, reaching your arm up."},
  {name:"Side Kickthrough",image:"flow-side-kickthrough.webp",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["core","obliques","shoulders"],types:["groundflow"],diff:2,
   impact:'none',complexity:3,joint_load:'medium',cv_demand:'medium',requires_balance:true,requires_floor:true,min_fitness:'beginner',contraindicated_for:['wrists','shoulders'],pregnancy_safe:'no',
   info:"From the beast, lift one hand, turn your hips and thread the opposite leg through to kick it straight out to the side."},
  {name:"Underswitch",image:"flow-underswitch.webp",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["core","glutes","shoulders"],types:["groundflow"],diff:2,
   impact:'none',complexity:3,joint_load:'medium',cv_demand:'medium',requires_balance:true,requires_floor:true,min_fitness:'beginner',contraindicated_for:['wrists','shoulders'],pregnancy_safe:'no',
   info:"From the beast, thread one leg under you and turn to face the ceiling, landing in a crab with hips high. Reverse and switch."},
  {name:"Scorpion Reach",image:"flow-scorpion-reach.webp",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["hips","lower back","shoulders"],types:["groundflow"],diff:2,
   impact:'none',complexity:3,joint_load:'medium',cv_demand:'low',requires_balance:true,requires_floor:true,min_fitness:'beginner',contraindicated_for:['wrists','shoulders','lower_back'],pregnancy_safe:'no',
   info:"From the beast, lift one foot and reach that leg up, back and across your body, looking over your shoulder at it. Return."},
  {name:"Front Step",image:"flow-front-step.webp",cat:"animal",flow_role:"switch",equip:["bodyweight","mat"],muscles:["hips","quads","core"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:true,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists','hips'],pregnancy_safe:'early_only',
   info:"From the beast, lift one hand and step the opposite foot forward to it into a low lunge, reaching the free hand up. Step back."},

  // ── Flow ────────────────────────────────────────────────
  {name:"Flow Sequence",image:"flow-flow-sequence.webp",cat:"flow",flow_role:"flow",equip:["bodyweight","mat"],muscles:["full body"],types:["groundflow"],diff:1,
   impact:'none',complexity:2,joint_load:'low',cv_demand:'low',requires_balance:false,requires_floor:true,min_fitness:'untrained',contraindicated_for:['wrists'],pregnancy_safe:'no',
   info:"Link this round's moves into one slow, continuous flow, returning to the beast between them. Keep breathing."},
]);
