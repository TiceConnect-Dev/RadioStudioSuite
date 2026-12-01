# API centrale

Le serveur publie Swagger UI sur `/docs` et le contrat OpenAPI sur `/docs-json`. Les endpoints applicatifs commencent par `/api/v1`.

1. Un administrateur ouvre une session avec `POST /sessions` et transmet ensuite le jeton via `Authorization: Bearer …`. Le jeton expire après 12 heures. `DELETE /sessions/current` le révoque.
2. Il crée une station, un ou plusieurs studios, des postes et des comptes, puis attribue les rôles par station avec `PUT /stations/{stationId}/members`.
3. Un lecteur peut obtenir un instantané. Un opérateur peut également réserver ou libérer un studio. Une réservation identifie une autorisation applicative. La présence d’un signal audio devra être confirmée par le futur encodeur.

Une commande de réservation contient `commandId` (UUID), `studioId` et `action` (`reserve` ou `release`). Une relance à l’identique avec le même compte renvoie le premier accusé de réception. Une commande incompatible renvoie HTTP 409. Seule une commande réussie est mémorisée.

## WebSocket

Ouvrir `/api/v1/realtime` en WSS derrière le proxy. Dans les cinq secondes, envoyer un message JSON avec `type: "studio.subscribe"`, `stationId` et `token`. Le serveur transmet un instantané immédiatement, puis vérifie la révision et les droits chaque seconde. Le client renouvelle l’abonnement après une reconnexion et remplace son état par l’instantané reçu. Le champ `revision` est une chaîne décimale afin de préserver la précision d’un entier PostgreSQL sur 64 bits.

L’instantané comprend le nom de la station, les studios et postes enregistrés, ainsi que l’identifiant du studio réservé. Le serveur clôt la connexion lors de la révocation ou de l’expiration de la session.
