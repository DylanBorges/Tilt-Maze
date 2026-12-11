import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  LayoutChangeEvent,
  useWindowDimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GameIcon, IconLabel } from '../components/GameIcon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FloatingJoystick } from '../components/FloatingJoystick';
import { GamepadBridge } from '../components/GamepadBridge';
import { MazeBoard } from '../components/MazeBoard';
import { MiniMap } from '../components/MiniMap';
import { TiltIndicator } from '../components/TiltIndicator';
import { VirtualTiltControls } from '../components/VirtualTiltControls';
import { useGame } from '../context/GameContext';
import {
  createInitialBallState,
  formatTimeMs,
  stepBallPhysics,
} from '../game/engine';
import {
  generateProceduralMaze,
  PROCEDURAL_PRESETS,
  ProceduralSize,
} from '../game/mazeGenerator';
import { withObstacles } from '../game/obstacles';
import { getLevelById, LEVELS } from '../levels/levelsData';
import { useTiltSensor } from '../sensors/useTiltSensor';
import { BallState, GameStatus, LevelDefinition } from '../types/game';

interface CompletionSummary {
  elapsedMs: number;
  bestTimeMs: number;
  isNewRecord: boolean;
}

export default function GameScreen() {
  const params = useLocalSearchParams<{
    levelId?: string;
    procedural?: string;
    seed?: string;
  }>();

  const level = useMemo<LevelDefinition>(() => {
    if (params.procedural) {
      const presetKey = (params.procedural as ProceduralSize) || 'medium';
      const preset = PROCEDURAL_PRESETS[presetKey] ?? PROCEDURAL_PRESETS.medium;
      const seedNum = params.seed ? Number(params.seed) : undefined;
      return generateProceduralMaze(preset, seedNum);
    }

    const parsedId = Number(params.levelId);
    return getLevelById(Number.isFinite(parsedId) ? parsedId : 1) ?? LEVELS[0];
  }, [params.levelId, params.procedural, params.seed]);

  const proceduralSize: ProceduralSize | null = params.procedural
    ? params.procedural in PROCEDURAL_PRESETS
      ? (params.procedural as ProceduralSize)
      : 'medium'
    : null;

  return (
    <GameSession
      key={`${level.id}-${params.seed ?? 'std'}`}
      level={withObstacles(level)}
      proceduralSize={proceduralSize}
    />
  );
}

