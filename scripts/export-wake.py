#!/usr/bin/env python3
"""Export a Heed wake-word model (model.pt) to the JSON Lever runs in the browser (js/wake.js): batch norms folded
into the convolutions, weights as base64 float32, plus the streaming high-pass filter coefficients and threshold.
Run with the Python that trained the model (needs torch + heed): python scripts/export-wake.py model.pt out.json"""
import base64, json, sys
import numpy as np, scipy.signal, torch
from heed.trainer import load_model
model, payload = load_model(sys.argv[1]); sd = {k: v.double().numpy() for k, v in model.state_dict().items()}
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a, dtype=np.float32).tobytes()).decode()
def bn(p, eps=1e-5):
    s = sd[p + '.weight'] / np.sqrt(sd[p + '.running_var'] + eps); return s, sd[p + '.bias'] - sd[p + '.running_mean'] * s
inS, inB = bn('input_norm')
W = sd['stem.0.weight']; s, b = bn('stem.1')                            # conv (no bias) then BN
layers = [{'type': 'conv', 'cin': W.shape[1], 'cout': W.shape[0], 'k': W.shape[2], 'stride': 2, 'pad': 2, 'w': b64(W * s[:, None, None]), 'b': b64(b), 'relu': True}]
nb = int(payload.get('n_blocks', 3))
for i in range(nb):
    D = sd[f'blocks.{i}.depth.weight']; P = sd[f'blocks.{i}.point.weight'][:, :, 0]; s, b = bn(f'blocks.{i}.bn')
    layers.append({'type': 'dw', 'c': D.shape[0], 'k': D.shape[2], 'stride': 2 if i == nb // 2 else 1, 'pad': D.shape[2] // 2, 'w': b64(D[:, 0, :])})
    layers.append({'type': 'pw', 'cin': P.shape[1], 'cout': P.shape[0], 'w': b64(P * s[:, None]), 'b': b64(b), 'relu': True})
fc_w, fc_b = sd['classifier.weight'][0], sd['classifier.bias']
hpf = scipy.signal.butter(8, 100.0, btype='highpass', fs=16000, output='sos')
stages = [hpf] + [scipy.signal.tf2sos(*scipy.signal.iirnotch(f, 30.0, fs=16000)) for f in (50.0, 60.0)]
out = {'phrase': payload.get('phrase', 'lever'), 'threshold': float(payload['threshold']), 'nMels': int(payload['n_mels']),
       'inScale': b64(inS), 'inShift': b64(inB), 'layers': layers, 'fcW': b64(fc_w), 'fcB': float(fc_b[0]),
       'filter': [{'sos': st.tolist(), 'zi': scipy.signal.sosfilt_zi(st).tolist()} for st in stages],
       'license': 'Trained for Lever with Heed (heed-wakeword on PyPI, Apache-2.0).'}
json.dump(out, open(sys.argv[2], 'w'))
print('threshold', out['threshold'], 'layers', len(layers))
