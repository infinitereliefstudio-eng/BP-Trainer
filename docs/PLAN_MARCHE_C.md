# Marche C : le personnage et la caméra d'UE (plan, 29 novembre 2026)

Demandée par Tristan le 29 novembre à 12 h 37 (« Passe a c »), après la marche B et sa revue (V7.92 à V7.99). Phase 5 de la [feuille de route](FEUILLE_DE_ROUTE_3D_UI.md), annoncée dans [ANALYSE_3D.md](ANALYSE_3D.md) § 3.3 : « la marche qui rapproche le plus de ce que Tristan trouvera dans UE (le modèle Third Person), et la plus chère ». **Réponses de Tristan (29 nov.)** : les quatre recommandations (1a mouvement de l'appli gardé pour les pions sans Add Movement Input, 2a caméra suiveuse pour un pion sans Camera, 3a Pitch et Roll au BACKLOG, 4a 3D-6 et 3D-7 d'affilée puis pause).

## 1. Ce qui manque aujourd'hui pour refaire le template Third Person

Dans UE, BP_ThirdPersonCharacter bouge et regarde **par son graphe** : IA_Move (Axis2D) → Add Movement Input selon la rotation de la caméra ; IA_Look (Axis2D) → Add Controller Yaw Input et Add Controller Pitch Input ; un Spring Arm et une Camera suivent la Control Rotation. Dans l'appli :

| Dans UE | Dans l'appli aujourd'hui |
| --- | --- |
| Input Actions de type **Bool, Axis1D, Axis2D, Axis3D** ; Action Value en Float ou Vector 2D | Bool seulement |
| Le pion ne bouge que si son graphe appelle **Add Movement Input** (Character Movement, ou Floating Pawn Movement pour un Pawn) | le joystick déplace le pion sans graphe (`movePlayer`, `moveCharacter`) |
| La **Control Rotation** du Player Controller (Get Control Rotation, Add Controller Yaw / Pitch Input), que suivent la caméra et le personnage | n'existe pas |
| **Spring Arm** (Target Arm Length 300, recule devant un mur) et **Camera** (Field Of View 90) : la vue de Play vient de la Camera du pion | caméra suiveuse de l'appli, angle fixe |
| Orient Rotation to Movement, Use Controller Rotation Yaw | le joueur se tourne toujours vers où il va |
| **Possess / Unpossess**, Get Controlled Pawn, Event Possessed | le pion est fixé pour le niveau (au BACKLOG) |
| Rotation **Pitch et Roll** des acteurs | Yaw seul (les collisions sont des boîtes debout) |

## 2. Découpage proposé

| Version | Contenu |
| --- | --- |
| **3D-6** | **Input Actions en Axis1D et Axis2D** : Value Type dans les Details, Action Value typée (Float, Vector 2D), Triggered à chaque image tant que la valeur n'est pas nulle. Deux entrées tactiles d'UE : le joystick (Gamepad Left Thumbstick 2D-Axis) et le glisser sur la moitié droite de l'écran (Mouse XY 2D-Axis). Modificateurs Negate et Swizzle Input Axis Values (ceux du template) |
| **3D-7** | **Le mouvement par le graphe** : Add Movement Input (World Direction, Scale Value) sur un Character et sur un Pawn avec **Floating Pawn Movement** ; la **Control Rotation** du Player Controller (Get Control Rotation, Add Controller Yaw Input, Add Controller Pitch Input, Set Control Rotation) ; Get Forward Vector et Get Right Vector d'une rotation ; Orient Rotation to Movement, Rotation Rate, Use Controller Rotation Yaw |
| **3D-8** | **Spring Arm et Camera** : composants dans + Add, Viewport du Blueprint et Details (Target Arm Length, Socket Offset, Use Pawn Control Rotation, Do Collision Test ; Field Of View) ; en Play 3D, la vue vient de la Camera du pion, le bras recule devant un mur ; regard au doigt sur la moitié droite. Un nouveau projet « Third Person » dans Mes projets, monté comme le template d'UE |
| **3D-9** | **Possess et Unpossess** : Get Controlled Pawn, Event Possessed / Unpossessed, la caméra et les entrées qui passent au nouveau pion, l'ancien qui reste dans le niveau |
| **3D-10** | **Les étapes** : nouvelles étapes à l'Avancé (le template refait pas à pas : bouger, regarder, la caméra, monter dans un véhicule ou piloter un drone puis revenir) ; reprise des étapes à touche selon la réponse à la question 1 ; mémo, glossaire, révision |
| *Revue* | Revue de la marche C |

