# État du développement

Les fondations du dépôt et la feuille de route sont disponibles. Consulter les phases dans [ROADMAP.md](../ROADMAP.md).

Le choix initial de la licence MIT couvre le code de ce dépôt. Les licences et obligations des composants distribués devront être vérifiées à chaque intégration, notamment pour les greffons et codecs audio.

## Serveur central

L’API prend en charge les sessions, les comptes, les stations, les studios, l’enregistrement des postes et les permissions par station. La réservation d’antenne est transactionnelle et les connexions WebSocket se resynchronisent depuis PostgreSQL.

L’association automatique et l’authentification des postes, les groupes et permissions fines, l’interface Admin et la gestion automatisée des sauvegardes restent à développer. Les interfaces de studio et les encodeurs sont suivis dans les phases suivantes.

## Moteur audio

Le prototype Rust/GStreamer lit et mixe deux fichiers locaux, applique un fondu et route une préécoute indépendante. Le test Linux vérifie les échantillons stéréo sur deux sorties WAV et les mesures de niveau. La sélection des sorties physiques est implémentée via l’inventaire GStreamer. Le routage WASAPI matériel, les scénarios de panne audio, le démarrage de l’agent en tant que service et les applications de studio restent à valider ou à développer.

L’agent audio local accepte des commandes authentifiées sur la boucle locale et continue la lecture quand le client se déconnecte. Il fournit un état des lecteurs, le réglage de gain, la préécoute et un fichier de secours facultatif. Le test Linux couvre la reconnexion, le décodage défectueux, le basculement du secours et l’analyse des deux sorties.

## Playout

La première application de bureau React/Electron pilote l’agent local. Elle importe un conducteur local, permet de le réordonner et lance des fichiers sur les lecteurs A, B ou la préécoute. La lecture du moteur continue lorsque l’application se ferme. La synchronisation du conducteur reste à développer.

Le conducteur automatique s’exécute dans l’agent audio. Le test Linux couvre l’enchaînement, la reprise client, le saut de titre, le retour en manuel et l’ordre des signaux enregistrés. La file en cours est limitée au poste local et à la durée de vie de l’agent.

## Cartouchier

L’onglet Cartouchier fournit trois banques locales et deux voies de lecture indépendantes des lecteurs A et B. Le test Linux vérifie que les deux cartouches se superposent au programme tout en restant isolées de la préécoute.

## Horloge de studio

Une fenêtre en lecture seule affiche l’heure du poste, les sources audio locales et leur temps restant. Le décompte horaire, le prochain titre et le plein écran sont disponibles. La consultation continue après fermeture de la fenêtre Playout. Les états micro et antenne ainsi que la version web restent à intégrer.

## Médiathèque

Le catalogue local de Playout lit les métadonnées, filtre les résultats et envoie les titres vers le conducteur ou la préécoute. Les imports de dossiers, la déduplication par chemin et la persistance du catalogue sont couverts par des tests. La médiathèque partagée et l’analyse audio approfondie restent à développer.

## Encodeur

L’agent peut envoyer le bus programme vers une destination Icecast en MP3. Le démarrage et l’arrêt sont commandés depuis Playout. Le test Linux décode le flux reçu, contrôle le titre publié sur Icecast et exerce une coupure suivie d’une reconnexion.
