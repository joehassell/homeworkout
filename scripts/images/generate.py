#!/usr/bin/env python3
"""
generate.py - makes exercise images with Nano Banana 3 (Gemini API) from
scripts/images/frames.json, in the locked "soft 3D" style, using the images in
scripts/images/refs/ as style/figure references.

Writes tmp/images/raw/<slug>-<n>.jpg (1024x1024). Skips files that exist, so it
can be stopped and re-run.

  GEMINI_API_KEY=... python3 scripts/images/generate.py [--variants=3] [--only=slug,...] [--workers=4]
"""
import base64, glob, json, os, sys, time, urllib.request, urllib.error, concurrent.futures as cf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RAW = os.path.join(ROOT, 'tmp', 'images', 'raw')
MODEL = os.environ.get('IMAGE_MODEL', 'gemini-nano-banana-3')
URL = f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent'

STYLE = (
    "Match the figure, materials, colours, lighting, background and framing of the reference images exactly. "
    "Clean 3D render for a fitness app exercise thumbnail. One figure only: an athletic adult mannequin-style "
    "figure with smooth matte light-grey skin (#C9CED6), a simple rounded head with no facial features or hair, "
    "fitted charcoal t-shirt and shorts, bare feet. The working muscles named below glow softly in coral "
    "(#FF6B4A) through the clothing, following real muscle shapes; nothing else is coral. Equipment is matte "
    "graphite, simple and generic, no logos. Soft studio lighting from the upper left, gentle contact shadow, "
    "seamless very light grey background (#F2F3F5) with no visible floor edge. A thin dark grey exercise mat only "
    "when the move is done on the floor. No text, letters, numbers, logos, arrows or motion lines. "
    "Anatomically correct: exactly two arms and two legs, five fingers per hand, natural joint angles, correct "
    "left/right. Square canvas; the whole body and all equipment fully in frame with a small even margin, the "
    "figure as large as possible."
)

def prompt_for(name, f):
    return (f"{STYLE}\n\nExercise: {name}.\nView: {f['view']}.\nPose: {f['pose']}\n"
            f"Equipment: {f['equipment']}.\nHighlight in coral: {f['highlight']}.\n"
            f"The picture must NOT show: {f['avoid']}.")

def refs():
    parts = []
    for r in sorted(glob.glob(os.path.join(HERE, 'refs', '*.jpg'))):
        parts.append({'inline_data': {'mime_type': 'image/jpeg', 'data': base64.b64encode(open(r, 'rb').read()).decode()}})
    return parts

def generate(job):
    slug, n, prompt, ref_parts = job
    out = os.path.join(RAW, f'{slug}-{n}.jpg')
    if os.path.exists(out):
        return out, 'exists'
    body = {'contents': [{'parts': [{'text': prompt}] + ref_parts}],
            'generationConfig': {'responseModalities': ['IMAGE'], 'imageConfig': {'aspectRatio': '1:1'}}}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(),
          headers={'Content-Type': 'application/json', 'x-goog-api-key': os.environ['GEMINI_API_KEY']})
    for attempt in range(5):
        try:
            d = json.load(urllib.request.urlopen(req, timeout=240))
            for p in d['candidates'][0]['content']['parts']:
                x = p.get('inlineData') or p.get('inline_data')
                if x:
                    open(out, 'wb').write(base64.b64decode(x['data']))
                    return out, 'ok'
            err = json.dumps(d)[:200]
        except urllib.error.HTTPError as e:
            err = f'{e.code} {e.read()[:200]}'
        except Exception as e:
            err = str(e)
        time.sleep(8 * (attempt + 1))
    return out, 'FAILED ' + err

def main():
    args = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
    variants = int(args.get('variants', 3)); workers = int(args.get('workers', 4))
    only = args['only'].split(',') if 'only' in args else None
    moves = {m['slug']: m for m in json.load(open(os.path.join(HERE, 'moves.json')))}
    frames = json.load(open(os.path.join(HERE, 'frames.json')))
    os.makedirs(RAW, exist_ok=True)
    ref_parts = refs()
    def pose_ref(f):
        # Optional per-move pose reference (any style): only its pose is copied.
        if not f.get('pose_ref'):
            return []
        data = base64.b64encode(open(os.path.join(HERE, f['pose_ref']), 'rb').read()).decode()
        return [{'text': 'The final image is a POSE reference only: copy its exact body position, '
                         'but keep the 3D style of the other references.'},
                {'inline_data': {'mime_type': 'image/jpeg', 'data': data}}]
    jobs = [(s, n, prompt_for(moves[s]['name'], f), ref_parts + pose_ref(f))
            for s, f in frames.items() if only is None or s in only for n in range(1, variants + 1)]
    print(f'{len(jobs)} images with {MODEL}, {len(ref_parts)} reference images')
    done = 0
    with cf.ThreadPoolExecutor(workers) as ex:
        for fut in cf.as_completed([ex.submit(generate, j) for j in jobs]):
            out, status = fut.result()
            done += 1
            if status != 'exists':
                print(f'[{done}/{len(jobs)}] {os.path.basename(out)} {status}', flush=True)

if __name__ == '__main__':
    main()
