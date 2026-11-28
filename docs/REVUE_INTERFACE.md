# Revue de l'interface et des corrections 3D, V7.81 à V7.89 (28 novembre 2026)

Demandée par Tristan le 28 novembre à 19 h 07 (« Passe a la revue du dernier chantier (3d et ui) »), avec l'accès en écriture redonné. Revue de la phase 3 de la [feuille de route](FEUILLE_DE_ROUTE_3D_UI.md) (UI-2 : V7.84, V7.85 ; UI-3 : V7.86, V7.87 ; UI-5 : V7.88, V7.89) et des corrections de la revue de la marche A qui l'ont précédée (V7.81 à V7.83, dont le Scale comme dans UE). Tristan n'a encore rien essayé sur son téléphone depuis la V7.80. Il a répondu le 28 novembre à 19 h 24 (« Ok pour tes recommandations, tu peux lancer ») : **V7.90 faite** (lot 1) et **V7.91 faite** (lot 2), voir leurs sections dans HANDOFF : **revue entièrement corrigée**. Deux écarts : la zone de toucher invisible des onglets (question 2) n'est pas faite, parce que la ligne défile de côté et que le navigateur coupe ce qui en sort (les onglets prennent toute leur hauteur, 26 px) ; S1 a touché cinq solutions au lieu de trois (deux largeurs de texte essayées), et le test garde le nombre de chevauchements par étape au lieu de les refuser tous, car d'autres, plus anciens, existent (noté au BACKLOG).

État de départ : types et build sans erreur, lint sans erreur (3 avertissements `useOptionalChain` dans les leçons Expert, antérieurs), 2 069 tests, smoke test sans erreur (`errors []`). Chaque constat a été reproduit par une mesure sur le téléphone simulé (800 × 370, tactile) ou un test jetable (non versionnés), ou bien il se lit dans le code.

## Juste et à garder

- **Le Scale (V7.83) est construit comme celui d'UE** : un facteur relatif au parent, multiplié axe par axe le long de la chaîne, l'échelle d'un parent appliquée avant sa rotation (elle étire la taille et la Location des enfants), le Scale d'un acteur posé qui est celui de son composant racine pour lui seul. Un Scale de 1 n'est pas écrit : les anciens projets ne changent pas, et il n'y a pas de nouveau format. Les quatre nœuds (Get / Set Actor Scale 3D, Set Relative Scale 3D, Get World Scale) ont les noms et les pins d'UE. Scale Snap vaut 0.25 par défaut, comme dans UE.
- **La logique de l'accueil est hors du DOM et testée** (`todayPlan.ts`, `pathFilter.ts`, `chapters.ts`, `finish.ts`) : les 155 étapes sont chacune dans un seul chapitre, la recherche ignore les accents et les sortes d'apostrophe, et les durées du filtre correspondent aux durées réelles (5 à 45 min, puis les projets).
- **La fiche n'est plus une couche modale** : la palette, un menu ou « Recommencer ? » s'ouvrent par-dessus sans la fermer, et le graphe reste utilisable à côté. Sur le téléphone simulé, elle prend 320 px sur 800 et en laisse 458 au graphe ou au niveau.
- **L'écran de fin** dit l'essentiel sans noyer : objectifs, aide utilisée, essais, étoiles. Celui d'un jalon (« Jalon 1/3 « Les drones » réussi ») ouvre la suite du projet au lieu d'une étape suivante.
- **Le Blueprint Editor est fidèle à UE** : les niveaux de zoom sont les vingt d'UE (de -12 à +7, « Zoom 1:1 » à l'échelle 1). « BP_… (Self) » est en tête de **Components** comme dans UE, les sections de My Blueprint sont en capitales, Compile montre le « ? » jaune d'un Blueprint à compiler, et les onglets disent « Event Graph » quand My Blueprint dit « EventGraph », comme UE.
- **Les icônes d'en-tête n'ont fait se chevaucher aucun nœud des projets de départ** : la mesure a été faite sur les 155 étapes, avant et après les 22 px de l'icône (voir S1 pour les solutions de référence).

