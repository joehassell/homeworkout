#!/usr/bin/env python3
"""
draft-frames.py - drafts one image "frame spec" per move from its (i) guide,
using a Gemini text model. Output: scripts/images/frames.json (slug -> spec).
Every spec is then reviewed by hand (or by Claude) before generation.

  GEMINI_API_KEY=... python3 scripts/images/draft-frames.py [--only slug,...] [--redo]
"""
import json, os, sys, time, urllib.request, urllib.error, concurrent.futures as cf

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.environ.get('FRAME_MODEL', 'gemini-pro-latest')
URL = f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent'

BRIEF = """You write image briefs for an exercise app. For each move below, write the ONE frame
that best teaches it as a still picture, for an illustrator who knows nothing about exercise.
Rules:
- Pick the most recognisable moment: the bottom of a squat, the top of a swing, the held yoga pose,
  the end range of a stretch. For a hold, the hold. For cardio like jumping jacks, the widest point.
- "view": usually "pure side view, figure facing right". Use "front view" only when the move reads
  better from the front (lateral raises, jumping jacks, Warrior II, side lunges). Use "three-quarter
  view" only if neither works.
- "pose": 50-110 words. Plain, literal body positions: where each foot, knee, hip, hand and the head
  are, joint angles, what touches the floor. Name LEFT/RIGHT as the viewer sees them for asymmetric
  poses. Say which leg/arm is bent and which straight. Make it consistent with the guide's setup and
  steps, and make sure none of the guide's listed mistakes appear.
- "equipment": the exact equipment drawn, simple and generic, no brands (e.g. "one kettlebell held by
  the handle with both hands", "a flat bench", "a resistance band looped around both thighs").
  "none" if bodyweight. Use the guide, not every item in equip. Every yoga pose, and every move done
  lying, sitting, kneeling or on hands and feet, includes "a thin exercise mat".
- For asymmetric poses seen from the front, say plainly which leg is bent and which is straight in
  viewer terms ("the leg on the viewer's left is bent ... the leg on the viewer's right is straight
  with the knee locked"), and where the head looks.
- "highlight": the 1-3 main working muscles from the guide's "feel" line, in plain anatomical words.
- "avoid": 1-3 short things the picture must NOT show (the likeliest drawing errors, from the
  guide's mistakes, e.g. "hips bent", "knees caving in", "leaning back").
Return ONLY a JSON array, one object per move, in order:
[{"slug": "...", "view": "...", "pose": "...", "equipment": "...", "highlight": "...", "avoid": "..."}]
"""

def call(moves):
    payload = [{'slug': m['slug'], 'name': m['name'], 'equip': m['equip'], 'muscles': m['muscles'],
                'single_sided': m['single_sided'], 'summary': m['info'], 'guide': m['guide']} for m in moves]
    body = {'contents': [{'parts': [{'text': BRIEF + '\nMoves:\n' + json.dumps(payload, indent=1)}]}],
            'generationConfig': {'responseMimeType': 'application/json', 'temperature': 0.4}}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(),
          headers={'Content-Type': 'application/json', 'x-goog-api-key': os.environ['GEMINI_API_KEY']})
    for attempt in range(4):
        try:
            d = json.load(urllib.request.urlopen(req, timeout=300))
            text = ''.join(p.get('text', '') for p in d['candidates'][0]['content']['parts'])
            return json.loads(text)
        except Exception as e:
            err = e.read()[:300] if isinstance(e, urllib.error.HTTPError) else e
            print('retry', attempt, err, file=sys.stderr); time.sleep(5 * (attempt + 1))
    raise SystemExit('failed batch: ' + ', '.join(m['slug'] for m in moves))

def main():
    moves = json.load(open(os.path.join(HERE, 'moves.json')))
    path = os.path.join(HERE, 'frames.json')
    frames = json.load(open(path)) if os.path.exists(path) else {}
    only = next((a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--only=')), None)
    todo = [m for m in moves if (only is None or m['slug'] in only) and ('--redo' in sys.argv or m['slug'] not in frames)]
    batches = [todo[i:i + 8] for i in range(0, len(todo), 8)]
    print(f'{len(todo)} moves in {len(batches)} batches with {MODEL}')
    with cf.ThreadPoolExecutor(6) as ex:
        for res in ex.map(call, batches):
            for f in res:
                slug = f.pop('slug'); frames[slug] = f
            json.dump(dict(sorted(frames.items())), open(path, 'w'), indent=1)
            print('done', len(frames))

if __name__ == '__main__':
    main()
