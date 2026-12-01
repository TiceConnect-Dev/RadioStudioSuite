# Médiathèque locale

Dans Playout, choisir **Médiathèque**. **Importer des fichiers** accepte une sélection multiple. **Importer des dossiers** parcourt leurs sous-dossiers. Le catalogue référence les fichiers sur disque et lit leurs métadonnées intégrées.

La recherche combine les mots saisis dans le titre, l’artiste, l’album, l’année et les genres, indépendamment de la casse et des accents. Le filtre **Genre** affine les résultats. Le titre du fichier sert de libellé lorsque les métadonnées audio ne contiennent aucun titre.

Chaque chemin canonique est importé une fois. Le bilan d’import indique les titres ajoutés, les fichiers déjà référencés et les erreurs rencontrées. Le catalogue est sauvegardé dans `library.json` dans le profil Playout. Les fichiers sources restent à leur emplacement.

Sélectionner un titre pour l’ajouter au conducteur ou le préécouter sur la sortie casque configurée dans l’agent. **Retirer du catalogue** enlève uniquement sa référence de la médiathèque. Les lignes déjà ajoutées au conducteur et les fichiers audio sont préservés.

Cette version est locale au poste. Le catalogue partagé, l’édition des métadonnées, la détection des copies à des chemins différents et les analyses de niveau ne sont pas encore disponibles.
