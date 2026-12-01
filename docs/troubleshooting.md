# Diagnostic

- Vérifier les conteneurs avec `docker compose ps` et les erreurs avec `docker compose logs server db`.
- Si l’API est saine mais le poste ne se synchronise pas, vérifier la prise en charge WebSocket du proxy, la validité de la session et l’accès à la station.
- Un HTTP 409 sur une réservation peut indiquer qu’un autre studio est déjà réservé. Consulter l’instantané avant une nouvelle commande.
