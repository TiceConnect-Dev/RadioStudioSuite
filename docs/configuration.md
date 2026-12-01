# Configuration

- `POSTGRES_PASSWORD` est le secret de la base. Pour l’URL construite par Compose, générer sa valeur avec `openssl rand -hex 32`.
- `BOOTSTRAP_ADMIN_EMAIL` et `BOOTSTRAP_ADMIN_PASSWORD` créent le premier administrateur au démarrage. Utiliser un mot de passe unique d’au moins 12 caractères. Après connexion, retirer les deux variables et recréer le conteneur. Un compte existant conserve ses droits et son mot de passe.
- `DATABASE_URL` définit la connexion PostgreSQL pour un lancement hors Compose.
- `PORT` définit le port HTTP pour un lancement hors Compose.

Les jetons doivent être conservés comme des mots de passe. Terminer TLS sur le proxy et restreindre le réseau backend à PostgreSQL et au serveur.
