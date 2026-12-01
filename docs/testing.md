# Tests

`npm ci && npm run build && npm test` compile et exécute les tests unitaires. Pour le parcours complet du serveur, configurer `TEST_DATABASE_URL` sur une base PostgreSQL de test dédiée. Le test écrit des comptes et des stations dans cette base. Il vérifie l’API, les permissions, deux connexions WebSocket, les commandes concurrentes, la déduplication et la reprise après redémarrage.

La validation audio, matérielle et des encodeurs est planifiée séparément sur les systèmes et équipements cibles.
