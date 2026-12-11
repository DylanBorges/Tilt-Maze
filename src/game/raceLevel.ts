import {
  generateProceduralMaze,
  PROCEDURAL_PRESETS,
  ProceduralSize,
} from './mazeGenerator';
import { withObstacles } from './obstacles';
import {
  CELL_EMPTY,
  CELL_GOAL,
  CELL_START,
  CellCode,
  LevelDefinition,
} from '../types/game';

/** Versão do labirinto com início e chegada trocados: é o que o jogador 2 enxerga. */
export function createReverseLevel(map: LevelDefinition): LevelDefinition {
  return {
    ...map,
    grid: map.grid.map((row) =>
      row.map((cell): CellCode =>
        cell === CELL_START ? CELL_GOAL : cell === CELL_GOAL ? CELL_START : cell
      )
    ),
  };
}

export function isProceduralSize(value: unknown): value is ProceduralSize {
  return typeof value === 'string' && value in PROCEDURAL_PRESETS;
}

export function createRaceLevel(
  seed: number,
  size: ProceduralSize = 'medium'
) {
  const level = generateProceduralMaze(PROCEDURAL_PRESETS[size], seed);
  level.grid = level.grid.map(row => row.map(cell => cell === CELL_GOAL ? CELL_EMPTY : cell));
  level.grid[level.rows - 2][level.cols - 2] = CELL_GOAL;
  return withObstacles(level);
}
