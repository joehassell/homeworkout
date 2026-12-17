# Exercise images

Every move, yoga pose and the centering breath has a square soft-3D picture in
`img/exercises/<slug>.webp` (720×720). They are made from the (i) guides with
Google's Nano Banana 3 image model, and every one is checked against its guide
before it ships. `tests/unit/exercise-images.test.js` fails if a move has no image.

## Adding or redoing a move

Needs `GEMINI_API_KEY` (paid Gemini API tier) and Python 3 with Pillow.

1. `node scripts/images/export-moves.js` – lists every move with its guide in `moves.json`.
2. `python3 scripts/images/draft-frames.py` – drafts a frame spec (view, pose,
   equipment, highlight, avoid) for any move missing from `frames.json`. Read and
   fix the spec by hand; it is the real prompt. `--only=slug,...` and `--redo`
   redraft chosen moves.
3. `python3 scripts/images/generate.py --only=slug --variants=2` – renders to
   `tmp/images/raw/<slug>-<n>.jpg` in the locked style, using `refs/*.jpg` as
   style references. Existing files are skipped; delete them to re-roll. A frame
   can name a `pose_ref` image (see Warrior II) when words alone don't get the pose.
   `refs/pose/*.jpg` also holds stick-figure sketches (blue = figure's right limbs,
   red = left) for poses the model keeps getting wrong.
   When one detail is still wrong, `python3 scripts/images/edit.py jobs.json` edits
   the best render instead (`[{slug, base, out:[n], instr}]`). Some picks in
   `picks.json` are edits, so re-running generate.py alone won't reproduce them.
4. `python3 scripts/images/contact-sheet.py /tmp/sheet.png tmp/images/raw/<slug>-*`
   – check form against the guide's mistakes list.
5. Put the chosen variant in `picks.json`, then `python3 scripts/images/apply.py`
   writes the WebP and adds the `image` field to any move that has none.

Quality bar: every image must teach the move correctly at a glance; "probably fine" is a
re-roll. Hard ones on 17 Dec: front-rack elbows (cleans), Tree Pose foot height, twists.

Cost on 17 Dec 2026: about US$0.05–0.07 per render with the three reference images.
