# Revue de la marche B (la hauteur dans la logique), V7.92 à V7.96 (28 novembre 2026)

Demandée par Tristan le 28 novembre à 22 h 59 (« Passons a la revue de ce qui a été fait »), en redonnant l'accès en écriture. Revue de la phase 4 de la [feuille de route](FEUILLE_DE_ROUTE_3D_UI.md) : 3D-3 (V7.92, V7.93), 3D-4 (V7.94), 3D-5 (V7.95, V7.96). Tristan n'a encore rien essayé sur son téléphone depuis la V7.80. **Réponses de Tristan (29 nov., 11 h 01)** : recommandations prises pour les questions 1 et 2 ; pour la 3, les valeurs d'UE et les leçons adaptées ; et vérifier que toutes les leçons intègrent bien la 3D. **Fait** : V7.97 (lot 1, et T1), V7.98 (lot 2), V7.99 (les étapes en 3D), voir HANDOFF.md.

État de départ : lint, types et build sans erreur, **2 299 tests**, smoke test sans erreur (`errors []`). Chaque constat a été reproduit par un test jetable (non versionné), se lit dans le code, ou s'appuie sur les sources citées en bas. Ce que le BACKLOG note déjà (« Aller plus loin après 3D-5 » : Player Start avec Z, base qui tourne, Sweep, Hit Component du Floor, Restart Player…) n'est pas repris ici.

## Juste et à garder

