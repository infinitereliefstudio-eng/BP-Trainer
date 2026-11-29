/**
 * Behaviour registry. To make a new node executable, add its behaviour to
 * one of these maps under the node definition's id.
 */
import { actionBehaviors } from './actions';
import { actorBehaviors } from './actors';
import { arrayBehaviors } from './arrays';
import { mathBehaviors } from './math';
import { timeBehaviors } from './time';
import { communicationBehaviors } from './communication';
import { flowBehaviors } from './flow';
import { pureBehaviors } from './pure';
import { dataBehaviors } from './data';
import { timelineBehaviors } from './timeline';
import { traceBehaviors } from './trace';
import { randomStreamBehaviors } from './randomStream';
import { transformBehaviors } from './transform';
import { dataTableBehaviors } from './dataTables';
import { saveGameBehaviors } from './saveGame';
import { enhancedInputBehaviors } from './enhancedInput';
import { controllerBehaviors } from './controller';
import { actorComponentBehaviors } from './actorComponents';
import { widgetBehaviors } from './widgets';
import { widgetComponentBehaviors } from './widgetComponent';
import { inputModeBehaviors } from './inputMode';
import { gameInstanceBehaviors, gameModeBehaviors } from './gameInstance';
import { levelBehaviors } from './levels';
import { characterBehaviors } from './character';
import { pawnControlBehaviors } from './pawnControl';
import { possessionBehaviors } from './possession';
import type { Behavior } from './types';

const ALL: Record<string, Behavior> = {
  ...flowBehaviors,
  ...dataTableBehaviors,
  ...saveGameBehaviors,
  ...enhancedInputBehaviors,
  ...controllerBehaviors,
  ...widgetBehaviors,
  ...widgetComponentBehaviors,
  ...inputModeBehaviors,
  ...levelBehaviors,
  ...characterBehaviors,
  ...pawnControlBehaviors,
  ...possessionBehaviors,
  ...gameInstanceBehaviors,
  ...gameModeBehaviors,
  ...actionBehaviors,
  ...actorBehaviors,
  ...actorComponentBehaviors,
  ...arrayBehaviors,
  ...mathBehaviors,
  ...pureBehaviors,
  ...timeBehaviors,
  ...communicationBehaviors,
  ...dataBehaviors,
  ...timelineBehaviors,
  ...traceBehaviors,
  ...randomStreamBehaviors,
  ...transformBehaviors,
};

export function getBehavior(defId: string): Behavior | undefined {
  return ALL[defId];
}

export function hasBehavior(defId: string): boolean {
  return defId in ALL;
}
