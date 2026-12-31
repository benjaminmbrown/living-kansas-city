"""Cuts the recordings that the map plays: python tools/sounds/cut.py <folder with the originals> [kind ...]

Reads web/src/sound/recordings.json. `sources` names every original with its maker, page and licence; save each as <key>.<ext> in the folder. `kinds` says what is made of them:
`takes` has one entry for every clip, a list of layers [source, second it starts at, loudness 0..1, speed], laid over each other, so that a crowd is dense and no sentence in it can be followed.
`s` is the length in seconds, `rms` how loud the clip is on average (scene.ts sets how loud it is heard), `low` and `high` cut off what lies under and over so many Hz, `loop` clips get
a tail that the player lays over their beginning. Writes web/src/sound/rec/<kind><number>.mp3, which every browser can decode. Needs numpy and ffmpeg. See README.md next to this file.
"""
import glob, json, os, subprocess, sys
import numpy as np

RATE, HERE = 32000, os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..', 'web', 'src', 'sound')
FOLD, PAD = 1.5, 0.08  # as in rec.ts
FREE = ('Public domain', 'CC0', 'CC BY', 'CC BY-SA')


def load(folder, key, at, s, speed):
    f = [p for p in glob.glob(os.path.join(folder, key + '.*')) if p.lower().endswith(('.ogg', '.oga', '.wav', '.mp3', '.flac'))]
    if len(f) != 1: raise SystemExit(f'{key}: {len(f)} files in {folder}, one is needed')
    need = s * speed + 0.05
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(at), '-t', str(need), '-i', f[0], '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    n = round(s * RATE)
    if len(x) < n * speed: raise SystemExit(f'{key}: ends {n * speed / RATE - len(x) / RATE:.1f} s before the cut does')
    return np.interp(np.arange(n) * speed, np.arange(len(x)), x)


def band(x, low, high):
    """Leaves out what lies under `low` and over `high` Hz, both softly."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** 6) / np.sqrt(1 + (f / high) ** 6), len(x))


def level(x, rms):
    """As loud as asked, and never over 0.9: what sticks out is pressed down softly, not cut off."""
    for _ in range(8):
        x = x * rms / np.sqrt(np.mean(x ** 2)); a = np.abs(x); x = np.where(a > 0.6, np.sign(x) * (0.6 + 0.3 * np.tanh((a - 0.6) / 0.3)), x)
    return x


def main(folder, only):
    with open(os.path.join(ROOT, 'recordings.json'), encoding='utf-8') as f: book = json.load(f)
    for k, s in book['sources'].items():
        if ' '.join(s['licence'].split()[:2]) not in FREE: raise SystemExit(f"{k}: {s['licence']} is not a licence this map takes")
    for kind, q in book['kinds'].items():
        if only and kind not in only: continue
        assert len(q['takes']) == q['n'], kind
        for i, take in enumerate(q['takes']):
            s = q['s'] + (FOLD + 2 * PAD if q.get('loop') else 0)
            x = np.zeros(round(s * RATE))
            for key, at, gain, *speed in take:
                y = band(load(folder, key, at, s, speed[0] if speed else 1), q.get('low', 90), q.get('high', 14000)); x += gain * y / np.sqrt(np.mean(y ** 2))
            if not q.get('loop'):
                t = np.arange(len(x)) / RATE; x *= np.clip(t / q.get('in', 0.03), 0, 1) * np.clip((s - t) / q.get('out', 0.4), 0, 1) ** 1.5
            x = level(x, q['rms']); out = os.path.join(ROOT, 'rec', f'{kind}{i}.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '64k', out], input=x.astype(np.float32).tobytes(), check=True)
            print(f'{kind}{i} {s:.1f} s, average {np.sqrt(np.mean(x ** 2)):.3f}, highest {np.abs(x).max():.2f}, {os.path.getsize(out) // 1024} KB')


if __name__ == '__main__': main(sys.argv[1], sys.argv[2:])
