"""
Speak lines with a narrator who takes direction: the open-source Qwen3-TTS
model (a fixed speaker, plus a written instruction for each line), on this
computer. Every line is read a few times; the readings are measured and
ranked: close to the narrator's usual pitch, a statement that ends by
falling, a believable pace. scripts/act.ts runs it and picks the takes.

Copied from omrilotan/videos (scripts/papercut/qwen-act.py), where the
method was worked out.

Usage: <python> scripts/act.py <lines.json> <out-dir> [speaker] [takes] [pitch] [slow]
  lines.json: [{"key": "01", "text": "What to say.", "act": "How to say it."}, ...]
  speaker: ryan, aiden (men), serena, vivian (women), and five more
  takes:   most readings of one line (4); it stops early at a good one
  pitch:   the narrator's usual pitch in Hz (113), to keep the voice in one register
  slow:    words a second under which a reading is too slow (1.4)
  Writes <out-dir>/<key>.take<N>.wav (24 kHz mono)
  and <out-dir>/ranking.json: for each key, its readings, best first.

Needs a Python with mlx-audio, librosa and soundfile (Apple Silicon). The one
inside VoiceStudio has them; act.ts looks for it there.
The model (2.9 GB) is downloaded on the first run.
"""
import json
import os
import sys

import librosa
import mlx.core as mx
import numpy as np
import soundfile as sf
from mlx_audio.tts.utils import load_model

MODEL = "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit"
# The first seed is the one the narrator was chosen on.
SEEDS = [2, 1, 3, 4, 5, 6, 7, 8]
GOOD = 0.75  # a reading that scores this or less is kept without trying again

source, out = sys.argv[1], sys.argv[2]
speaker = sys.argv[3] if len(sys.argv) > 3 else "ryan"
takes = int(sys.argv[4]) if len(sys.argv) > 4 else 4
usual = float(sys.argv[5]) if len(sys.argv) > 5 else 113.0
slow = float(sys.argv[6]) if len(sys.argv) > 6 else 1.4


def measure(audio, rate, text):
    """Pitch, ending and pace of a reading, and a score: lower is better."""
    mono = librosa.resample(audio.astype(np.float32), orig_sr=rate, target_sr=16000)
    f0, voiced, _ = librosa.pyin(
        mono, fmin=60, fmax=400, sr=16000, frame_length=1024, hop_length=160
    )
    pitch = f0[voiced & ~np.isnan(f0)]
    seconds = len(audio) / rate
    pace = len(text.split()) / seconds
    if len(pitch) < 20:
        return {"pitch": 0, "off": 99, "rise": 0, "pace": round(pace, 2), "score": 99}
    median = float(np.median(pitch))
    off = abs(12 * np.log2(median / usual))
    # Does the end go up? The last third against the middle of the line.
    third = max(5, len(pitch) // 3)
    middle = pitch[len(pitch) // 4 : len(pitch) - third]
    rise = (
        12 * np.log2(np.median(pitch[-third:]) / np.median(middle))
        if len(middle) > 5
        else 0.0
    )
    statement = text.rstrip("\"' ").endswith((".", "!"))
    score = max(0.0, off - 1.5)
    if statement:
        score += 1.5 * max(0.0, rise)
    # A line of a few words is short of breath, not slow.
    floor = slow if len(text.split()) >= 8 else min(slow, 1.4)
    if pace < floor:
        score += 4 * (floor - pace)
    if pace > 3.4:
        score += 4 * (pace - 3.4)
    return {
        "pitch": round(median),
        "off": round(float(off), 1),
        "rise": round(float(rise), 1),
        "pace": round(pace, 2),
        "score": round(float(score), 2),
    }


def level(audio):
    """The same loudness for every reading, without clipping."""
    frames = librosa.feature.rms(y=audio, frame_length=1024, hop_length=256)[0]
    loud = np.percentile(frames, 95)
    gain = 0.16 / max(loud, 1e-4)
    peak = np.max(np.abs(audio)) * gain
    return audio * gain * (0.95 / peak if peak > 0.95 else 1)


model = load_model(MODEL)
lines = json.load(open(source, encoding="utf8"))
os.makedirs(out, exist_ok=True)
ranking = {}
for index, line in enumerate(lines):
    base = line["key"].replace(":", "-")
    tried = []
    for take, seed in enumerate(SEEDS[:takes], start=1):
        mx.random.seed(seed)
        audio = np.concatenate(
            [
                np.array(result.audio)
                for result in model.generate(
                    text=line["text"],
                    voice=speaker,
                    instruct=line.get("act") or None,
                    lang_code="english",
                    temperature=0.7,
                )
            ],
            axis=-1,
        )
        rate = model.sample_rate
        sf.write(os.path.join(out, f"{base}.take{take}.wav"), level(audio), rate)
        tried.append({"take": take, "seed": seed, **measure(audio, rate, line["text"])})
        if tried[-1]["score"] <= GOOD:
            break
    tried.sort(key=lambda reading: reading["score"])
    ranking[line["key"]] = tried
    best = tried[0]
    print(
        f'{index + 1}/{len(lines)} {line["key"]}: take {best["take"]} of {len(tried)}, '
        f'{best["pitch"]} Hz, score {best["score"]}',
        flush=True,
    )
json.dump(ranking, open(os.path.join(out, "ranking.json"), "w"), indent=1)
print(f"{len(lines)} lines, speaker {speaker}, usual pitch {usual:.0f} Hz")
