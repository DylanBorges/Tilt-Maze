import { LevelDefinition, CELL_EMPTY, CELL_WALL } from '../types/game';

// Buracos laterais deixam uma faixa livre de 0,52 células para a bola (diâmetro 0,44).
export function withObstacles(level: LevelDefinition): LevelDefinition {
  const obstacles: NonNullable<LevelDefinition['obstacles']> = [];
  for (let r = 2; r < level.rows - 2; r++) {
    for (let c = 2; c < level.cols - 2; c++) {
      if (level.grid[r][c] !== CELL_EMPTY || (r + c) % 3 !== 0) continue;
      const horizontal = level.grid[r][c-1] === CELL_EMPTY && level.grid[r][c+1] === CELL_EMPTY;
      const vertical = level.grid[r-1][c] === CELL_EMPTY && level.grid[r+1][c] === CELL_EMPTY;
      if (horizontal && level.grid[r-1][c] === CELL_WALL && level.grid[r+1][c] === CELL_WALL)
        obstacles.push({x:c+0.5,y:r+((r+c)%2 ? 0.22:0.78),radius:0.18});
      else if (vertical && level.grid[r][c-1] === CELL_WALL && level.grid[r][c+1] === CELL_WALL)
        obstacles.push({x:c+((r+c)%2 ? 0.22:0.78),y:r+0.5,radius:0.18});
    }
  }
  return {...level, obstacles};
}
