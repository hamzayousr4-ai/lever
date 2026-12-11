# Runs MediaPipe Pose (the same lite model the app ships) over benchmark videos and writes landmarks in the
# fixture format tests use: frames [t] (no person) or [t, [[x,y,vis]...33], [[x,y,z]...33]].
import sys, json, gzip, os, cv2, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
MODEL = '/home/claude/lever/vendor/models/pose_landmarker_lite.task'
def run(path, fps_cap=20):
    opts = vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.VIDEO, num_poses=1,
                                        min_pose_detection_confidence=0.5, min_tracking_confidence=0.5)
    lmk = vision.PoseLandmarker.create_from_options(opts)
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS) or 30; frames = []; i = 0; last = -1e9; w = h = 0
    while True:
        ok, fr = cap.read()
        if not ok: break
        t = i * 1000.0 / fps; i += 1
        if t - last < 1000.0 / fps_cap - 1: continue
        last = t; h, w = fr.shape[:2]
        if max(h, w) > 960: s = 960 / max(h, w); fr = cv2.resize(fr, (int(w * s), int(h * s)))
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
        r = lmk.detect_for_video(img, int(t))
        if not r.pose_landmarks: frames.append([round(t)]); continue
        p, q = r.pose_landmarks[0], r.pose_world_landmarks[0]
        frames.append([round(t), [[round(a.x, 4), round(a.y, 4), round(a.visibility, 3)] for a in p], [[round(a.x, 4), round(a.y, 4), round(a.z, 4)] for a in q]])
    lmk.close()
    return {'aspect': round(w / h, 4) if h else 1, 'frames': frames}
if __name__ == '__main__':
    out = sys.argv[1]; clips = json.load(open(sys.argv[2]))  # [{name, path, ex, truth}]
    res = json.load(gzip.open(out)) if os.path.exists(out) else {'keep': list(range(33)), 'clips': {}}
    for c in clips:
        if c['name'] in res['clips']: continue
        try: d = run(c['path'])
        except Exception as e: print('fail', c['name'], e); continue
        d.update(ex=c['ex'], truth=c['truth']); res['clips'][c['name']] = d
        print('ok', c['name'], len(d['frames']), flush=True)
        json.dump(res, gzip.open(out, 'wt'))
