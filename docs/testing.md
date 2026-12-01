# Tests

`npm ci && npm run build && npm test` compile et exécute les tests unitaires. Pour le parcours complet du serveur, configurer `TEST_DATABASE_URL` sur une base PostgreSQL de test dédiée. Le test écrit des comptes et des stations dans cette base. Il vérifie l’API, les permissions, deux connexions WebSocket, les commandes concurrentes, la déduplication et la reprise après redémarrage.

Le test de [lecture audio](audio-engine.md) mesure les sorties WAV produites par GStreamer. La validation matérielle et celle des encodeurs se font séparément sur les systèmes et équipements cibles.

Après compilation Rust, lancer `python3 engine/test_agent.py engine/target/debug/ticeconnect-audio` pour tester les commandes, les erreurs, le secours et l’isolation de la préécoute sur deux sorties WAV.
