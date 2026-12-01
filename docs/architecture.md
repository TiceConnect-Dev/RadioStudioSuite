# Architecture

Le serveur central décide des permissions et des états partagés. PostgreSQL conserve les configurations et arbitre les commandes concurrentes. REST porte les commandes et WebSocket distribue les mises à jour. Le transport audio emprunte ses propres connexions.

Les clients React et Tauri restent les choix prévus pour Windows. Les applications dialogueront avec un agent local indépendant. Le prototype Rust et GStreamer valide deux sorties WAV distinctes. La distribution Windows et les périphériques WASAPI doivent faire l’objet d’essais matériels. Le serveur repose sur NestJS et PostgreSQL. Redis pourra être évalué lorsque plusieurs instances du serveur devront partager des événements.

Les premiers risques sont l’isolation de la préécoute, le comportement des périphériques après déconnexion, le maintien de la diffusion hors ligne et la distinction entre réservation d’antenne et confirmation du signal. Les essais sur la station pilote doivent commencer avec une destination de test isolée.
