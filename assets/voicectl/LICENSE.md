# Voice control files

- `wake-lever.json`: the "Lever" wake-word model, trained for Lever with Heed (heed-wakeword, Apache-2.0) on
  synthetic speech (Piper and Kokoro voices), the coach's own recorded lines, look-alike words and LibriSpeech
  dev-clean (CC BY 4.0) as negatives. Exported with `scripts/export-wake.py`; runs in `js/wake.js`.
- `command-model.part1` + `.part2`: Vosk small US English model 0.15 (Apache-2.0, Copyright 2020 Alpha Cephei Inc),
  repacked for grammar-only use (the 24 MB general language model removed, its word list kept) and split in two
  because the host caps files at 25 MiB. Rejoined and cached on the device by `vendor/vosk/vosk.js`.
- `vendor/vosk/vosk.js`: vosk-browser 0.0.8 (Apache-2.0), patched by `scripts/patch-vosk.py` to load the two parts.
