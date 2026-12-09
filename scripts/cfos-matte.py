#!/usr/bin/env python3
"""Step 2 of 3 for the CrossFitOS demos: a matte (figure vs backdrop) for every frame of every downloaded clip and
for its start/peak stills, from the ISNet general-use segmentation model (Apache-2.0, from the rembg project:
github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx). Runs on the CPU, about two minutes
per exercise; resumable. Step 1 is scripts/fetch-cfos.py (download), step 3 scripts/cfos-alpha.py (cut-outs).
Usage: python3 scripts/cfos-matte.py [--model isnet-general-use.onnx] [--raw /tmp/cfos_raw] [--out /tmp/alpha] [ids first...]"""
import onnxruntime as ort, numpy as np, cv2, os, json, sys
def opt(name, default):
    if name in sys.argv: i = sys.argv.index(name); v = sys.argv[i + 1]; del sys.argv[i:i + 2]; return v
    return default
MODEL, RAW, OUT = opt('--model', '/tmp/models/isnet.onnx'), opt('--raw', '/tmp/cfos_raw'), opt('--out', '/tmp/alpha')
so=ort.SessionOptions(); so.intra_op_num_threads=2
s=ort.InferenceSession(MODEL, so, providers=['CPUExecutionProvider']); inp=s.get_inputs()[0]
def run(bgr):
    h,w=bgr.shape[:2]
    x=cv2.resize(cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB),(1024,1024),interpolation=cv2.INTER_AREA).astype(np.float32)/255-0.5
    o=s.run(None,{inp.name:x.transpose(2,0,1)[None].astype(np.float32)})[0][0,0]
    o=(o-o.min())/(o.max()-o.min()+1e-6)
    return cv2.resize(o,(w,h),interpolation=cv2.INTER_CUBIC).clip(0,1)
man=json.load(open('assets/cfos/manifest.json'))
order=sys.argv[1:] + sorted(k for k,v in man.items() if v and k not in sys.argv[1:])
for cid in order:
    od=f'{OUT}/{cid}'; os.makedirs(od,exist_ok=True)
    if os.path.exists(od+'/done'): continue
    rd=f'{RAW}/{cid}'
    for n in man[cid]['frames']:
        if n in ('start','peak','left','right') and not os.path.exists(f'{od}/{n}.png'):
            im=cv2.imread(f'{rd}/{n}.webp'); cv2.imwrite(f'{od}/{n}.png',(run(im)*255+.5).astype(np.uint8))
    cap=cv2.VideoCapture(f'{rd}/clip.mp4'); k=0
    while True:
        ok,f=cap.read()
        if not ok: break
        p=f'{od}/{k:03d}.png'
        if not os.path.exists(p): cv2.imwrite(p,(run(f)*255+.5).astype(np.uint8))
        k+=1
    open(od+'/done','w').write(str(k)); print(cid,k,flush=True)
