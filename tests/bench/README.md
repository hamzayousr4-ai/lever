# Rep-counting benchmark

Real exercise videos with known rep counts, run through the app's own counter (`js/repcount.js`).

**Data.** RepCount-A (TransRAC, CVPR 2022) test and validation splits, from the Hugging Face dataset
`lmms-lab-eval/repcounta-lance`: 34 push-up and 34 squat clips, plus sit-up, bench-press and jumping-jack clips as
negatives (the push-up and squat counters should count nothing on them). The clip lists are `clips_test.json` and
`clips_val.json`; the videos themselves are not in the repo.

**Landmarks.** `webextract.py` + `webextract.html` run the same MediaPipe web bundle, model and options as the app
(CPU path) over each video, seeking frame by frame at 20 fps so the result doesn't depend on machine speed. Use these
for decisions. (`extract_python.py` uses MediaPipe for Python; its landmarks differ from the browser's, especially in
visibility, so it is not a fair stand-in.)

    node tests/devserver.mjs 8765
    ln -s /path/to/videos tests/bench/vids
    python3 tests/bench/webextract.py /tmp/web_test.json.gz tests/bench/clips_test.json
    node tests/bench/repbench.mjs /tmp/web_test.json.gz /tmp/web_val.json.gz [--detail]

`repbench.mjs` reports, per condition (clean, slow, fast, dropout, jitter, feet out of frame, 8 fps phone): clips
counted exactly, within one rep, mean absolute error, error %, missed and extra reps, and false reps on the negatives.

**Results (Dec 2026, 83 clips, browser landmarks)**

| | push-up error | push-ups within 1 rep | missed push-ups | false reps on other exercises | squat error |
|---|---|---|---|---|---|
| before | 34.6% | 15 / 34 | 171 | 72 | 13.9% |
| after | 16.0% | 21 / 34 | 69 | 27 | 9.5% |

The 8 fps (slow phone) condition improved most: push-up error 55.9% → 15.4%.
