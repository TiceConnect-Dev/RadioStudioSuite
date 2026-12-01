# Moteur audio local

Le moteur Rust/GStreamer lit des fichiers locaux sans serveur ni navigateur. Deux lecteurs indépendants alimentent le mixeur programme. Un troisième pipeline est réservé à la préécoute. Les sorties produisent chacune un signal stéréo à 48 kHz et un vumètre de crête en dBFS. Les mesures sont émises sous forme de lignes JSON sur la sortie standard.

## Compilation et essai

Installer Rust stable, pkg-config et les bibliothèques GStreamer. Sous Debian, utiliser `libgstreamer1.0-dev`, `gstreamer1.0-plugins-base`, `gstreamer1.0-plugins-good` et `gstreamer1.0-plugins-bad`.

```sh
cargo build --locked --manifest-path engine/Cargo.toml
python3 engine/test_audio.py engine/target/debug/ticeconnect-audio
engine/target/debug/ticeconnect-audio --devices
```

Le test génère trois signaux PCM de fréquences différentes. Il mesure les deux canaux de chaque sortie avant, pendant et après le fondu, ainsi que l’isolation de la préécoute.

## Configuration d’une lecture

Enregistrer par exemple ce fichier sous `lecture.json`, puis exécuter `engine/target/debug/ticeconnect-audio lecture.json`.

```json
{
  "deck_a": "titre-a.wav",
  "deck_b": "titre-b.wav",
  "cue": "preparation.wav",
  "program": {"type": "wave", "path": "programme-test.wav"},
  "headphones": {"type": "wave", "path": "casque-test.wav"},
  "crossfade": {"start_ms": 10000, "duration_ms": 2000}
}
```

Les chemins sont relatifs au dossier de lancement. Les fichiers de sortie doivent être nouveaux. Pour une sortie physique, indiquer `{"type":"device","name":"nom affiché par --devices"}`. Deux sorties physiques distinctes sont requises pour utiliser la préécoute avec une sortie programme physique. Les noms ambigus sont refusés.

Le deuxième lecteur et le fondu sont facultatifs. Sans fondu, deux lecteurs configurés démarrent ensemble. Le fondu démarre le deuxième lecteur et fait varier les gains des deux sources. La sortie programme garde une marge de niveau en limitant chaque lecteur à 50 % de gain. La lecture se termine à la fin des fichiers.

Les essais matériels Windows, la gestion d’une déconnexion de périphérique, les entrées micro et le limiteur configurable restent à développer ou à valider avant la station pilote. La distribution devra respecter les obligations LGPL des bibliothèques GStreamer liées dynamiquement ainsi que les licences propres aux greffons et codecs embarqués.

[Playbin](https://gstreamer.freedesktop.org/documentation/playback/playbin.html) · [Audiomixer](https://gstreamer.freedesktop.org/documentation/audiomixer/audiomixer.html) · [Interaudio](https://gstreamer.freedesktop.org/documentation/inter/interaudiosink.html)

Pour piloter la lecture en direct et activer un fichier de secours, démarrer l’[agent audio local](local-agent.md).
