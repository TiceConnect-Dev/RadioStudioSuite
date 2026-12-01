# Playout

Playout est le poste de diffusion manuelle et automatique de TiceConnect Radio Suite. Il pilote l’[agent audio local](local-agent.md) du poste et affiche les positions, durées et niveaux mesurés par GStreamer. Le conducteur est sauvegardé dans le profil local de Playout.

## Démarrer en développement

Compiler et démarrer l’agent avec un port fixe, par exemple 17652. Utiliser une sortie casque distincte pour activer la préécoute. Dans le terminal de Playout, définir `RADIO_AGENT_TOKEN` avec la même valeur que celle de l’agent et renseigner `RADIO_AGENT_PORT` si le port choisi diffère de 17652. Le jeton reste dans le processus natif de l’application.

```sh
npm ci
npm run build -w @ticeconnect/playout
npm start -w @ticeconnect/playout
```

Electron télécharge son exécutable au premier lancement si nécessaire. Sous Linux, une session graphique est requise. L’installateur Windows et le démarrage de l’agent en tant que service restent à réaliser.

## Préparer et jouer un titre

1. **Ajouter des fichiers** ouvre le sélecteur du système. Choisir un ou plusieurs fichiers locaux.
2. Sélectionner une ligne et utiliser les flèches pour modifier l’ordre du conducteur.
3. Choisir **Lancer** sur le lecteur A ou B, ou **Écouter** pour la préécoute. A et B peuvent jouer simultanément.
4. Utiliser **Arrêter** sur le lecteur concerné. Le conducteur permet de retirer une ligne tout en laissant le fichier d’origine sur disque.

Fermer ou relancer Playout laisse l’agent continuer son travail. À la réouverture, les lecteurs affichent le dernier état reçu de l’agent. L’indicateur de programme décrit l’état du moteur local. Le futur encodeur devra confirmer la diffusion vers la station.

## Enchaîner le conducteur

Quand A et B sont libres, **Lancer le conducteur** place une copie de la liste dans l’agent. Celui-ci joue les titres dans l’ordre et alterne entre A et B. Le titre suivant s’affiche dans Playout, même après réouverture de la fenêtre. La préécoute reste disponible pendant la diffusion automatique.

**Passer le titre** arrête le titre en cours et avance dans la file. **Reprendre en manuel** libère les commandes A et B en laissant le titre en cours jouer. Les modifications du conducteur local s’appliquent au prochain lancement. Si un fichier est absent ou illisible, l’agent le signale et passe au suivant.

Les enchaînements se font en fin de fichier. La file active est conservée en mémoire de l’agent. Les formes d’onde, les fondus pilotés depuis Playout, la restauration après redémarrage de l’agent et la synchronisation entre postes restent à développer.

## Choix technique

Cette première application de bureau utilise React et Electron. Le processus Node d’Electron peut ouvrir le sélecteur natif et dialoguer avec l’agent TCP existant. Le rendu dispose d’un ensemble limité de commandes via le preload isolé. Le moteur Rust/GStreamer demeure autonome. Ce choix permet de valider le parcours du premier poste à partir du monorepo Node existant, avec un coût de distribution plus élevé qu’un client Tauri.

[Documentation sécurité Electron](https://www.electronjs.org/docs/latest/tutorial/security)