function GameSession({
  level,
  proceduralSize,
}: {
  level: LevelDefinition;
  proceduralSize: ProceduralSize | null;
}) {
  const router = useRouter();
  const {
    progress,
    settings,
    recordLevelCompletion,
    recordProceduralCompletion,
    updateSettings,
  } = useGame();

  const [joystickActive, setJoystickActive] = useState<boolean>(
    settings.showVirtualControls
  );

  const toggleJoystick = () => {
    setJoystickActive((prev) => {
      const next = !prev;
      updateSettings({ showVirtualControls: next });
      return next;
    });
  };

  const [status, setStatus] = useState<GameStatus>('countdown');
  const [countdown, setCountdown] = useState<number>(3);
  const [inSettings, setInSettings] = useState<boolean>(false);
  const [ball, setBall] = useState<BallState>(() =>
    createInitialBallState(level)
  );
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [hazardHits, setHazardHits] = useState<number>(0);
  const [hazardFlash, setHazardFlash] = useState<boolean>(false);
  const [completionSummary, setCompletionSummary] =
    useState<CompletionSummary | null>(null);

  const [arenaSize, setArenaSize] = useState<{ width: number; height: number }>(
    {
      width: 320,
      height: 380,
    }
  );

  const ballRef = useRef<BallState>(createInitialBallState(level));
  const elapsedMsRef = useRef<number>(0);
  const statusRef = useRef<GameStatus>('countdown');

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const handleAppBackground = useCallback(() => {
    if (statusRef.current === 'playing') {
      setStatus('paused');
    }
  }, []);

  // Só mantém sensor e controle ativos enquanto esta tela está de fato visível
  const isFocused = useIsFocused();
  const {
    tiltRef,
    tiltPreview,
    isSensorAvailable,
    setManualTilt,
    captureNeutral,
  } = useTiltSensor({
    enabled:
      isFocused &&
      (status === 'countdown' || status === 'playing' || status === 'paused'),
    settings,
    onBackground: handleAppBackground,
  });

  const resetCurrentLevel = useCallback(() => {
    const initialBall = createInitialBallState(level);
    ballRef.current = initialBall;
    elapsedMsRef.current = 0;
    statusRef.current = 'countdown';
    setBall(initialBall);
    setElapsedMs(0);
    setHazardHits(0);
    setHazardFlash(false);
    setCompletionSummary(null);
    setCountdown(3);
    setStatus('countdown');
  }, [level]);

  // Contagem regressiva 3, 2, 1 antes de iniciar ou reiniciar a fase
  useEffect(() => {
    if (status !== 'countdown') {
      return;
    }
    let remaining = 3;
    const intervalId = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(intervalId);
        // A posição em que o jogador segura o celular vira o ponto neutro da partida
        captureNeutral();
        statusRef.current = 'playing';
        setStatus('playing');
      } else {
        setCountdown(remaining);
      }
    }, 1000);
    return () => clearInterval(intervalId);
  }, [status, captureNeutral]);

  // Ao voltar das configurações, reexibe o menu de pausa
  useFocusEffect(
    useCallback(() => {
      setInSettings(false);
    }, [])
  );

  // Loop principal de física e cronômetro (executa somente enquanto status === 'playing')
  useEffect(() => {
    if (status !== 'playing') {
      return;
    }

    let animationFrameId: number | null = null;
    let lastTimestamp = performance.now();
    let flashTimeout: ReturnType<typeof setTimeout> | null = null;

    const loop = (now: number) => {
      if (statusRef.current !== 'playing') {
        return;
      }

      const rawDeltaMs = Math.max(0, now - lastTimestamp);
      lastTimestamp = now;

      // Limita saltos de tempo (ex: travamento de frame) a no máximo 50ms
      const deltaMs = Math.min(rawDeltaMs, 50);
      elapsedMsRef.current += deltaMs;

      const stepResult = stepBallPhysics(
        ballRef.current,
        level,
        tiltRef.current,
        deltaMs / 1000,
        settings.gameSpeed
      );

      ballRef.current = stepResult.ball;
      setBall(stepResult.ball);
      setElapsedMs(elapsedMsRef.current);

      if (stepResult.hitHazard) {
        setHazardHits((prev) => prev + 1);
        setHazardFlash(true);
        if (flashTimeout) clearTimeout(flashTimeout);
        flashTimeout = setTimeout(() => {
          setHazardFlash(false);
        }, 450);
      }

      if (stepResult.reachedGoal) {
        const finalTime = Math.max(100, Math.floor(elapsedMsRef.current));
        statusRef.current = 'completed';
        setStatus('completed');

        const recording = proceduralSize
          ? recordProceduralCompletion(proceduralSize, finalTime)
          : recordLevelCompletion(level.id, finalTime);
        recording.then((report) => {
          setCompletionSummary({
            elapsedMs: finalTime,
            bestTimeMs: report.bestTimeMs,
            isNewRecord: report.isNewRecord,
          });
        });
        return;
      }

      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);

    return () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
      if (flashTimeout !== null) {
        clearTimeout(flashTimeout);
      }
    };
  }, [
    status,
    level,
    tiltRef,
    recordLevelCompletion,
    recordProceduralCompletion,
    proceduralSize,
    settings.gameSpeed,
  ]);

  const handleArenaLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 40 && height > 40) {
      setArenaSize({
        width: Math.max(200, width - 16),
        height: Math.max(200, height - 16),
      });
    }
  };

  const savedBestTime = proceduralSize
    ? progress.proceduralBestMs[proceduralSize]
    : progress.bestTimesMs[level.id];
  const nextLevel = getLevelById(level.id + 1);
  const isProcedural = proceduralSize !== null;
  const selectionRoute = isProcedural ? '/procedural' : '/phases';
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isLandscape = windowWidth > windowHeight;
  const showVirtualPad =
    !isLandscape && (settings.showVirtualControls || !isSensorAvailable);

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Barra Superior (HUD) */}
      <View style={styles.topHud}>
        <View style={styles.hudSide}>
          {isLandscape && (
            <View style={styles.landscapeLeft}>
                <Pressable
                  style={({ pressed }) => [
                    styles.quickBtn,
                    joystickActive ? styles.quickBtnActive : styles.quickBtnInactive,
                    pressed && styles.pressed,
                  ]}
                  onPress={toggleJoystick}
                  accessibilityLabel="Alternar Joystick Flutuante"
                >
                  <IconLabel
                    icon="joystick"
                    label={joystickActive ? 'Joystick: ON' : 'Joystick: OFF'}
                    color={joystickActive ? '#38BDF8' : '#94A3B8'}
                    size={16}
                    style={{ gap: 6 }}
                    textStyle={[
                      styles.quickBtnText,
                      joystickActive ? styles.quickBtnTextActive : styles.quickBtnTextInactive,
                    ]}
                  />
                </Pressable>

            </View>
          )}
        </View>

        <View style={styles.timerBox}>
          <Text style={styles.timerLabel}>TEMPO</Text>
          <Text style={styles.timerValue}>{formatTimeMs(elapsedMs)}</Text>
          {savedBestTime !== undefined && (
            <Text style={styles.bestSmallText}>
              Recorde: {formatTimeMs(savedBestTime)}
            </Text>
          )}
        </View>

        <View style={styles.hudActions}>
          <TiltIndicator tilt={tiltPreview} size={44} />
          <Pressable
            style={({ pressed }) => [
              styles.pauseButton,
              pressed && styles.pressed,
            ]}
            onPress={() => {
              if (statusRef.current === 'playing') setStatus('paused');
            }}
            accessibilityLabel="Pausar jogo"
          >
            <GameIcon name="pause" size={22} color="#F8FAFC" />
          </Pressable>
        </View>
      </View>

      {!isLandscape && (
        <View style={styles.subStatusBar}>
          <View style={styles.statusPillsRow}>
            {hazardHits > 0 && (
              <View style={[styles.statusPill, styles.hazardPill]}>
                <Text style={styles.hazardPillText}>
                  Armadilhas: {hazardHits}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.quickActionRow}>
            <Pressable
              style={({ pressed }) => [
                styles.quickBtn,
                joystickActive ? styles.quickBtnActive : styles.quickBtnInactive,
                pressed && styles.pressed,
              ]}
              onPress={toggleJoystick}
              accessibilityLabel="Alternar Joystick Flutuante"
            >
              <IconLabel
                icon="joystick"
                label={joystickActive ? 'Joystick: ON' : 'Joystick: OFF'}
                color={joystickActive ? '#38BDF8' : '#94A3B8'}
                size={16}
                style={{ gap: 6 }}
                textStyle={[
                  styles.quickBtnText,
                  joystickActive ? styles.quickBtnTextActive : styles.quickBtnTextInactive,
                ]}
              />
            </Pressable>

          </View>
        </View>
      )}

      {hazardFlash && (
        <View style={styles.hazardBannerAlert}>
          <IconLabel
            icon="warning"
            label="Bolinha caiu na armadilha! Retornando ao início..."
            color="#FCA5A5"
            size={16}
            textStyle={styles.hazardBannerText}
            style={{ gap: 6 }}
          />
        </View>
      )}

      {/* Área Central do Labirinto */}
      <View style={styles.arenaContainer} onLayout={handleArenaLayout}>
        <MazeBoard
          level={level}
          ball={ball}
          maxWidth={arenaSize.width}
          maxHeight={arenaSize.height}
          hazardFlash={hazardFlash}
        />

        {/* Minimapa / Radar para labirintos grandes com câmera móvel */}
        {(level.cols > 11 || level.rows > 11) && (
          <MiniMap level={level} ball={ball} maxSize={76} />
        )}

        {/* Joystick Flutuante cobre a tela da arena quando ativado */}
        {joystickActive && (
          <FloatingJoystick
            overlayMode
            onTiltChange={setManualTilt}
            disabled={status !== 'playing'}
          />
        )}

        {status === 'countdown' && (
          <View style={styles.countdownOverlay} pointerEvents="none">
            <Text style={styles.countdownText}>{countdown}</Text>
          </View>
        )}
      </View>

      {/* Controles Simulados Opcionais (Emulador / Web / Acessibilidade) */}
      {showVirtualPad && (
        <View style={styles.virtualControlsFooter}>
          <VirtualTiltControls
            onChangeTilt={setManualTilt}
            isSensorAvailable={isSensorAvailable}
          />
        </View>
      )}

      {/* Modal de Jogo Pausado */}
      <Modal
        visible={status === 'paused' && !inSettings}
        transparent
        animationType="fade"
        onRequestClose={() => setStatus('playing')}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={[styles.modalScroll, { maxHeight: windowHeight - 32 }]}
            contentContainerStyle={styles.modalCard}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.modalBadge}>JOGO PAUSADO</Text>
            <Text style={styles.modalTitle}>
              {isProcedural
                ? 'Labirinto Infinito'
                : `Fase ${level.id}: ${level.name}`}
            </Text>
            {isProcedural && (
              <Text style={styles.modalSizeText}>
                {level.cols}×{level.rows}
              </Text>
            )}
            <Text style={styles.modalSubText}>
              O cronômetro está suspenso enquanto o jogo está pausado.
            </Text>

            <View style={styles.pauseStatsBox}>
              <View style={styles.pauseStatCol}>
                <Text style={styles.pauseStatLabel}>Tempo Atual</Text>
                <Text style={styles.pauseStatVal}>
                  {formatTimeMs(elapsedMs)}
                </Text>
              </View>
              <View style={styles.pauseStatCol}>
                <Text style={styles.pauseStatLabel}>Melhor Tempo</Text>
                <Text style={styles.pauseStatVal}>
                  {savedBestTime !== undefined
                    ? formatTimeMs(savedBestTime)
                    : '--:--.--'}
                </Text>
              </View>
            </View>

            <View style={styles.modalButtonsCol}>
              <Pressable
                style={({ pressed }) => [
                  styles.modalPrimaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => setStatus('playing')}
              >
                <IconLabel icon="play" label="Retomar Partida" color="#FFFFFF" size={18} textStyle={styles.modalPrimaryBtnText} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={resetCurrentLevel}
              >
                <IconLabel icon="restart" label="Reiniciar Fase Atual" color="#E2E8F0" size={18} textStyle={styles.modalSecondaryBtnText} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => {
                  setInSettings(true);
                  router.push('/settings');
                }}
              >
                <IconLabel icon="settings" label="Configurações" color="#E2E8F0" size={18} textStyle={styles.modalSecondaryBtnText} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.dismissTo(selectionRoute)}
              >
                <IconLabel icon="levels" label="Selecionar Outra Fase" color="#E2E8F0" size={18} textStyle={styles.modalSecondaryBtnText} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalGhostBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.dismissTo('/')}
              >
                <IconLabel icon="back" label="Voltar ao Menu Principal" color="#94A3B8" size={16} textStyle={styles.modalGhostBtnText} />
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal de Conclusão da Fase */}
      <Modal
        visible={status === 'completed'}
        transparent
        animationType="fade"
        onRequestClose={() => router.dismissTo('/')}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={[styles.modalScroll, { maxHeight: windowHeight - 32 }]}
            contentContainerStyle={styles.modalCard}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.trophyBadge}>
              <GameIcon name="star" size={30} color="#34D399" />
            </View>

            <Text style={styles.completedTag}>FASE CONCLUÍDA!</Text>
            <Text style={styles.modalTitle}>
              {isProcedural
                ? 'Labirinto Infinito'
                : `Fase ${level.id}: ${level.name}`}
            </Text>
            {isProcedural && (
              <Text style={styles.modalSizeText}>
                {level.cols}×{level.rows}
              </Text>
            )}

            {completionSummary?.isNewRecord && (
              <View style={styles.newRecordBanner}>
                <IconLabel icon="trophy" label="NOVO RECORDE PESSOAL!" color="#FBBF24" size={16} textStyle={styles.newRecordText} />
              </View>
            )}

            <View style={styles.pauseStatsBox}>
              <View style={styles.pauseStatCol}>
                <Text style={styles.pauseStatLabel}>Tempo Decorrido</Text>
                <Text style={[styles.pauseStatVal, { color: '#34D399' }]}>
                  {formatTimeMs(completionSummary?.elapsedMs ?? elapsedMs)}
                </Text>
              </View>
              <View style={styles.pauseStatCol}>
                <Text style={styles.pauseStatLabel}>Melhor Tempo</Text>
                <Text style={styles.pauseStatVal}>
                  {formatTimeMs(
                    completionSummary?.bestTimeMs ??
                      savedBestTime ??
                      elapsedMs
                  )}
                </Text>
              </View>
            </View>

            <View style={styles.modalButtonsCol}>
              {nextLevel && (
                <Pressable
                  style={({ pressed }) => [
                    styles.modalSuccessBtn,
                    pressed && styles.pressed,
                  ]}
                  onPress={() =>
                    router.replace({
                      pathname: '/game',
                      params: { levelId: String(nextLevel.id) },
                    })
                  }
                >
                  <IconLabel
                    icon="next"
                    label={`Próxima Fase (Fase ${nextLevel.id})`}
                    color="#FFFFFF"
                    size={18}
                    textStyle={styles.modalPrimaryBtnText}
                    style={{ flexDirection: 'row-reverse' }}
                  />
                </Pressable>
              )}

              <Pressable
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={resetCurrentLevel}
              >
                <IconLabel icon="restart" label="Jogar Fase Novamente" color="#E2E8F0" size={18} textStyle={styles.modalSecondaryBtnText} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.dismissTo(selectionRoute)}
              >
                <IconLabel icon="levels" label="Seleção de Fases" color="#E2E8F0" size={18} textStyle={styles.modalSecondaryBtnText} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.modalGhostBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.dismissTo('/')}
              >
                <IconLabel icon="back" label="Menu Principal" color="#94A3B8" size={16} textStyle={styles.modalGhostBtnText} />
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>
      {/* Controle físico (gamepad): analógico move a bolinha, Start pausa */}
      <GamepadBridge
        enabled={isFocused && status !== 'completed'}
        capture
        onAxes={(x, y) => setManualTilt({ x, y })}
        onButton={(name, pressed) => {
          if (name !== 'start' || !pressed) return;
          if (statusRef.current === 'playing') {
            setStatus('paused');
          } else if (statusRef.current === 'paused' && !inSettings) {
            setStatus('playing');
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  topHud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#111827',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 10,
  },
  hudSide: {
    flex: 1,
  },
  landscapeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelTag: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  levelTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  timerBox: {
    alignItems: 'center',
    backgroundColor: '#0B1120',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    minWidth: 110,
  },
  timerLabel: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  timerValue: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  bestSmallText: {
    color: '#38BDF8',
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  hudActions: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  pauseButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseButtonText: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '900',
  },
  subStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  statusPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C2E',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 6,
  },
  sensorDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusPillText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '600',
  },
  hazardPill: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  hazardPillText: {
    color: '#FCA5A5',
    fontSize: 11,
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickBtnActive: {
    backgroundColor: 'rgba(2, 132, 199, 0.25)',
    borderColor: '#38BDF8',
  },
  quickBtnInactive: {
    backgroundColor: '#1E293B',
    borderColor: '#334155',
    opacity: 0.8,
  },
  quickBtnText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  quickBtnTextActive: {
    color: '#38BDF8',
    fontWeight: '800',
  },
  quickBtnTextInactive: {
    color: '#94A3B8',
  },
  bannerAlert: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderBottomWidth: 1,
    borderBottomColor: '#10B981',
    paddingVertical: 6,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  bannerAlertText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '700',
  },
  hazardBannerAlert: {
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    borderBottomWidth: 1,
    borderBottomColor: '#EF4444',
    paddingVertical: 6,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  hazardBannerText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
  },
  countdownOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(9, 13, 22, 0.55)',
    zIndex: 200,
  },
  countdownText: {
    color: '#F8FAFC',
    fontSize: 120,
    fontWeight: '900',
    textShadowColor: '#0284C7',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 12,
  },
  arenaContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  virtualControlsFooter: {
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  pressed: {
    opacity: 0.8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 13, 22, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  modalScroll: {
    width: '100%',
    maxWidth: 380,
    flexGrow: 0,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#131C2E',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  modalBadge: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  completedTag: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  trophyBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 2,
    borderColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  trophyIcon: {
    color: '#34D399',
    fontSize: 28,
  },
  modalTitle: {
    color: '#F8FAFC',
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
  },
  modalSizeText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  modalSubText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  newRecordBanner: {
    marginTop: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  newRecordText: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '800',
  },
  pauseStatsBox: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: '#0B1120',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 12,
    marginVertical: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  pauseStatCol: {
    flex: 1,
    alignItems: 'center',
  },
  pauseStatLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  pauseStatVal: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  modalButtonsCol: {
    width: '100%',
    gap: 10,
  },
  modalPrimaryBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalSuccessBtn: {
    backgroundColor: '#059669',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  modalSecondaryBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  modalSecondaryBtnText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  modalGhostBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  modalGhostBtnText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
});
