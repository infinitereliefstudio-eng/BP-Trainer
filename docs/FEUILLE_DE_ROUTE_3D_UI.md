# Feuille de route : interface et passage en 3D

Rédigée le 26 novembre 2026, après les réponses de Tristan aux deux analyses ([ANALYSE_3D.md](ANALYSE_3D.md), [ANALYSE_UI.md](ANALYSE_UI.md)). **Rien n'est lancé** : chaque étape attend son feu vert, comme d'habitude.

## 1. Ce que Tristan a décidé

1. **La 3D, jusqu'au bout.** Ce qui compte pour lui : *jouer avec les logiques d'Unreal dans un monde 3D, avec les outils et les possibilités qui vont avec*, et *un rendu qui se rapproche de l'éditeur*. La vue de dessus est aujourd'hui l'une des plus grosses limites sur ces deux points. Elle reste bien, mais comme l'une des vues d'UE : **Perspective, plus les vues orthographiques Top, Bottom, Left, Right, Front, Back**. Objectif : les marches **A, B et C** de l'analyse 3D. Le prototype 3D-0 reste la première étape du chantier, pour vérifier la tenue et le confort sur le Pixel avant de construire dessus. Ce n'est plus une étape « pour décider si on continue ».
2. **L'ordre** : Tristan demande l'organisation la plus logique (§ 2).
3. **Les trois familles et la « Vue UE pure »** : validées (comme dans UE / ajout de l'appli en ambre / geste tactile en pointillé).
4. **L'aspect** : comme UE (boutons plats et denses, zone de toucher d'au moins 44 px).
5. **La fiche de leçon** : à essayer en tiroir latéral.

## 2. L'ordre proposé et pourquoi

Trois règles :
- **Poser les fondations avant de construire dessus.** Les jetons, les composants, les icônes et le marquage des trois familles servent à tout le reste, y compris aux centaines d'éléments que la 3D va ajouter (barre du viewport, gizmo, boutons de caméra). Les poser après, ce serait les repasser partout.
- **Ne rien faire deux fois.** La barre d'outils du niveau et du viewport n'a de sens qu'avec la 3D : elle se fait **avec** la 3D. La prise en main des gestes se fait **à la fin**, quand les gestes de la 3D (orbite, gizmo, regard) existent.
- **Garder l'appli utilisable entre deux étapes.** Chaque version laisse un ensemble complet et testé ; une revue ferme chaque phase, comme pour les chantiers précédents.

