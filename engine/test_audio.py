"""Measure the stereo signals produced by the native engine."""
import array
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import wave

RATE = 48_000
A, B, CUE = 320, 620, 930


def generate(path, frequency, duration):
    samples = array.array("h", (
        int(12_000 * math.sin(math.tau * frequency * i / RATE))
        for i in range(int(duration * RATE))
    ))
    if sys.byteorder != "little":
        samples.byteswap()
    with wave.open(str(path), "wb") as file:
        file.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        file.writeframes(samples.tobytes())


def read_stereo(path):
    with wave.open(str(path), "rb") as file:
        assert (file.getnchannels(), file.getsampwidth(), file.getframerate()) == (2, 2, RATE)
        samples = array.array("h", file.readframes(file.getnframes()))
    if sys.byteorder != "little":
        samples.byteswap()
    return samples[::2], samples[1::2]


def amplitude(samples, start, end, frequency):
    window = samples[int(RATE * start):int(RATE * end)]
    assert len(window) >= (end - start) * RATE - 1
    sine = sum(value * math.sin(math.tau * frequency * i / RATE) for i, value in enumerate(window))
    cosine = sum(value * math.cos(math.tau * frequency * i / RATE) for i, value in enumerate(window))
    return 2 * math.hypot(sine, cosine) / len(window)


def verify(engine, folder):
    config = folder / "test.json"
    files = {name: folder / (name + ".wav") for name in ("a", "b", "cue", "program", "headphones")}
    generate(files["a"], A, 2.5)
    generate(files["b"], B, 2)
    generate(files["cue"], CUE, 2)
    job = {
        "deck_a": str(files["a"]),
        "deck_b": str(files["b"]),
        "cue": str(files["cue"]),
        "program": {"type": "wave", "path": str(files["program"])},
        "headphones": {"type": "wave", "path": str(files["headphones"])},
        "crossfade": {"start_ms": 1000, "duration_ms": 1000},
    }
    config.write_text(json.dumps(job))
    result = subprocess.run([engine, config], capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stderr
    meters = [json.loads(line) for line in result.stdout.splitlines()]
    for output in ("program", "headphones"):
        assert any(m["output"] == output and len(m["dbfs"]) == 2 and max(m["dbfs"]) > -35 for m in meters)

    for program, headphones in zip(read_stereo(files["program"]), read_stereo(files["headphones"])):
        assert amplitude(program, .45, .70, A) > 2500
        assert amplitude(program, .45, .70, B) < 80
        assert amplitude(program, 1.55, 1.70, A) > 650
        assert amplitude(program, 1.55, 1.70, B) > 650
        assert amplitude(program, 2.25, 2.45, A) < 80
        assert amplitude(program, 2.25, 2.45, B) > 2500
        assert amplitude(program, .45, 1.9, CUE) < 80
        assert amplitude(headphones, .45, 1.9, CUE) > 5000
        assert amplitude(headphones, .45, 1.9, A) < 80
        assert amplitude(headphones, .45, 1.9, B) < 80

    original = files["program"].read_bytes()
    result = subprocess.run([engine, config], capture_output=True, text=True, timeout=5)
    assert result.returncode != 0
    assert files["program"].read_bytes() == original


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        verify(Path(sys.argv[1]).resolve(), Path(directory))
    print("Mixage, fondu, vumètres et isolation de la préécoute vérifiés.")
