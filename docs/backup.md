# Sauvegarde et restauration

Depuis le répertoire de la stack, réserver un emplacement privé pour les sauvegardes.

```sh
umask 077
mkdir -p backups
docker compose exec -T db pg_dump -U radio -d radio -Fc > backups/radio.dump
docker compose exec -T db pg_restore -l < backups/radio.dump
```

Restaurer d’abord dans une base de validation vide, avec le même rôle PostgreSQL. Pour la mise en production, suivre ce principe sur une nouvelle stack isolée, tester l’API puis basculer le proxy.

```sh
docker compose exec -T db createdb -U radio radio_validation
docker compose exec -T db pg_restore -U radio -d radio_validation --exit-on-error < backups/radio.dump
```

Le dump contient les données de compte et les sessions hachées. Restreindre son accès, le chiffrer avant archivage externe et tester régulièrement la restauration.
