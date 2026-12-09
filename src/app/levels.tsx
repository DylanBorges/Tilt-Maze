import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeBack } from '../hooks/useSafeBack';
import { GameIcon, IconLabel } from '../components/GameIcon';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useGame } from '../context/GameContext';
import { LEVELS } from '../levels/levelsData';

export default function NewGameScreen() {
  const router = useRouter();
  const goBack = useSafeBack('/play');
  const { progress, settings } = useGame();
  const completedCount = progress.completedLevels.length;
  const nextLevelId = Math.min(LEVELS.length, progress.highestUnlockedLevel);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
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
          Novo Jogo
        </Text>
        <View style={styles.headerBalance} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>
              {completedCount}/{LEVELS.length}
            </Text>
            <Text style={styles.statLabel}>Fases Concluídas</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>Fase {nextLevelId}</Text>
            <Text style={styles.statLabel}>Desbloqueada</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>
              {settings.sensitivity.toFixed(1)}x
            </Text>
            <Text style={styles.statLabel}>Sensibilidade</Text>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [styles.groupButton, pressed && styles.pressed]}
          onPress={() => router.push('/phases')}
        >
          <GameIcon name="levels" size={28} color="#38BDF8" />
          <View style={styles.titleColumn}>
            <Text style={styles.cardName}>As 5 Fases Básicas</Text>
            <Text style={styles.cardSub}>
              {progress.completedLevels.length} de {LEVELS.length} fases
              concluídas
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.proceduralCard,
            pressed && styles.pressed,
          ]}
          onPress={() => router.push('/procedural')}
        >
          <GameIcon name="dice" size={28} color="#A78BFA" />
          <View style={styles.titleColumn}>
            <Text style={styles.cardName}>Labirintos Infinitos</Text>
            <Text style={styles.cardSub}>
              Labirintos gigantes, sempre diferentes. Dá conta?
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#090D16' },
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
  backButtonText: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  content: { padding: 16, gap: 14 },
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: {
    flex: 1,
    backgroundColor: '#131C2E',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  statValue: { fontSize: 17, fontWeight: '800', color: '#38BDF8' },
  statLabel: { fontSize: 11, color: '#94A3B8', marginTop: 3, textAlign: 'center' },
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
  groupIcon: { fontSize: 26, color: '#38BDF8' },
  titleColumn: { flex: 1 },
  cardName: { color: '#F8FAFC', fontSize: 17, fontWeight: '800' },
  cardSub: { color: '#94A3B8', fontSize: 13, marginTop: 4, lineHeight: 18 },
  chevron: { color: '#64748B', fontSize: 24, fontWeight: '600' },
  pressed: { opacity: 0.84 },
});
