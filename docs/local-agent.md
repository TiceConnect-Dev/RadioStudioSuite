# Agent audio local

L’agent maintient les sorties programme et préécoute ouvertes entre les commandes. Les lecteurs, les fichiers et le programme de secours résident sur le poste audio. Le serveur central et les interfaces peuvent se déconnecter pendant la lecture. Un client qui revient interroge l’état courant avec `status`.

## Démarrage

Compiler le [moteur audio](audio-engine.md). Créer un fichier `agent.json` avec les noms exacts fournis par `ticeconnect-audio --devices`.

```json
{
  "port": 17652,
  "program": {"type": "device", "name": "Interface programme"},
  "headphones": {"type": "device", "name": "Interface préécoute"},
  "fallback": "/chemin/vers/secours.wav"
}
```

`headphones` et `fallback` sont facultatifs. Les chemins relatifs partent du répertoire de lancement de l’agent. Fournir un jeton aléatoire via `RADIO_AGENT_TOKEN`, puis lancer `ticeconnect-audio --agent agent.json`. Le port peut valoir `0` pour laisser le système le choisir. L’agent écrit une ligne `agent.ready` contenant le port attribué.

Pour un essai court, remplacer une sortie par `{"type":"wave","path":"essai.wav"}`. Le fichier doit être nouveau. L’écriture dure jusqu’à la commande `shutdown`, qui finalise les en-têtes WAV.

## Commandes

Ouvrir une connexion TCP vers `127.0.0.1` et envoyer un objet JSON UTF-8 suivi d’un saut de ligne. Chaque connexion traite une commande et renvoie une ligne JSON. Fournir le champ `token` dans chaque requête. Le port est réservé aux applications locales de confiance. La requête est limitée à 256 Kio, saut de ligne compris.

| Champ `command` | Paramètres | Effet |
| --- | --- | --- |
| `play` | `deck` (`a`, `b`, `cue`), `path` | Lance un fichier local sur un lecteur libre |
| `stop` | `deck` | Arrête et libère le lecteur |
| `gain` | `deck`, `gain` de 0 à 1 | Change le gain dans la plage du lecteur |
| `auto_start` | `paths`, tableau ordonné de 1 à 500 chemins | Lance un conducteur si les lecteurs programme sont libres |
| `auto_skip` | `sequence` du titre indiqué par `status` | Arrête le titre automatique en cours et avance |
| `auto_stop` | | Vide la file et rend les lecteurs au mode manuel, en laissant le titre en cours jouer |
| `cart_play` | `id` alphanumérique avec tirets, `path`, `gain` entre 0 et 1 | Joue un fichier sur une des deux voies de cartouches du bus programme |
| `cart_stop` | `id` | Arrête la cartouche identifiée |
| `stream_start` | | Connecte une source à la destination Icecast configurée |
| `stream_stop` | | Déconnecte l’encodeur et annule les nouvelles tentatives |
| `status` | | Renvoie l’état des lecteurs, la position, la durée et les crêtes stéréo en dBFS |
| `shutdown` | | Libère les lecteurs, termine les sorties et arrête le processus |

Une réponse `{"ok":true}` à `play` signifie que le démarrage a été demandé à GStreamer. Vérifier `status` pour le passage à `playing` ou l’erreur de décodage. Une commande refusée renvoie `ok: false` et une description de l’erreur. Lorsque le poste dispose d’une sortie préécoute, les fichiers joués sur `cue` utilisent ce bus exclusivement. Une erreur de cette sortie désactive la préécoute et apparaît dans `headphones_error`.

Quand les deux lecteurs programme sont inactifs, le fichier de secours joue en boucle si configuré. Il cède la place lorsqu’un lecteur programme passe à l’état `playing`. Le changement de source peut comporter un court blanc ou chevauchement lié aux tampons audio. Un fichier de secours défectueux est signalé dans l’état et l’agent attend un redémarrage avant de le réessayer.

L’agent conserve la file automatique en mémoire et la fait avancer indépendamment du client. L’état `automation` expose le prochain chemin, le nombre de titres en attente et la dernière erreur de fichier. Quand la file se termine, le secours peut prendre le relais s’il est configuré.

L’état `carts` expose la lecture et les erreurs par identifiant de cartouche. Les deux voies se superposent au programme et leur signal reste hors du bus de préécoute.

L’agent actuel gère une session locale. Le service Windows, le cache du conducteur, la relance automatique et les essais sur cartes audio physiques sont suivis dans la [feuille de route](../ROADMAP.md).

L’[encodeur Icecast](encoder.md) est une option de configuration de l’agent.
