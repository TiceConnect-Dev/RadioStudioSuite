# État du développement

Les fondations du dépôt et la feuille de route sont disponibles. Consulter les phases dans [ROADMAP.md](../ROADMAP.md).

Le choix initial de la licence MIT couvre le code de ce dépôt. Les licences et obligations des composants distribués devront être vérifiées à chaque intégration, notamment pour les greffons et codecs audio.

## Serveur central

L’API prend en charge les sessions, les comptes, les stations, les studios, l’enregistrement des postes et les permissions par station. La réservation d’antenne est transactionnelle et les connexions WebSocket se resynchronisent depuis PostgreSQL.

L’association automatique et l’authentification des postes, les groupes et permissions fines, l’interface Admin et la gestion automatisée des sauvegardes restent à développer. Le moteur, les interfaces de studio et les encodeurs sont suivis dans les phases suivantes.
