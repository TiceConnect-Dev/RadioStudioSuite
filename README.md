# TiceConnect Radio Suite

Suite libre d’automation radiophonique pour studios FM, associatifs et web. La première station pilote est Radio Camille En Scène.

Consulter la [feuille de route](ROADMAP.md), [l’architecture](docs/architecture.md) et [l’état du développement](docs/development-status.md).

## Développement

Node.js 24 et npm. Exécuter `npm ci`, `npm run build` et `npm test`.

Démarrer le [serveur central avec Docker](docs/installation.md) et consulter le [contrat API](docs/api.md).

Compiler et tester la [lecture audio locale](docs/audio-engine.md) avec Rust et GStreamer.

Utiliser le [poste Playout](docs/playout.md) pour piloter l’agent audio depuis une fenêtre de bureau.

Le [cartouchier](docs/cart.md) partage le moteur local de Playout et ses sorties.

L’[horloge de studio](docs/clock.md) suit le moteur local dans une fenêtre plein écran.

Importer et rechercher les fichiers de studio dans la [médiathèque locale](docs/library.md).

Envoyer le bus programme vers un serveur de test avec l’[encodeur Icecast](docs/encoder.md).

Installer la [préversion macOS](docs/macos.md) pour accéder à Playout, au cartouchier, à la médiathèque et à l’horloge depuis Applications.
