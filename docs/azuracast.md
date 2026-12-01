# AzuraCast

L’intégration prévue utilise un compte streamer/DJ de la station et les paramètres de connexion fournis par son instance. Les appels API et la connexion de source audio ont des rôles distincts. L’API Now Playing sert à observer l’état et les statistiques disponibles. L’envoi audio et des métadonnées dépend du protocole et de la configuration de la station.

La phase de validation utilisera une instance ou une station de test. Vérifier le retour à l’AutoDJ après une déconnexion, la transmission des métadonnées et le maintien de la même URL d’écoute. Aucune opération sur la station pilote n’est requise pour valider le serveur central.

[API AzuraCast](https://www.azuracast.com/docs/developers/apis/) · [Documentation Icecast](https://icecast.org/docs/icecast-latest/)