## Constats

| Code | Constat | Gravité | Lot |
| --- | --- | --- | --- |
| F1 | **Avec My Blueprint et la fiche ouverts ensemble, il ne reste presque rien du graphe.** Mesuré sur la leçon 3 en paysage : My Blueprint va de 22 à 322 px, la fiche de 458 à 778 px. Il reste donc ≈ 135 px de graphe, et la colonne de boutons (Annuler, Rétablir, Sélection, Recentrer, +) les occupe. Avant la V7.86, la fiche couvrait l'éditeur et la question ne se posait pas. Aujourd'hui, c'est le cas de toutes les leçons qui font construire un Blueprint avec la consigne sous les yeux. Details et la fiche ne s'ouvrent déjà jamais ensemble (« un seul panneau à droite ») ; il n'y a rien de tel entre la gauche et la droite | Moyenne | 1 |
| T1 | **Les onglets de graphes se touchent sur 23 px de haut** (28 px quand ils étaient dans la barre), et la croix d'une fonction mesure 28 × 23 px, collée à son nom. La feuille de route demande une zone de toucher d'au moins 44 px (point 4, validé), et `components.css` en promet au moins 34. On risque de fermer un onglet en voulant l'ouvrir. Les boutons de la barre passés en icône seule en V7.88 (Save, Browse, Hide Unrelated) mesurent 34 × 28 px, la hauteur de cette barre depuis UI-1 | Moyenne | 1 |
| B1 | **Le Debug Object est coupé.** En taille de texte Normale, il affiche « No debug objec » ; en Très grande, la barre déborde et il ne reste que « No deb » au bord de l'écran. Pendant Play, le nom de l'instance (« BP_Lampe2 ») a besoin de cette place | Faible | 1 |
| M1 | **Le « + » de Macros a l'air d'un bouton d'UE qui marche, mais il ne fait qu'afficher un message.** Hide Unrelated, qui n'est pas simulé non plus, est grisé : la règle de la V7.80 (« ce qui n'est pas simulé est grisé ») n'est pas suivie ici | Faible | 1 |
| P1 | **En portrait, « Montre-moi » centre le nœud sous la fiche** (lu dans le code, plausible). `focusBesideSheet` ne donne une marge qu'à droite, alors qu'en portrait la fiche couvre les 58 % du bas : le nœud centré à mi-hauteur tombe dessous. Ça ne touche qu'une tablette ou un téléphone tenu droit | Faible | 1 |
| R1 | **La pastille de Révision ne compte pas comme les cartes.** Sur l'accueil simulé, la pastille dit 7 (4 questions + 3 graphes à retravailler), mais les cartes disent « 4 questions » et « 5 notions ». On cherche les 7 sans les trouver | Faible | 2 |
| N1 | **« Étape suivante » donne la suivante dans l'ordre du parcours, même déjà réussie ou conseillée plus tard** (`LESSONS[index + 1]`, logique antérieure à la V7.87 que l'écran de fin met en avant). Quand on refait une ancienne étape, le gros bouton ambre propose une étape déjà faite, alors qu'« Aujourd'hui » propose l'étape à suivre | Faible | 2 |
| S1 | **Dans trois solutions de référence, deux nœuds se chevauchent depuis les icônes d'en-tête** (+22 px de large ; mesure avec une largeur de texte approchée) : D15 Les meubles sur une grille tournée (Break Vector et Inverse Transform Location), La ronde (`BP_Vision`, fonction Voit : Get Actor Forward Vector et Dot Product) et Le réveil (`BP_Terminal` : Remove Mapping Context et l'appel d'événement qui suit). Elles se voient dans l'aide « Solution » et dans « Revoir ». Aucun projet de départ n'est touché | Faible | 2 |
| D1 | **Docs et dépôt** : HANDOFF dit encore que [REVUE_MARCHE_A.md](REVUE_MARCHE_A.md) n'a « rien de lancé » (ligne 5) et que la « Reprise rapide » date du 26 novembre. `tools/e2e/__pycache__/smoke.cpython-313.pyc` est versionné (il manque `__pycache__/` dans `.gitignore`). La capture `58_mirrors_sheet` ne montre plus la fiche : un projet déjà commencé ne l'ouvre plus, et c'est voulu. Les 3 avertissements de lint sont à corriger en passant | Faible | 2 |

