# Installer Playout sur macOS

1. Installer [Homebrew](https://brew.sh/), puis exécuter `brew install gstreamer`.
2. Dans les [versions GitHub](https://github.com/TiceConnect-Dev/RadioStudioSuite/releases), télécharger l’archive macOS `arm64` pour une puce Apple ou `x64` pour un Mac Intel. Le menu Apple **À propos de ce Mac** indique le type de processeur.
3. Décompresser l’archive, déplacer **TiceConnect Playout.app** dans **Applications**, puis l’ouvrir.

Les préversions sont signées localement lors du build et restent non notariées. Si macOS affiche un avertissement, vérifier que l’archive vient de la page GitHub ci-dessus avant d’autoriser cette application dans **Réglages Système → Confidentialité et sécurité**.

L’application démarre son agent audio à la première consultation et utilise la sortie système sélectionnée sur le Mac. Playout, Cartouchier, Médiathèque et Horloge sont accessibles depuis la même application. Quitter entièrement l’application arrête l’agent intégré. La préécoute sur une sortie séparée et l’encodeur nécessitent un [agent configuré](local-agent.md) et lancé à part. Les postes de studio locaux et l’API de la stack se déploient séparément.

## Publier une préversion

Dans GitHub Actions, lancer le workflow **Application macOS** sur `main`. Il compile l’agent sur chaque architecture, exécute un essai audio, archive les deux applications et publie les résultats sur la page des versions.
