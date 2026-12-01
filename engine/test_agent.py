"""Exercise the local agent with fresh clients and inspect the resulting audio."""
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time

from test_audio import A, B, CUE, amplitude, generate, read_stereo

FALLBACK = 1170


def verify(binary, folder):
    config = folder / "agent.json"
    files = {name: folder / (name + ".wav") for name in ("a", "b", "cue", "fallback", "program", "headphones")}
    for name, frequency in (("a", A), ("b", B), ("cue", CUE), ("fallback", FALLBACK)):
        generate(files[name], frequency, 4)
    config.write_text(json.dumps({
        "port": 0,
        "fallback": str(files["fallback"]),
        "program": {"type": "wave", "path": str(files["program"])},
        "headphones": {"type": "wave", "path": str(files["headphones"])},
    }))
    token = secrets.token_urlsafe(32)
    process = subprocess.Popen(
        [binary, "--agent", config],
        env={**os.environ, "RADIO_AGENT_TOKEN": token},
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        ready = json.loads(process.stdout.readline())
        assert ready["type"] == "agent.ready"

        def request(command, *, secret=token, **params):
            with socket.create_connection(("127.0.0.1", ready["port"]), timeout=15) as client:
                data = json.dumps({"token": secret, "command": command, **params})
                client.sendall((data + "\n").encode())
                with client.makefile("rb") as response:
                    return json.loads(response.readline())

        assert not request("status", secret="incorrect")["ok"]
        assert not request("play", deck="a", path=str(folder / "absent.wav"))["ok"]
        corrupt = folder / "corrupt.wav"
        corrupt.write_bytes(b"not audio\n")
        assert request("play", deck="b", path=str(corrupt))["ok"]
        for _ in range(80):
            if request("status")["decks"]["b"]["state"] == "error":
                break
            time.sleep(.025)
        else:
            raise AssertionError("Une erreur de décodage doit être visible")
        time.sleep(.65)
        assert request("status")["fallback"]["state"] == "playing"
        for deck in ("a", "b", "cue"):
            assert request("play", deck=deck, path=str(files[deck]))["ok"]
        assert not request("play", deck="a", path=str(files["b"]))["ok"]
        assert not request("gain", deck="a", gain=1.5)["ok"]
        first = request("status")
        time.sleep(1.15)
        later = request("status")
        assert later["decks"]["a"]["state"] == "playing"
        assert later["decks"]["a"]["duration_ms"] == 4000
        assert later["decks"]["a"]["position_ms"] > (first["decks"]["a"]["position_ms"] or 0)
        assert later["cue_available"]
        assert later["fallback"]["state"] == "idle"
        assert max(later["levels"]["program"]) > -35
        assert request("gain", deck="b", gain=0)["ok"]
        assert request("stop", deck="cue")["ok"]
        assert request("status")["decks"]["cue"]["state"] == "idle"
        for deck in ("a", "b"):
            assert request("stop", deck=deck)["ok"]
        time.sleep(.65)
        assert request("status")["fallback"]["state"] == "playing"
        assert request("shutdown")["ok"]
        assert process.wait(timeout=12) == 0
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=5)

    for program, headphones in zip(read_stereo(files["program"]), read_stereo(files["headphones"])):
        assert amplitude(program, .31, .56, FALLBACK) > 2500
        assert amplitude(program, 1.13, 1.48, FALLBACK) < 80
        assert amplitude(program, 1.13, 1.48, A) > 2500
        assert amplitude(program, 1.13, 1.48, B) > 2500
        assert amplitude(program, 1.13, 1.48, CUE) < 80
        assert amplitude(headphones, 1.13, 1.48, CUE) > 5000
        assert amplitude(headphones, 1.13, 1.48, A) < 80
        assert amplitude(headphones, 1.13, 1.48, B) < 80


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        verify(Path(sys.argv[1]).resolve(), Path(directory))
    print("Agent local, reprise client, mixage et isolation de la préécoute vérifiés.")
