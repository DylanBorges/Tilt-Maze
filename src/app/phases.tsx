import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeBack } from '../hooks/useSafeBack';
import { GameIcon, IconLabel } from '../components/GameIcon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useGame } from '../context/GameContext';
import { formatTimeMs } from '../game/engine';
import { LEVELS } from '../levels/levelsData';

export default function PhasesScreen() {
  const router = useRouter();
  const goBack = useSafeBack('/levels');
  const { progress } = useGame();
  const [practiceUnlockAll, setPracticeUnlockAll] = useState(false);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
          hitSlop={14}
          onPress={goBack}
        >
          <IconLabel
            icon="back"
            label="Menu"
            color="#E2E8F0"
            size={14}
            textStyle={styles.backButtonText}
            style={{ gap: 6 }}
          />
        </Pressable>
        <Text style={styles.headerTitle}>
          Fases Básicas
        </Text>
        <View style={styles.headerBalance} />
      </View>

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.summaryRow}>
          <Text style={styles.summaryText}>
            {progress.completedLevels.length} de {LEVELS.length} fases
            concluídas
          </Text>
          <Pressable
            style={[
              styles.unlockToggle,
              practiceUnlockAll && styles.unlockToggleActive,
            ]}
            onPress={() => setPracticeUnlockAll((prev) => !prev)}
          >
            <Text style={styles.unlockToggleText}>
              {practiceUnlockAll ? 'Modo Livre: ON' : 'Modo Livre'}
            </Text>
          </Pressable>
        </View>

        {LEVELS.map((level) => {
          const isCompleted = progress.completedLevels.includes(level.id);
          const isUnlocked =
            practiceUnlockAll ||
            level.id <= progress.highestUnlockedLevel ||
            isCompleted;
          const bestTime = progress.bestTimesMs[level.id];
          const lastTime = progress.lastTimesMs[level.id];

          return (
            <Pressable
              key={level.id}
              disabled={!isUnlocked}
              onPress={() =>
                router.push({
                  pathname: '/game',
                  params: { levelId: String(level.id) },
                })
              }
              style={({ pressed }) => [
                styles.levelCard,
                !isUnlocked && styles.levelCardLocked,
                pressed && isUnlocked && styles.pressed,
              ]}
            >
              <View style={styles.cardTopRow}>
                <View
                  style={[
                    styles.levelNumberBadge,
                    {
                      backgroundColor: isUnlocked
                        ? level.accentColor
                        : '#334155',
                    },
                  ]}
                >
                  {isUnlocked ? (
                    <Text style={styles.levelNumberText}>{level.id}</Text>
                  ) : (
                    <GameIcon name="lock" size={20} color="#94A3B8" />
                  )}
                </View>

                <View style={styles.titleColumn}>
                  <View style={styles.nameRow}>
                    <Text style={styles.levelName}>{level.name}</Text>
                    {isCompleted && (
                      <View style={styles.completedChip}>
                        <IconLabel icon="check" label="Concluída" color="#34D399" size={13} textStyle={styles.completedChipText} />
                      </View>
                    )}
                  </View>
                  <Text style={styles.levelSubtitle}>{level.subtitle}</Text>
                </View>
              </View>

              <View style={styles.metaRow}>
                <View style={styles.metaPill}>
                  <Text style={styles.metaLabel}>Dificuldade:</Text>
                  <Text
                    style={[styles.metaValue, { color: level.accentColor }]}
                  >
                    {level.difficulty}
                  </Text>
                </View>

                <View style={styles.metaPill}>
                  <Text style={styles.metaLabel}>Grade:</Text>
                  <Text style={styles.metaValue}>
                    {level.cols}×{level.rows}
                  </Text>
                </View>
              </View>

              <View style={styles.cardFooter}>
                <View>
                  <Text style={styles.recordLabel}>Melhor Tempo</Text>
                  <Text style={styles.recordValue}>
                    {bestTime !== undefined
                      ? formatTimeMs(bestTime)
                      : '--:--.--'}
                  </Text>
                </View>

                <View>
                  <Text style={styles.recordLabel}>Último Tempo</Text>
                  <Text style={styles.parValue}>
                    {formatTimeMs(lastTime ?? 0)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.playBadge,
                    !isUnlocked && styles.playBadgeLocked,
                  ]}
                >
                  {isUnlocked ? (
                    <IconLabel
                      icon="play"
                      label="Jogar"
                      color="#FFFFFF"
                      size={14}
                      textStyle={styles.playBadgeText}
                      style={{ gap: 6, flexDirection: 'row-reverse' }}
                    />
                  ) : (
                    <Text style={styles.playBadgeText}>Bloqueada</Text>
                  )}
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 10,
  },
  backButton: {
    minHeight: 44,
    minWidth: 96,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBalance: { width: 96 },
  backButtonText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  headerSub: {
    color: '#94A3B8',
    fontSize: 12,
  },
  unlockToggle: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  unlockToggleActive: {
    backgroundColor: '#0369A1',
    borderColor: '#38BDF8',
  },
  unlockToggleText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  levelCard: {
    backgroundColor: '#131C2E',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 12,
  },
  levelCardLocked: {
    opacity: 0.55,
    backgroundColor: '#0F1624',
  },
  pressed: {
    opacity: 0.84,
  },
  groupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#38BDF8',
    backgroundColor: '#0C2A44',
  },
  groupIcon: {
    fontSize: 26,
    color: '#38BDF8',
  },
  proceduralCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.45)',
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
  },
  proceduralIcon: {
    fontSize: 26,
  },
  proceduralChevron: {
    color: '#64748B',
    fontSize: 24,
    fontWeight: '600',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  levelNumberBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelNumberText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  titleColumn: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  levelName: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
    flexShrink: 1,
  },
  completedChip: {
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  completedChipText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '700',
  },
  levelSubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0B1120',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 5,
  },
  metaLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  metaValue: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  recordLabel: {
    color: '#64748B',
    fontSize: 11,
  },
  recordValue: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  parValue: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  playBadge: {
    backgroundColor: '#0284C7',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  playBadgeLocked: {
    backgroundColor: '#1E293B',
  },
  playBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
