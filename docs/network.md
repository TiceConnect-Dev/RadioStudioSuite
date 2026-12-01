# Réseau

Les postes atteignent le proxy sur HTTPS et WSS. Le proxy transmet les requêtes vers le conteneur serveur sur 3000. PostgreSQL reste sur le réseau Docker interne. La configuration standard ne publie aucun port hôte.

Les connexions audio vers un serveur Icecast, Shoutcast ou AzuraCast seront établies par l’encodeur du studio. Le serveur central transporte uniquement les commandes et les états applicatifs.
