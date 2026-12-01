# Horloge de studio

Dans Playout, cliquer sur **Ouvrir l’horloge**. Déplacer la fenêtre vers le moniteur studio si nécessaire, puis cliquer sur **Plein écran**. Le bouton de sortie et la touche Échap rendent la fenêtre normale. Une seule horloge s’ouvre par instance.

Avec l’agent déjà démarré et les mêmes variables `RADIO_AGENT_TOKEN` et `RADIO_AGENT_PORT` que Playout, l’horloge peut aussi s’ouvrir directement après [compilation](playout.md#démarrer-en-développement).

```sh
npm start -w @ticeconnect/playout -- --clock
```

L’écran affiche l’heure du système, le décompte jusqu’à la prochaine heure, les sources actives du programme local et le temps restant lorsque le moteur connaît la durée. Il affiche également le prochain fichier de la file automatique. Les cartouches et le secours apparaissent lorsqu’ils jouent. La préécoute est réservée au casque et reste absente de cet écran.

L’horloge continue à consulter l’agent après la fermeture de Playout. En cas de perte de connexion, les informations audio sont remplacées par un état inconnu pendant que l’heure locale continue de s’afficher. La fenêtre dispose uniquement d’un accès de lecture à l’état de l’agent.

L’affichage **Programme local actif** décrit le moteur du poste. La confirmation du signal en diffusion, les états micro, la grille d’émissions et la version web multi-poste restent à intégrer.
