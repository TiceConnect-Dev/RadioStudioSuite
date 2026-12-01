# Moteur audio

Le moteur doit pouvoir continuer sa lecture lorsque le serveur central ou l’interface se déconnecte. Le prototype doit valider deux lecteurs, une sortie de préécoute distincte et une sortie programme avec un vrai signal.

GStreamer est le moteur candidat. Avant la diffusion pilote, vérifier le choix explicite des périphériques, la latence et la reprise après retrait d’un périphérique. Les critères audio sont suivis dans la [feuille de route](../ROADMAP.md).

[Documentation GStreamer Playbin](https://gstreamer.freedesktop.org/documentation/playback/playbin.html)
