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

from test_audio import A, B, CUE, RATE, amplitude, generate, read_stereo

FALLBACK = 1170
AUTO_A, AUTO_B = 1430, 1740
CART_A, CART_B = 1930, 2130


def wait_for_status(request, condition):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        status = request("status")
        if condition(status):
            return status
        time.sleep(.025)
    raise AssertionError(f"État attendu absent : {status}")


def signal_windows(samples, frequency, minimum):
    step = RATE // 10
    return [
        index / 10
        for index in range(len(samples) // step - 1)
        if amplitude(samples, index / 10, (index + 2) / 10, frequency) > minimum
    ]


def verify(binary, folder):
    config = folder / "agent.json"
    files = {name: folder / (name + ".wav") for name in ("a", "b", "cue", "fallback", "auto_a", "auto_b", "cart_a", "cart_b", "program", "headphones")}
    for name, frequency in (("a", A), ("b", B), ("cue", CUE), ("fallback", FALLBACK)):
        generate(files[name], frequency, 4)
    generate(files["auto_a"], AUTO_A, 1.2)
    generate(files["auto_b"], AUTO_B, 1.2)
    generate(files["cart_a"], CART_A, 3)
    generate(files["cart_b"], CART_B, 3)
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
        for name in ("cart_a", "cart_b"):
            assert request("cart_play", id=name.replace("_", "-"), path=str(files[name]), gain=1)["ok"]
        assert not request("cart_play", id="cart-a", path=str(files["cart_a"]), gain=1)["ok"]
        assert not request("cart_play", id="cart-c", path=str(files["cart_b"]), gain=1)["ok"]
        assert not request("play", deck="a", path=str(files["b"]))["ok"]
        assert not request("gain", deck="a", gain=1.5)["ok"]
        first = request("status")
        time.sleep(1.15)
        later = request("status")
        assert later["decks"]["a"]["state"] == "playing"
        assert later["decks"]["a"]["duration_ms"] == 4000
        assert later["decks"]["a"]["position_ms"] > (first["decks"]["a"]["position_ms"] or 0)
        assert later["cue_available"]
        assert later["carts"]["cart-a"]["state"] == "playing"
        assert later["carts"]["cart-b"]["state"] == "playing"
        assert request("cart_stop", id="cart-a")["ok"]
        assert request("cart_stop", id="cart-b")["ok"]
        assert not request("status")["carts"]
        assert request("status")["decks"]["a"]["state"] == "playing"
        assert later["fallback"]["state"] == "idle"
        assert max(later["levels"]["program"]) > -35
        assert request("gain", deck="b", gain=0)["ok"]
        assert request("stop", deck="cue")["ok"]
        assert request("status")["decks"]["cue"]["state"] == "idle"
        for deck in ("a", "b"):
            assert request("stop", deck=deck)["ok"]
        time.sleep(.65)
        assert request("status")["fallback"]["state"] == "playing"
        assert not request("auto_start", paths=[])["ok"]
        assert request("auto_start", paths=[
            str(files["auto_a"]), str(folder / "absent.wav"), str(corrupt), str(files["auto_b"]),
        ])["ok"]
        first_auto = wait_for_status(request, lambda status: status["decks"]["a"]["state"] == "playing")
        assert first_auto["automation"]["remaining"] == 3
        assert first_auto["automation"]["deck"] == "a"
        assert not request("play", deck="b", path=str(files["b"]))["ok"]
        assert not request("stop", deck="a")["ok"]
        # No client remains connected while the first track ends.
        time.sleep(.4)
        later_auto = wait_for_status(request, lambda status: status["decks"]["a"]["position_ms"] is not None
                                     and status["decks"]["a"]["position_ms"] > (first_auto["decks"]["a"]["position_ms"] or 0))
        assert later_auto["automation"]["state"] == "running"
        second_auto = wait_for_status(request, lambda status: status["decks"]["b"]["state"] == "playing")
        assert second_auto["automation"]["skipped"] == 2
        assert "corrupt.wav" in second_auto["automation"]["last_error"]
        wait_for_status(request, lambda status: status["automation"]["state"] == "completed")
        wait_for_status(request, lambda status: status["fallback"]["state"] == "playing"
                        and (status["fallback"]["position_ms"] or 0) > 550)

        assert request("auto_start", paths=[str(files[name]) for name in ("a", "b", "a")])["ok"]
        next_run = wait_for_status(request, lambda status: status["decks"]["a"]["state"] == "playing")
        sequence = next_run["automation"]["sequence"]
        assert not request("auto_skip", sequence=first_auto["automation"]["sequence"])["ok"]
        assert request("auto_skip", sequence=sequence)["ok"]
        wait_for_status(request, lambda status: status["decks"]["b"]["state"] == "playing")
        assert not request("auto_skip", sequence=sequence)["ok"]
        assert request("auto_stop")["ok"]
        manual = request("status")
        assert manual["automation"]["state"] == "stopped"
        assert manual["automation"]["remaining"] == 0
        assert manual["decks"]["b"]["state"] == "playing"
        assert request("stop", deck="b")["ok"]
        assert request("shutdown")["ok"]
        assert process.wait(timeout=12) == 0
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=5)

    for program, headphones in zip(read_stereo(files["program"]), read_stereo(files["headphones"])):
        fallback = signal_windows(program, FALLBACK, 2500)
        first_auto = signal_windows(program, AUTO_A, 2500)
        second_auto = signal_windows(program, AUTO_B, 2500)
        assert fallback and first_auto and second_auto
        assert fallback[0] < first_auto[0] < second_auto[0] < fallback[-1], (fallback, first_auto, second_auto)
        a = set(signal_windows(program, A, 2500))
        b = set(signal_windows(program, B, 2500))
        cue = set(signal_windows(headphones, CUE, 5000))
        carts = set(signal_windows(program, CART_A, 750)) & set(signal_windows(program, CART_B, 750))
        simultaneous = a & b & cue & carts
        assert simultaneous, "Les trois lecteurs doivent produire un signal simultanément"
        stable = [start for start in simultaneous if round(start - .1, 1) in simultaneous
                  and round(start + .1, 1) in simultaneous]
        assert stable, "Le signal de préécoute doit être mesurable hors transition"
        for start in stable:
            assert amplitude(program, start, start + .2, CUE) < 80
            for frequency in (A, B, AUTO_A, AUTO_B, CART_A, CART_B):
                assert amplitude(headphones, start, start + .2, frequency) < 80



if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        verify(Path(sys.argv[1]).resolve(), Path(directory))
    print("Agent local, conducteur automatique, cartouches, secours et isolation de la préécoute vérifiés.")
