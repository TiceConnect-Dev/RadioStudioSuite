# Tests

`npm ci && npm run build && npm test` compile et exécute les tests unitaires. Pour le parcours complet du serveur, configurer `TEST_DATABASE_URL` sur une base PostgreSQL de test dédiée. Le test écrit des comptes et des stations dans cette base. Il vérifie l’API, les permissions, deux connexions WebSocket, les commandes concurrentes, la déduplication et la reprise après redémarrage.

Le test de [lecture audio](audio-engine.md) mesure les sorties WAV produites par GStreamer. La validation matérielle et celle des encodeurs se font séparément sur les systèmes et équipements cibles.

Après compilation Rust, lancer `python3 engine/test_agent.py engine/target/debug/ticeconnect-audio` pour tester les commandes, les erreurs, l’ordre du conducteur automatique, le secours et l’isolation de la préécoute sur deux sorties WAV.

`npm test -w @ticeconnect/playout` couvre le transport local de Playout, dont le découpage des réponses et les refus de l’agent. Le parcours de bureau se vérifie avec un agent en mode WAV et deux fichiers distincts. Importer et réordonner les titres, lancer le premier sur A et le second en préécoute, fermer puis rouvrir Playout. Vérifier le maintien de la lecture, la persistance du conducteur et l’isolation des deux signaux.

Le test agent mesure aussi la présence simultanée de deux cartouches et des deux lecteurs sur la sortie programme. Il vérifie le refus d’une troisième cartouche, l’arrêt indépendant et l’isolation du signal de préécoute.

Les tests Playout vérifient les décomptes de l’horloge et la sélection des sources programme. Avec l’agent local, ouvrir l’horloge, lancer le conducteur et fermer la fenêtre Playout. Vérifier la mise à jour des titres, puis arrêter l’agent et vérifier l’apparition de l’état inconnu.

Les tests Playout vérifient l’import récursif d’une piste WAV, la durée extraite, le refus d’un fichier invalide, la déduplication et la conservation du média lors du retrait du catalogue.

Avec Icecast et FFmpeg installés, exécuter `python3 engine/test_icecast.py engine/target/debug/ticeconnect-audio /usr/bin/icecast2 /usr/share/icecast2`. Le test lance un Icecast isolé sur la boucle locale, décode le flux et vérifie le signal, le titre et la reconnexion.