| Phase | Versions | Contenu | Pourquoi à ce moment |
| --- | --- | --- | --- |
| **1. Fondations** | UI-1, UI-4 | Jetons (couleurs UE, tailles, espacements), composants communs, jeu d'icônes SVG, aspect plat « comme UE », taille du texte réglable ; puis les trois familles (`data-origin`, ambre réservé, pointillé tactile, jaune des avertissements), la « Vue UE pure », la liste des éléments et son test | Tout ce qui suit s'appuie dessus |
| **2. Le monde en 3D (marche A)** | 3D-0, 3D-1, 3D-2 (+ UI-6) | Prototype : Play dessiné en 3D (three.js), caméra suiveuse, réglage « Vue 3D (essai) », essai sur le Pixel ; puis l'éditeur de niveau avec **Perspective, Top, Bottom, Left, Right, Front, Back**, gestes d'orbite, sélection, pose sur une surface, « F » ; la barre du niveau et la barre du viewport d'UE 5.8 (Select, Move, Rotate, Scale, World / Local, accrochage, Lit) ; le Viewport du Blueprint en 3D et le gizmo ; relecture des textes des étapes | Avancée à la demande de Tristan (26 nov., 14 h 17), pour la tester tôt sur le téléphone ; la barre du viewport arrive avec ce qu'elle commande |
| *Revue* | | Revue de la marche A | |
| **3. L'appli et l'éditeur de graphe** | UI-2, UI-3, UI-5 | Accueil « Aujourd'hui », rail Apprendre / Consulter / Créer / Réglages, parcours repliable en chapitres ; fiche de leçon en tiroir et écran de fin d'étape ; Blueprint Editor façon UE 5.8 (barre en icônes, onglets de graphes dessous, fil d'Ariane, Zoom, filigrane, icônes des nœuds, My Blueprint) | Indépendant de la 3D : pendant ce temps, Tristan teste la marche A sur son téléphone, avant qu'on construise la marche B dessus |
| *Revue* | | Revue de l'interface | |
| **4. La hauteur dans la logique (marche B)** | 3D-3, 3D-4, 3D-5 | Z dans le modèle et les nœuds (format 20) ; collisions et Line Trace en 3D ; sol par défaut ; gravité, saut, chute, Kill Z ; toutes les étapes revérifiées ; premières étapes 3D (sauter sur une plateforme, un étage, un monte-charge vertical) | Construite sur la marche A, une fois qu'elle a été testée sur le téléphone |
| *Revue* | | Revue de la marche B | |
| **5. Le personnage et la caméra d'UE (marche C)** | 3D-6 et suivantes | Spring Arm et Camera, Enhanced Input en Axis2D (bouger et regarder), Add Controller Yaw / Pitch Input, déplacement relatif à la caméra, Possess, Pitch et Roll ; reprise des étapes à touche ; nouvelles étapes | S'appuie sur la gravité et les collisions 3D |
| *Revue* | | Revue de la marche C | |
| **6. Finitions** | UI-7 | Prise en main des gestes (ceux de la 3D compris), bouton Retour d'Android | Quand tous les gestes existent |

Ordre de grandeur : **5 versions d'interface, 6 de 3D pour A et B, 5 ou plus pour C, 1 de finitions**, plus une revue par phase.

**Choix de Tristan (26 nov., 14 h 17)** : la marche A passe juste après les fondations, pour pouvoir tester la 3D tôt sur le téléphone ; le reste de l'ordre est validé.

## 3. La caméra de Play, une fois la marche C faite

Dans UE, la caméra n'est pas un réglage du jeu : c'est un **composant du Blueprint du pion** (Spring Arm et Camera dans le Character du modèle Third Person). La marche C fera pareil :
- pendant les marches A et B : la caméra suiveuse en hauteur, plus le bouton « Vue de dessus » (ajout de l'appli, en ambre) ;
- avec C : le pion du joueur reçoit un Spring Arm et une Camera, comme le modèle Third Person ; les étapes pourront changer de caméra en changeant le Blueprint, comme dans UE.

Bonne nouvelle pour les étapes à touche : le modèle Third Person d'UE fait tourner le personnage dans le sens où il marche (Orient Rotation to Movement). « Le joueur regarde où il marche » reste donc vrai. Ce qui change, c'est que le joystick pousse par rapport à la caméra. À confirmer étape par étape pendant la marche C.

## 4. Avancement

| Étape | Version | État |
| --- | --- | --- |
| UI-1, bases visuelles (jetons, aspect plat comme UE, icônes, taille du texte) | V7.75 | **fait** (lancée le 26 nov. à 14 h 21) |
| UI-4, les trois familles et la « Vue UE pure » ([INTERFACE_FAMILLES.md](INTERFACE_FAMILLES.md)) | V7.76 | **fait** (lancée à 15 h 01) |
| 3D-0, prototype de Play en 3D (three.js, caméra suiveuse, Réglages › Play › Vue 3D (essai), bouton « Dessus ») | V7.77 | **fait** (lancée le 26 nov. à 15 h 41) ; à essayer sur le Pixel |
| 3D-1, éditeur de niveau en 3D (Viewport Type : Perspective, Top, Bottom, Left, Right, Front, Back ; Lit, Unlit, Wireframe ; orbite, sélection, glisser au sol, poser sous le doigt, « F ») | V7.78 | **fait** (lancée le 26 nov. à 17 h 09) |
| 3D-2, première partie : gizmo Move / Rotate / Scale, World / Local, accrochage ; Viewport du Blueprint en 3D | V7.79 | **fait** (lancée le 26 nov. à 17 h 45) |
| 3D-2, seconde partie : relecture des textes des étapes ; UI-6 (barre principale de l'éditeur de niveau d'UE 5.8, Eject / Possess) | V7.80 | **fait** : **phase 2 (marche A) terminée** |
| Revue de la marche A ([REVUE_MARCHE_A.md](REVUE_MARCHE_A.md)) | V7.81 à V7.83 | **faite le 27 nov.**, corrections faites (V7.81 à V7.83, dont Scale comme dans UE) ; essais de Tristan avant la revue : « la navigation est fluide et naturelle » |
| UI-2, première partie : rail Apprendre / Consulter / Créer / Réglages, accueil « Aujourd'hui », Mes projets en page | V7.84 | **fait** (lancée le 27 nov. à 14 h 09) |
| UI-2, seconde partie : parcours en niveaux et chapitres repliables, recherche, filtres, légende des codes | V7.85 | **fait** |
| UI-3, première partie : la fiche de leçon en panneau à droite (graphe visible et utilisable à gauche), Agrandir, en portrait par le bas | V7.86 | **fait** (lancée le 28 nov. à 17 h 12) |
| UI-3, seconde partie : l'écran de fin d'étape (bilan court, À retenir, Le refaire dans UE5, Étape suivante, Revoir ma solution, Bilan détaillé) | V7.87 | **fait** |
| UI-5, première partie : la barre du Blueprint Editor d'UE 5.8 (icône et libellé, Browse, Hide Unrelated grisé, Debug Object à droite) ; les onglets de graphes sur leur propre ligne (choix de Tristan), les fonctions ouvertes gardent leur onglet | V7.88 | **fait** (lancée le 28 nov. à 18 h 37) |
| UI-5, seconde partie : le graphe (fil d'Ariane, Zoom, filigrane BLUEPRINT, icônes d'en-tête, reflet, grille plus sombre) ; My Blueprint (recherches, « + Add », « (Self) », sections en capitales, Macros) | V7.89 | **fait** : **phase 3 terminée** ; prochaine étape : la revue de l'interface, sur son feu vert |
| Revue de l'interface ([REVUE_INTERFACE.md](REVUE_INTERFACE.md)) | V7.90, V7.91 | **faite le 28 nov.**, corrections faites |
| 3D-3, première partie : Z dans le modèle et la logique (Location Z, hauteur des meshes et des boîtes, nœuds, Get Distance To en 3D, Up Vector ; collisions encore au sol) | V7.92 | **fait** (lancée le 28 nov. à 19 h 52, « Passe a la suite ») |
| 3D-3, seconde partie : Details (Location Z, Taille Z, Box Extent Z), 3D aux vraies hauteurs, flèche et cube Z du gizmo | V7.93 | **fait** |
| 3D-4 : overlaps, collisions et Line Trace en 3D (hauteurs des formes, le joueur passe sous un mesh haut, rayon 3D), le sol du niveau (Floor) pour les rayons, les 155 étapes revérifiées | V7.94 | **fait** (lancée le 28 nov. à 20 h 36, « Passe a la suite ») |
| 3D-5 : la classe parente Character et son Character Movement (gravité, marche de 45 cm, saut, chute, base de mouvement), le Floor supprimable, la Kill Z (V7.95) ; trois étapes, Le saut, L'étage, Le vide (V7.96). Écart : la gravité seulement pour un Character, comme dans UE ; les 155 étapes d'avant gardent leurs Pawn | V7.95, V7.96 | **fait** (lancée le 28 nov. à 21 h 21, « Tu peux lancer ») : **phase 4 (marche B) terminée** ; prochaine étape : la revue de la marche B, sur son feu vert |
| Revue de la marche B ([REVUE_MARCHE_B.md](REVUE_MARCHE_B.md)) : six constats, deux lots proposés (V7.97, V7.98), trois questions | V7.97, V7.98, V7.99 | **faite** le 28 nov. à 22 h 59 ; **corrigée** le 29 nov. (V7.97, V7.98), avec toutes les étapes vérifiées en 3D (V7.99) ; ensuite la marche C, sur son feu vert |
| Marche C : plan ([PLAN_MARCHE_C.md](PLAN_MARCHE_C.md)), découpage 3D-6 à 3D-10 et quatre questions | — | **écrit** le 29 nov. à 12 h 37 (« Passe a c ») ; rien de codé avant ses réponses |
| 3D-6 (Axis1D / Axis2D, joystick et glisser, Negate, Swizzle) et 3D-7 (Add Movement Input, Control Rotation) | V8.0, V8.1 | **fait** le 29 nov. ; pause pour les essais ; ensuite 3D-8 |
| 3D-8 : Spring Arm et Camera, la vue de Play depuis la Camera du pion, le projet Third Person | V8.2 | **fait** le 29 nov. |
| 3D-9 : Possess et Unpossess | V8.3 | **fait** le 29 nov. ; ensuite 3D-10 (les étapes) |
| Ajouts : Floating Pawn Movement, Set Control Rotation, le Spring Arm et la Camera dans les vues | V8.5 | **fait** le 2 déc. |
| 3D-10 : les étapes (Avancer par le graphe, La caméra à l'épaule, Marcher où l'on regarde, Le drone) | V8.6 | **fait** le 2 déc. : **phase 5 (marche C) terminée** ; prochaine étape : la revue de la marche C, sur son feu vert, puis UI-7 |