**À vérifier sur le Pixel, pas des erreurs prouvées** :

- **La hauteur du graphe en paysage** : 220 px sur 370 dans le Blueprint Editor d'une leçon (onglets des documents 32, barre 34, onglets de graphes 26, bande d'objectifs 30, barre du bas 28). C'était ton choix (« Sous la barre, comme UE ») ; à juger à l'usage, d'autant que le Pixel 9 Pro est un peu plus haut que le téléphone simulé.
- **Le Scale en 3D** (V7.83) : le cube rouge du gizmo, Details › Scale d'un acteur posé, puis Play, pour voir que la collision suit.
- **L'écran de fin et la fiche en panneau** sur le vrai écran : la lisibilité des deux colonnes et la place laissée au graphe quand la fiche est ouverte.

## Lots proposés

| Lot | Contenu | Version |
| --- | --- | --- |
| 1 | **F1** selon la réponse à la question 1. **T1** selon la réponse à la question 2, avec un test qui mesure les zones de toucher de la ligne d'onglets. **B1** : sur un téléphone, le Debug Object en icône (l'insecte d'UE) suivie du seul nom de l'instance choisie, la liste au toucher. **M1** : le « + » de Macros grisé, son explication à l'appui long (comme les autres ajouts). **P1** : en portrait, le nœud centré dans la partie au-dessus de la fiche. Smoke : une capture avec la fiche et My Blueprint | V7.90 |
| 2 | **R1** selon la réponse à la question 3. **N1** selon la réponse à la question 4. **S1** : les trois solutions remises à plat (positions seulement), et un test qui refuse deux nœuds qui se chevauchent dans un projet de départ ou une solution. **D1** | V7.91 |

Ensuite, d'après la feuille de route : la **marche B** de la 3D (la hauteur : Z dans le modèle, gravité, saut), sur ton feu vert.

## Questions à trancher

**Réponses (28 novembre, 19 h 24)** : les quatre recommandations.

1. **F1, My Blueprint et la fiche ensemble** : (a) sur un téléphone, ouvrir My Blueprint replie la fiche, qui revient quand on le ferme ; c'est la règle qui existe déjà entre Details et la fiche (*recommandé*). (b) La fiche se réduit à une bande étroite qui garde la consigne du moment. (c) Laisser comme aujourd'hui.
2. **T1, les onglets de graphes** : (a) garder la ligne sous la barre, mais la croix n'apparaît que sur l'onglet affiché, plus large (36 px). L'appui long sur un onglet propose « Fermer », et la zone de toucher de chaque onglet déborde de façon invisible sur la barre au-dessus (*recommandé* : on garde la disposition d'UE). (b) Remettre les onglets dans la barre (28 px, le graphe regagne 26 px). (c) Laisser comme aujourd'hui.
3. **R1, ce que compte la pastille** : (a) la carte « À retravailler » dit « 3 exercices · 5 notions », et la pastille garde 7 = 4 questions + 3 exercices (*recommandé* : les deux comptent ce qu'on fait). (b) La pastille ne compte que les questions.
4. **N1, « Étape suivante »** : (a) si la suivante dans l'ordre est déjà réussie, le bouton propose l'étape à suivre du parcours, la même qu'« Aujourd'hui » (*recommandé*). (b) Toujours la suivante dans l'ordre.