- **L'écart choisi en V7.95 est le bon** : dans UE, seul un **Character** a un Character Movement ; un Pawn ne tombe pas. Les 155 étapes d'avant gardent leurs Pawn et n'ont pas bougé.
- **Les valeurs sont celles d'UE** : Max Walk Speed 600, Jump Z Velocity 420 (≈ 90 cm de saut), Gravity Scale 1, Air Control 0,05, gravité -980 cm/s², Max Step Height 45, Terminal Velocity 4000, Kill Z -1 048 575, capsule de 34 × 88. La Location du Character à 90 cm du sol correspond à celle d'UE (88 de demi-hauteur, plus les ≈ 2 cm qu'UE laisse sous la capsule).
- **Le saut suit les règles d'UE** : Jump Max Count 1, Jump Max Hold Time 0 (le saut part une fois, puis l'appel est consommé), pas de saut depuis une chute, la chute calculée comme PhysFalling (moyenne de l'ancienne et de la nouvelle vitesse), la vitesse gardée en l'air sans freinage.
- **Les marches** : aucune marche de 60 cm n'est gravie sans sauter, quels que soient l'angle d'approche, la rotation de la boîte ou un cylindre (test jetable : 60 combinaisons). Une marche de 40 cm se monte en marchant.
- **La base de mouvement**, Kill Z, FellOutOfWorld (End Play avec Destroyed, puis Event Destroyed, puis le pion disparaît de la pile d'entrées, des overlaps, de Get Player Pawn) et le fait qu'**Open Level ne déclenche pas d'Event Destroyed** (seulement End Play, Level Transition) : comme dans UE, et « Le vide » ne boucle pas.
- **Les trois étapes** (Le saut, L'étage, Le vide) sont bien construites : situation claire, fiches qui disent ce qui est en place, ce qui est nouveau et ce qui se passe dans UE, correcteur qui explique chaque échec (Kill Z trop basse, au-dessus des dalles, Timeline trop court…).

## Constats

| Code | Constat | Gravité | Lot |
| --- | --- | --- | --- |
| C1 | **Les composants d'un Character n'apparaissent pas.** Dans UE, un Blueprint de classe Character a dès sa création, dans la liste **Components**, quatre composants hérités (qu'on ne peut pas supprimer) : **CapsuleComponent** (la racine), **Arrow**, **Mesh** (CharacterMesh0) et **Character Movement (CharMoveComp)**. On règle le Character Movement en le choisissant dans cette liste, et on le fait glisser dans le graphe pour avoir sa référence. Dans l'appli, la liste Components d'un Character est vide, et ses réglages sont dans **Class Settings**, une place qui n'existe pas dans UE, **sans l'ambre des ajouts de l'appli** (règle d'UI-4). C'est exactement ce qui perdrait Tristan dans l'éditeur d'UE | Moyenne | 1 |
| H1 | **Les Hit d'un Character n'ont pas de hauteur, et l'atterrissage n'en donne pas.** Reproduit : un Character (Location Z = 90) qui bute contre un mur reçoit Event Hit avec **Hit Location Z = 0**. Event On Landed rend en Hit Location le point de contact sous les pieds ; dans UE, la **Location** d'un Hit est la position de la capsule au moment du choc, et le point de contact est **Impact Point**. Enfin, dans UE, les balayages du Character Movement déclenchent **Event Hit** quand il **atterrit** (avec le Floor ou la plateforme) et quand sa tête touche un plafond ; dans l'appli, ni l'un ni l'autre (reproduit). C'est une surprise classique dans UE (« mon Event Hit se déclenche quand je saute ») | Faible | 1 |
| N1 | **Un Character non joueur reçoit une erreur fausse.** Reproduit : un BP_PNJ de classe Character, posé dans le niveau, qui fait Jump à son BeginPlay, donne « BP_PNJ n'est pas un Character : il n'a pas de Character Movement ». Il en est un ; c'est l'appli qui ne donne le Character Movement qu'au pion du joueur (noté au BACKLOG). Il reste aussi en l'air (posé à Z = 500, il y est encore une seconde plus tard), et son Event On Landed est accepté mais ne part jamais, sans rien qui le dise | Faible | 1 |
| T1 | **« C'est exactement le saut du template Third Person » n'est pas tout à fait vrai.** Le template Blueprint d'UE 5.1 branche Jump sur **Triggered** (pas Started) : Espace tenue relance un saut à chaque atterrissage, et des utilisateurs le signalent sur le forum. Le template C++ branche bien Started. L'étape a raison de demander Started, mais la fiche « Dans UE » doit le dire, sinon Tristan trouvera autre chose en ouvrant le template. Ce que fait le template d'UE 5.8 reste à vérifier | Faible | 2 |
| P1 | **« La base d'un Static Mesh, comme dans UE »** (aide de Details) : dans UE, la Location d'un Static Mesh est le **pivot du mesh**, qui dépend du mesh. Il est en bas pour les murs et les portes du Starter Content, et **au centre** pour le Cube et le Cylinder des Basic Shapes (posé au sol, un Cube a Location Z = 50). De même, une **Box Collision neuve** a dans UE Location Z = 0 et Box Extent 32 × 32 × 32 ; dans l'appli, Location Z = 100 et Box Extent Z = 100 (les hauteurs que la 3D devinait, gardées pour ne rien changer). Ce n'est pas une erreur de simulation, mais une note « Dans UE » manque | Faible | 2 |
| D1 | **Docs et textes** : ARCHITECTURE dit encore de `editor/world3d/heights.ts` que « le modèle n'a pas de Z avant la marche B » (il réexporte le cœur) ; « Le vide » dit que la Kill Z d'UE est « presque à 10 km » sous le sol (c'est **un peu plus** de 10 km) ; l'aide des World Settings propose -1000, l'étape -500 (aligner sur un exemple) | Faible | 2 |

**À vérifier, pas des erreurs prouvées** :

- **Le template Third Person d'UE 5.8** (T1) : sur quel pin d'IA_Jump est branché Jump (Started ou Triggered), et les valeurs de son Character Movement (Jump Z Velocity 700, Air Control 0,35, Max Walk Speed 500 dans les versions 5.x).
- **Event Hit à l'atterrissage** (H1) : forte présomption (les balayages bloquants d'un composant qui bouge déclenchent ReceiveHit, et les plaintes du forum vont dans ce sens), à confirmer dans UE avant de le simuler.
- **Sur le téléphone** : aucun essai depuis la V7.80, soit **16 versions**. Ses essais restent la première chose à faire (voir BACKLOG, « Ce qui attend Tristan », point 0), en particulier le saut en Play 3D au doigt (le bouton Espace et le joystick ensemble), la montée de « L'étage » et la caméra qui suit la hauteur.

## Lots proposés

| Lot | Contenu | Version |
| --- | --- | --- |
| 1 | **C1** selon la réponse à la question 1. **H1** : Hit Location d'Event Hit à la hauteur de la capsule pour un Character ; Event On Landed avec Hit Location (le centre de la capsule) et **Hit Impact Point** (le contact) ; Event Hit à l'atterrissage et sous un plafond selon la réponse à la question 2. **N1** : un message juste (« dans l'appli, seul le pion du joueur a un Character Movement »), et un avertissement à la compilation pour Event On Landed et Event On Jumped dans un Character qui n'est pas le pion par défaut. Un test chacun | V7.97 |
| 2 | **T1** : la fiche « Dans UE » de « Le saut » dit ce que fait le template (Triggered, le saut qui repart) et pourquoi l'étape demande Started. **P1** : notes « Dans UE » sur le pivot d'un Static Mesh et les valeurs d'une Box Collision neuve (Details, glossaire). **D1** | V7.98 |

Ensuite, d'après la feuille de route : la **marche C** (le personnage et la caméra d'UE : Spring Arm, Camera, regarder au doigt, déplacement selon la caméra, Possess), sur son feu vert.

## Questions à trancher

1. **C1, les composants du Character** : (a) les montrer comme dans UE (recommandé) : CapsuleComponent, Arrow, Mesh et Character Movement hérités dans la liste Components (grisés, non supprimables), les réglages du Character Movement dans ses Details quand on le choisit, et le glisser dans le graphe donne sa référence ; Class Settings n'en parle plus. Ou (b) garder les réglages dans Class Settings et les passer en ambre, avec une note.
2. **H1, Event Hit à l'atterrissage** : (a) le simuler comme UE, une fois à chaque atterrissage et à chaque choc contre un plafond (recommandé : aucune des 158 étapes n'écoute Event Hit sur un Character, rien ne change pour elles) ; ou (b) ne corriger que la hauteur des Hit et le noter au BACKLOG.
3. **P1, les valeurs d'une Box Collision neuve** : (a) garder celles de l'appli (Location Z 100, Box Extent Z 100) avec une note « Dans UE » (recommandé : changer les valeurs par défaut déplacerait les zones de toutes les étapes faites avant la V7.92) ; ou (b) donner les valeurs d'UE aux seules Box Collision ajoutées à partir de maintenant.

## Sources

- [Jump Max Count greater than default (1)…](https://forums.unrealengine.com/t/jump-max-count-greater-than-default-1-results-in-infinite-jump-height-on-all-jumps-less-than-max-count/790294) (forum d'Epic, UE 5.1.1) : le template Blueprint branche Jump sur Triggered ; l'auteur passe à Started.
- [Character flys off into space when holding the space bar to jump](https://forums.unrealengine.com/t/character-flys-off-into-space-when-holding-the-space-bar-to-jump/1273838) (forum d'Epic) : un template Third Person neuf ressaute tant qu'Espace est tenue.
- Code d'UE (de mémoire, à revoir dans les sources 5.8) : `ACharacter::ACharacter` (`InitCapsuleSize(34, 88)`), `UCharacterMovementComponent` (valeurs par défaut, `PhysFalling`, `MaxStepHeight`), `ACharacter::JumpIsAllowedInternal`, `AActor::FellOutOfWorld`, `UBoxComponent` (Box Extent 32).
