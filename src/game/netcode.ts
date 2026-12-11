import { stepBallPhysics } from './engine';
import { BallState, LevelDefinition, Vector2D } from '../types/game';

/** Passo fixo da simulação do multijogador (60 Hz), independente do ritmo do timer. */
export const SIM_STEP = 1 / 60;
/** Quanto no máximo (em segundos) se projeta uma bolinha à frente do último estado conhecido. */
export const MAX_PREDICT_SECONDS = 0.25;
/** Distância (em células) acima da qual a correção visual dá lugar a um salto direto. */
const SNAP_DISTANCE = 1;
/** Constante de tempo (s) com que o erro visual de uma correção se dissolve. */
const SMOOTH_TAU = 0.12;

/**
 * Projeta a bolinha à frente de um estado conhecido, rodando a mesma física do jogo.
 * Respeita paredes e armadilhas, então o resultado nunca atravessa o labirinto.
 */
export function predictBall(
  base: BallState,
  level: LevelDefinition,
  tilt: Vector2D,
  seconds: number
): BallState {
  let remaining = Math.min(Math.max(seconds, 0), MAX_PREDICT_SECONDS);
  let ball = base;
  while (remaining > 1e-4) {
    const dt = Math.min(SIM_STEP, remaining);
    remaining -= dt;
    const result = stepBallPhysics(ball, level, tilt, dt, 1);
    ball = result.ball;
    if (result.hitHazard || result.reachedGoal) break;
  }
  return ball;
}

/**
 * Esconde os pequenos "pulos" que aparecem quando chega um estado novo do anfitrião:
 * a bolinha exibida continua de onde estava e o erro some aos poucos.
 */
export class VisualSmoother {
  private offsetX = 0;
  private offsetY = 0;
  private last: BallState | null = null;

  reset(): void {
    this.offsetX = 0;
    this.offsetY = 0;
    this.last = null;
  }

  apply(predicted: BallState, dtSeconds: number, snapshotChanged: boolean): BallState {
    if (snapshotChanged && this.last) {
      const dx = this.last.x - predicted.x;
      const dy = this.last.y - predicted.y;
      if (Math.hypot(dx, dy) > SNAP_DISTANCE) {
        this.offsetX = 0;
        this.offsetY = 0;
      } else {
        this.offsetX = dx;
        this.offsetY = dy;
      }
    }
    const decay = Math.exp(-Math.max(0, dtSeconds) / SMOOTH_TAU);
    this.offsetX *= decay;
    this.offsetY *= decay;
    const shown: BallState = {
      ...predicted,
      x: predicted.x + this.offsetX,
      y: predicted.y + this.offsetY,
    };
    this.last = shown;
    return shown;
  }
}
