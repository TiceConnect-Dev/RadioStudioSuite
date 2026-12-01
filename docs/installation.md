# Installation du serveur

Sur Debian 12, utiliser Docker Engine et le greffon Compose. Copier `.env.example` vers `.env`, limiter les permissions du fichier et renseigner les valeurs de [configuration](configuration.md).

```sh
docker compose up -d --build --wait
docker compose ps
docker compose logs server
```

Sous Portainer, créer une stack à partir de `compose.portainer.yaml` et définir les variables au niveau de la stack. Le fichier utilise une image GHCR. Configurer un accès au registre si l’image est privée. Le tag d’un commit permet de figer la version.

## Accéder au serveur

Le port `3000` est interne à Docker. Choisir la publication directe pour un accès sur le réseau local, ou le reverse proxy pour un accès HTTPS.

### Accès direct via Portainer

Dans l’éditeur de la stack, ajouter ces lignes sous `services.server`, au même niveau que `expose`.

```yaml
    ports:
      - "${RADIO_BIND_IP:-127.0.0.1}:${RADIO_HTTP_PORT:-8787}:3000"
```

Dans les variables de la stack, définir `RADIO_BIND_IP` avec l’adresse LAN du serveur Docker, par exemple `192.168.1.50`. Le port hôte par défaut est `8787`. Pour le changer, renseigner `RADIO_HTTP_PORT` avec un port libre. Mettre la stack à jour, puis ouvrir `http://192.168.1.50:8787/docs`. Remplacer l’adresse d’exemple par celle du serveur Docker. L’endpoint `/api/v1/health` permet de vérifier que le serveur répond.

Pour un déploiement Git ou en ligne de commande, ajouter le fichier `compose.lan.yaml` après le fichier de base. Avec l’image GHCR préconstruite et les variables définies dans `.env` :

```sh
docker compose -f compose.portainer.yaml -f compose.lan.yaml up -d --wait
```

La documentation de l’API est disponible sur `/docs`. Playout, Cartouchier et l’horloge de bureau se lancent sur le poste équipé de l’agent audio. Leur installation est décrite dans le [guide Playout](playout.md).

### Accès via Nginx Proxy Manager

Connecter Nginx Proxy Manager et le serveur au réseau Docker partagé `npm_internal`. Depuis le dépôt, démarrer avec `docker compose -f compose.portainer.yaml -f compose.npm.yaml up -d --wait`.

Si la stack est collée dans l’éditeur Portainer, remplacer `networks: [default, backend]` du service `server` par :

```yaml
    networks:
      default:
      backend:
      npm_internal:
        aliases: [ticeconnect-radio-api]
```

Sous le bloc `networks:` à la racine du fichier, ajouter `npm_internal` au même niveau que `backend`, en gardant la configuration existante de `backend` :

```yaml
  npm_internal:
    external: true
```

Dans **Proxy Hosts → Add Proxy Host**, renseigner les champs suivants :

| Champ | Valeur |
| --- | --- |
| Domain Names | Ton domaine, par exemple `radio-api.example.org` |
| Scheme | `http` |
| Forward Hostname / IP | `ticeconnect-radio-api` |
| Forward Port | `3000` |
| Websockets Support | Activé |

Dans l’onglet **SSL**, choisir le certificat du domaine et activer **Force SSL**. Une fois le nom résolu vers le proxy, ouvrir `https://radio-api.example.org/docs` avec ton domaine. Un accès via le proxy utilise le port Docker interne. La publication directe du port hôte est optionnelle.

Pour mettre à jour, sauvegarder PostgreSQL, récupérer la révision cible, reconstruire ou tirer son image et relancer la stack. Vérifier la santé de l’API avant de rétablir les accès opérateurs.
