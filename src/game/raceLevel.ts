import { generateProceduralMaze, PROCEDURAL_PRESETS } from './mazeGenerator';
import { withObstacles } from './obstacles';
import { CELL_EMPTY, CELL_GOAL } from '../types/game';

export function createRaceLevel(seed: number) {
  const level = generateProceduralMaze(PROCEDURAL_PRESETS.medium, seed);
  level.grid = level.grid.map(row => row.map(cell => cell === CELL_GOAL ? CELL_EMPTY : cell));
  level.grid[level.rows - 2][level.cols - 2] = CELL_GOAL;
  return withObstacles(level);
}
