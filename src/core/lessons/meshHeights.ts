/**
 * The heights of the lessons' meshes (V7.99), for the 3D: a mesh a lesson does not give a height gets the one the 3D
 * guessed from its footprint (model/heights.ts), which turns a pressure plate into a 1 m cube or a key into a 1,5 m
 * post. Here, by « Blueprint.Component », what it is in the lesson: a plate on the floor, a small object, a badge on a
 * head. Only the heights (and a Location Z for what sits on another mesh): no footprint changes, so nothing moves in
 * the top view, and the overlaps, the collisions and the Line Trace of the lessons stay the same (all start at Z 0).
 * Used by lessons/builder.ts; checked by tests/lessons3d.test.ts.
 */

export interface LessonMeshHeight {
  sizeZ: number;
  /** Location Z, relative to its parent (what it sits on). */
  z?: number;
}

const PLATE = { sizeZ: 5 };
const PAD = { sizeZ: 10 };
const PLATFORM = { sizeZ: 20 };
const SMALL = { sizeZ: 40 };

export const LESSON_MESH_HEIGHTS: Record<string, LessonMeshHeight> = {
  // Plates, mats and marks on the floor: the player walks over them.
  'BP_Piege.Plaque': PLATE,
  'BP_Interrupteur.Plaque': PLATE,
  'BP_Checkpoint.Dalle': PLATE,
  'BP_Sortie.Tapis': PLATE,
  'BP_Plot.Marque': PLATE,
  'BP_Portail.Anneau': PAD,
  'BP_Spawner.Socle': PAD,
  'BP_Relais.Socle': PAD,
  'BP_Hangar.Socle': PAD,
  'BP_Chargeur.Socle': PAD,
  'BP_Ascenseur.Plateforme': PLATFORM,
  'BP_MonteCharge.Plateau': PLATFORM,
  // Small objects to pick up or look at, on the floor (thin cylinders the 3D took for posts).
  'BP_Cle.Cle': { sizeZ: 10 },
  'BP_Piece.Piece': { sizeZ: 6 },
  'BP_Fusible.Fusible': SMALL,
  'BP_Objet.Objet': SMALL,
  'BP_Objet.Forme': SMALL,
  'BP_Examinable.Objet': SMALL,
  'BP_Outil.Outil': { sizeZ: 30 },
  'BP_Poseur.Outil': { sizeZ: 30 },
  'BP_Bidon.Bidon': { sizeZ: 60 },
  'BP_Poubelle.Bac': { sizeZ: 90 },
  // Characters of the Expert projects: a body, a badge on its head.
  'BP_Garde.Corps': { sizeZ: 170 },
  'BP_Patrouilleur.Insigne': { sizeZ: 20, z: 170 },
  'BP_Sentinelle.Insigne': { sizeZ: 20, z: 170 },
  // A fan's blades, on top of its machine (BP_Machine.Socle, 72 cm).
  'BP_Ventilo.Helice': { sizeZ: 6, z: 76 },
};
