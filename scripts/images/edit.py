#!/usr/bin/env python3
"""edit.py - edits an existing render (tmp/images/raw/<slug>-<base>.jpg) with one instruction.
  GEMINI_API_KEY=... python3 scripts/images/edit.py jobs.json
jobs.json: [{"slug": ..., "base": n, "out": [n, ...], "instr": "..."}]"""
import json,os,base64,sys,time,urllib.request
from concurrent.futures import ThreadPoolExecutor,as_completed
RAW=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),'tmp','images','raw')
URL='https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent'
jobs=json.load(open(sys.argv[1]))  # [{slug,base,out:[n..],instr}]
KEEP=" Keep everything else exactly the same: same figure, style, colours, coral glow, lighting, background, camera angle and framing. Anatomically correct, five fingers per hand, no text."
def run(slug,base,n,instr):
    out=f'{RAW}/{slug}-{n}.jpg'
    if os.path.exists(out): return out,'exists'
    img=base64.b64encode(open(f'{RAW}/{slug}-{base}.jpg','rb').read()).decode()
    body={'contents':[{'parts':[{'inline_data':{'mime_type':'image/jpeg','data':img}},{'text':'Edit this exercise illustration. '+instr+KEEP}]}],'generationConfig':{'responseModalities':['IMAGE'],'imageConfig':{'aspectRatio':'1:1'}}}
    for a in range(4):
        try:
            r=urllib.request.Request(URL,data=json.dumps(body).encode(),headers={'Content-Type':'application/json','x-goog-api-key':os.environ['GEMINI_API_KEY']})
            d=json.load(urllib.request.urlopen(r,timeout=240))
            for p in d['candidates'][0]['content']['parts']:
                x=p.get('inlineData') or p.get('inline_data')
                if x: open(out,'wb').write(base64.b64decode(x['data'])); return out,'ok'
            err='noimg'
        except Exception as e: err=str(e)+(e.read()[:200].decode() if hasattr(e,'read') else '')
        time.sleep(8*(a+1))
    return out,'FAILED '+err
with ThreadPoolExecutor(6) as ex:
    fs=[ex.submit(run,j['slug'],j['base'],n,j['instr']) for j in jobs for n in j['out']]
    for f in as_completed(fs): print(*f.result(),flush=True)
