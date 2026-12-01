# Encodeur Icecast

L’agent local sait envoyer son bus programme vers un serveur Icecast en MP3 stéréo 44,1 kHz. Une branche distincte alimente l’encodeur. La sortie locale et le casque gardent leurs propres pipelines. Une panne Icecast déclenche une nouvelle tentative toutes les deux secondes, sans arrêter la lecture locale.

## Essai isolé

Ajouter un objet `icecast` à la [configuration de l’agent](local-agent.md). Cet exemple cible un serveur de test local.

```json
{
  "host": "127.0.0.1",
  "port": 8000,
  "mount": "/studio-test.mp3",
  "username": "source",
  "name": "TiceConnect Studio",
  "bitrate": 128
}
```

Fournir le mot de passe de la source dans `RADIO_ICECAST_PASSWORD` au lancement de l’agent. Playout n’a besoin que de son jeton de commande de l’agent. Le flux ne démarre qu’après **Démarrer le flux** dans Playout ou une commande `stream_start` authentifiée. **Arrêter le flux** ferme la connexion de source et laisse la lecture locale continuer.

Icecast reçoit le nom de la station et le nom du fichier programme en cours. Les cartouches se superposent au programme et la préécoute reste hors du flux. Le champ `encoder` de la réponse `status` expose l’état, la demande de diffusion et la dernière erreur de connexion.

Cette version gère une destination Icecast et un débit MP3 configurable. Le contrôle explicite du transport TLS, les destinations multiples, Shoutcast et le scénario de prise et de rendu d’antenne AzuraCast restent à valider ou à développer. Utiliser un serveur isolé ou un réseau de confiance pour cet essai.

[Configuration Icecast](https://icecast.org/docs/icecast-latest/config_file/) · [Plugin GStreamer Shout2](https://gstreamer.freedesktop.org/documentation/shout2/index.html)
