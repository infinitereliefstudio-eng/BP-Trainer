/**
 * Heights of the 3D view. Since V7.92 (3D-3) they live in the model (core/model/heights.ts): Location Z and the
 * height of a Static Mesh or a Box Collision, with the defaults the 3D view used to guess (3D-0) for projects made
 * before. Kept here for the 3D modules that import them.
 */
export {
  DOOR_HEIGHT,
  LIGHT_HEIGHT,
  lightHeight,
  meshHeight,
  PLAYER_HEIGHT,
  POST_HEIGHT,
  TEXT_HEIGHT,
  WALL_HEIGHT,
  WIDGET_HEIGHT,
  ZONE_HEIGHT,
} from '@core/model/heights';
