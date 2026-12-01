"""Exercise the MP3 encoder against an isolated, installed Icecast server."""
from base64 import b64encode
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from test_audio import A, CUE, amplitude, generate, read_stereo


def wait_for(check, seconds=10):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            result = check()
            if result:
                return result
        except OSError:
            pass
        time.sleep(.15)
    raise AssertionError("Condition Icecast non atteinte")


def verify(binary, icecast, share, folder):
    config = folder / "icecast.xml"
    password = secrets.token_hex(16)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    config.write_text(f"""<icecast>
    <location>Test</location><admin>test@localhost</admin><hostname>localhost</hostname>
    <authentication><source-password>{password}</source-password>
    <relay-password>{password}</relay-password><admin-user>admin</admin-user>
    <admin-password>{password}</admin-password></authentication>
    <listen-socket><port>{port}</port><bind-address>127.0.0.1</bind-address></listen-socket>
    <paths><logdir>{escape(str(folder))}</logdir><webroot>{escape(str(share / "web"))}</webroot>
    <adminroot>{escape(str(share / "admin"))}</adminroot></paths>
    <logging><accesslog>access.log</accesslog><errorlog>error.log</errorlog><loglevel>3</loglevel></logging>
    </icecast>""")
    base = f"http://127.0.0.1:{port}"
    mount = "/studio-test.mp3"

    def start_icecast():
        return subprocess.Popen([icecast, "-c", config], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    def stop(process):
        if process and process.poll() is None:
            process.terminate()
            process.wait(timeout=8)

    def sources():
        auth = b64encode(f"admin:{password}".encode()).decode()
        request = Request(base + "/admin/stats", headers={"Authorization": f"Basic {auth}"})
        with urlopen(request, timeout=1) as response:
            source = ElementTree.parse(response).getroot().find(f"source[@mount='{mount}']")
            return {} if source is None else {child.tag: child.text for child in source}

    audio = folder / "Programme pilote.wav"
    cue = folder / "Preecoute.wav"
    generate(audio, A, 24)
    generate(cue, CUE, 24)
    local_wave = folder / "programme-local.wav"
    agent_config = folder / "agent.json"
    agent_config.write_text(json.dumps({
        "port": 0,
        "program": {"type": "wave", "path": str(local_wave)},
        "headphones": {"type": "wave", "path": str(folder / "casque.wav")},
        "icecast": {"host": "127.0.0.1", "port": port, "mount": mount, "username": "source",
                    "name": "Validation TiceConnect", "bitrate": 128},
    }))
    token = secrets.token_urlsafe(32)
    station = start_icecast()
    agent = None
    try:
        wait_for(lambda: sources() == {})
        agent = subprocess.Popen(
            [binary, "--agent", agent_config],
            env={**os.environ, "RADIO_AGENT_TOKEN": token, "RADIO_ICECAST_PASSWORD": password},
            stdout=subprocess.PIPE, text=True,
        )
        local = json.loads(agent.stdout.readline())["port"]

        def request(command, **params):
            with socket.create_connection(("127.0.0.1", local), timeout=15) as conn:
                conn.sendall((json.dumps({"token": token, "command": command, **params}) + "\n").encode())
                with conn.makefile() as response:
                    result = json.loads(response.readline())
                    assert result["ok"], result
                    return result

        status = lambda: request("status")
        assert status()["encoder"]["state"] == "idle"
        assert not sources()
        request("play", deck="a", path=str(audio))
        request("play", deck="cue", path=str(cue))
        request("stream_start")
        wait_for(lambda: status()["encoder"]["state"] == "streaming")
        wait_for(lambda: sources().get("title") == "Validation TiceConnect - Programme pilote")
        assert sources()["server_name"] == "Validation TiceConnect"
        with urlopen(base + mount, timeout=5) as response:
            assert response.headers["Content-Type"] == "audio/mpeg"
            encoded = response.read(32_000)
        decoded = folder / "decoded.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "mp3", "-i", "pipe:0",
                        "-ac", "2", "-ar", "48000", str(decoded)],
                       input=encoded, check=True, timeout=10)
        for channel in read_stereo(decoded):
            assert amplitude(channel, .7, 1.2, A) > 2000
            assert amplitude(channel, .7, 1.2, CUE) < 70

        before = status()["decks"]["a"]["position_ms"]
        stop(station)
        wait_for(lambda: status()["encoder"]["state"] == "retrying")
        after = status()["decks"]["a"]["position_ms"]
        assert after > before
        station = start_icecast()
        wait_for(lambda: status()["encoder"]["state"] == "streaming")
        wait_for(lambda: sources().get("title") == "Validation TiceConnect - Programme pilote")
        request("stream_stop")
        wait_for(lambda: status()["encoder"]["state"] == "idle" and not sources())
        assert status()["decks"]["a"]["state"] == "playing"
        request("shutdown")
        assert agent.wait(timeout=15) == 0
    finally:
        stop(agent)
        stop(station)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        verify(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(),
               Path(sys.argv[3]).resolve(), Path(directory))
    print("Flux MP3 Icecast décodé, métadonnées, reconnexion et isolation de la préécoute vérifiés.")
