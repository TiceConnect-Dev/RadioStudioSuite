# Feuille de route

| Phase | Travail | Validation attendue |
| --- | --- | --- |
| 0 | Monorepo, architecture, licences, CI | Installation des dépendances et compilation reproductibles |
| 1 | PostgreSQL, sessions, permissions, stations, studios, postes, REST et WebSocket | Deux sessions partagent un état persistant et retrouvent une version à jour après reconnexion |
| 2 | Agent audio local, lecteurs, périphériques, mixage, préécoute, vumètres et fondus | Deux sources réelles et deux sorties isolées, validées sous Windows |
| 3 | Playout, Cart, Clock, Music | Un jingle réel se joue sur la sortie antenne et son état apparaît sur deux postes |
| 4 | Encoder, AzuraCast, Icecast, Shoutcast | Flux de test décodable, métadonnées et repli AutoDJ mesurés |
| 5 | Scheduler, grilles, horloges, règles de rotation et conducteurs | Conducteur reproductible, conflits remontés |
| 6 | Control, transfert, disponibilité et cache hors ligne | Prises concurrentes arbitrées, panne et reprise exercées |
| 7 | Production, Logger, Monitor, News, Ads, Web et Remote | Parcours fonctionnels validés pour chaque module |
| 8 | Installateur Windows, images GHCR, charge, sécurité et endurance | Déploiement propre, restauration et essai prolongé avant publication stable |
