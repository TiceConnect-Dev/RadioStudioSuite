# Installation du serveur

Sur Debian 12, utiliser Docker Engine et le greffon Compose. Copier `.env.example` vers `.env`, limiter les permissions du fichier et renseigner les valeurs de [configuration](configuration.md).

```sh
docker compose up -d --build --wait
docker compose ps
docker compose logs server
```

Sous Portainer, créer une stack à partir de `compose.portainer.yaml` et définir les variables au niveau de la stack. Le fichier utilise une image GHCR. Configurer un accès au registre si l’image est privée. Le tag d’un commit permet de figer la version.

Le serveur écoute sur 3000 dans le réseau Docker. Pour Nginx Proxy Manager, démarrer avec `docker compose -f compose.yaml -f compose.npm.yaml up -d --build` et configurer le proxy vers `server:3000` avec TLS et prise en charge WebSocket. Un autre reverse proxy peut rejoindre le réseau frontal du projet. Pour exposer temporairement l’application sur le poste local, ajouter une publication sur l’adresse de boucle locale via un fichier Compose personnel.

Pour mettre à jour, sauvegarder PostgreSQL, récupérer la révision cible, reconstruire ou tirer son image et relancer la stack. Vérifier la santé de l’API avant de rétablir les accès opérateurs.