Ordre de grandeur : **5 versions**, plus la revue. Chaque version laisse l'appli complète : 3D-6 et 3D-7 ne changent rien aux 158 étapes tant qu'aucun pion n'appelle Add Movement Input.

## 3. Ce qui ne change pas

- La **vue de dessus** reste partout, en ambre : on y voit tout le niveau d'un coup, ce qu'aucune caméra de jeu ne permet.
- Le **correcteur** : il ne dessine rien ; ses scénarios poussent le joystick comme aujourd'hui, et pousseront l'Action Value d'IA_Move dans les étapes qui en ont un.
- Le **Pawn sans caméra** des anciennes étapes garde la caméra suiveuse, selon la question 2.

## 4. Questions pour Tristan

1. **Le mouvement des 158 étapes** : (a) *recommandé* : un pion dont le graphe n'appelle pas Add Movement Input reste déplacé par l'appli (en ambre, « Mouvement de l'appli »), et les nouvelles étapes et le projet Third Person passent par le vrai graphe d'UE ; (b) toutes les étapes reçoivent dans BP_Joueur le graphe de mouvement du template (IA_Move, Add Movement Input), déjà branché, comme quand on part du template dans UE : plus fidèle, mais chaque BP_Joueur s'alourdit et chaque Pawn a besoin d'un Floating Pawn Movement.
2. **La caméra d'un pion sans Camera** : (a) *recommandé* : la caméra suiveuse de l'appli (en ambre), comme aujourd'hui ; (b) comme dans UE, la vue part des yeux du pion (une vue à la première personne), pour toutes les anciennes étapes.
3. **Pitch et Roll** (acteurs penchés, boîtes de collision orientées en 3D) : (a) *recommandé* : au BACKLOG, aucune étape n'en a besoin pour l'instant et c'est le calcul le plus lourd ; (b) dans la marche C.
4. **Le rythme** : (a) *recommandé* : 3D-6 puis 3D-7 d'affilée (rien ne change à l'écran avant 3D-8), puis pause pour tes essais ; (b) une version à la fois, avec ton feu vert à chaque fois.

## 5. Avancement

| Version | Étape | État |
| --- | --- | --- |
| V8.0 | 3D-6, Input Actions en Axis1D et Axis2D, le joystick et le glisser, Negate et Swizzle | **fait** (29 nov.) |
| V8.1 | 3D-7, Add Movement Input, Control Rotation, Get Forward / Right Vector, Orient Rotation to Movement, Use Controller Rotation Yaw | **fait** (29 nov.) ; Floating Pawn Movement et Set Control Rotation reportés |
| V8.2 | 3D-8, Spring Arm et Camera, la vue de Play depuis la Camera du pion, projet Third Person | **fait** (29 nov., lancée à 15 h 15) ; icône de caméra dans les vues : pas encore |
| V8.3 | 3D-9, Possess et Unpossess, Get Controlled Pawn, Event Possessed / Unpossessed | **fait** (29 nov., lancée à 15 h 42) ; Floating Pawn Movement, Set Control Rotation et l'icône de caméra : toujours à proposer |
| V8.5 | Les trois ajouts : Floating Pawn Movement, Set Control Rotation, le Spring Arm et la Camera dans les vues | **fait** (2 déc., lancé à 10 h 22) |
| V8.6 | 3D-10, les étapes : Avancer par le graphe, La caméra à l'épaule, Marcher où l'on regarde, Le drone (chapitre « Le personnage et la caméra ») | **fait** (2 déc., lancée à 10 h 22) : **marche C terminée** |
| *Revue* | [REVUE_MARCHE_C.md](REVUE_MARCHE_C.md) : huit constats, trois lots proposés (V8.7 à V8.9), quatre questions | **faite** (2 déc., 11 h 49) ; corrigée en V8.7, V8.8 et V8.9 (A5 « Le canon ») |
