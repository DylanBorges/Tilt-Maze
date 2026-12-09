import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Modal,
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
import { LEVELS } from '../levels/levelsData';

export default function PlayScreen() {
  const router = useRouter();
  const goBack = useSafeBack('/');
  const { progress, settings } = useGame();
  const [showHowTo, setShowHowTo] = useState(false);

  const totalLevels = LEVELS.length;
  const completedCount = progress.completedLevels.length;
  const nextLevelId = Math.min(totalLevels, progress.highestUnlockedLevel);
  const nextLevel = LEVELS.find((l) => l.id === nextLevelId) ?? LEVELS[0];
  const canContinue = nextLevelId > 1 || completedCount > 0;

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
          Jogar
        </Text>
        <View style={styles.headerBalance}>
        <Pressable
          accessibilityLabel="Recordes e melhores tempos"
          style={({ pressed }) => [styles.trophyButton, pressed && styles.pressed]}
          onPress={() => router.push('/records')}
        >
          <GameIcon name="trophy" size={22} color="#FBBF24" />
        </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>
              {completedCount}/{totalLevels}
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
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => router.push('/levels')}
        >
          <View style={styles.flex}>
            <Text style={styles.primaryLabel}>NOVO JOGO</Text>
            <Text style={styles.primarySub}>
              Fases clássicas ou labirintos procedurais
            </Text>
          </View>
          <GameIcon name="play" size={22} color="#FFFFFF" />
        </Pressable>

        {canContinue && (
          <Pressable
            style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}
            onPress={() =>
              router.push({
                pathname: '/game',
                params: { levelId: String(nextLevel.id) },
              })
            }
          >
            <View style={[styles.iconBadge, { backgroundColor: '#065F46' }]}>
              <GameIcon name="continue" size={24} color="#FFFFFF" />
            </View>
            <View style={styles.flex}>
              <Text style={styles.navTitle}>Continuar</Text>
              <Text style={styles.navDesc}>
                Fase {nextLevel.id}: {nextLevel.name}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        )}

        <Pressable
          style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}
          onPress={() => router.push('/multiplayer')}
        >
          <View style={[styles.iconBadge, { backgroundColor: '#7C3AED' }]}>
            <GameIcon name="players" size={22} color="#FFFFFF" />
          </View>
          <View style={styles.flex}>
            <Text style={styles.navTitle}>Multijogador</Text>
            <Text style={styles.navDesc}>Entre ou crie uma sala</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.navCard, pressed && styles.pressed]}
          onPress={() => setShowHowTo(true)}
        >
          <View style={[styles.iconBadge, { backgroundColor: '#1E3A8A' }]}>
            <GameIcon name="help" size={24} color="#FFFFFF" />
          </View>
          <View style={styles.flex}>
            <Text style={styles.navTitle}>Como Jogar</Text>
            <Text style={styles.navDesc}>Aprenda os controles e objetivos</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </ScrollView>

      <Modal
        visible={showHowTo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowHowTo(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>COMO JOGAR</Text>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#38BDF8' }]} />
              <Text style={styles.legendText}>
                <Text style={styles.bold}>Incline o smartphone</Text> para
                movimentar a bolinha azul pelos corredores.
              </Text>
            </View>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
              <Text style={styles.legendText}>
                Alcance o <Text style={styles.bold}>ponto de chegada verde</Text>{' '}
                no menor tempo possível.
              </Text>
            </View>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
              <Text style={styles.legendText}>
                Evite os <Text style={styles.bold}>buracos vermelhos</Text>: cair
                neles devolve a bolinha ao início da fase!
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [styles.modalClose, pressed && styles.pressed]}
              onPress={() => setShowHowTo(false)}
            >
              <Text style={styles.modalCloseText}>Entendi</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#090D16' },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 12,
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
  backButtonText: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  headerBalance: { width: 96, alignItems: 'flex-end' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  trophyButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#78350F',
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trophyText: { fontSize: 20 },
  content: { padding: 20, gap: 12, paddingBottom: 32 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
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
  primaryButton: {
    backgroundColor: '#0284C7',
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  primarySub: { color: '#E0F2FE', fontSize: 13, marginTop: 3 },
  primaryArrow: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  navCard: {
    backgroundColor: '#131C2E',
    borderRadius: 15,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  iconText: { color: '#FFFFFF', fontSize: 19, fontWeight: '700' },
  navTitle: { color: '#F1F5F9', fontSize: 16, fontWeight: '700' },
  navDesc: { color: '#94A3B8', fontSize: 12, marginTop: 2, lineHeight: 16 },
  chevron: { color: '#64748B', fontSize: 24, fontWeight: '600', marginLeft: 8 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    alignSelf: 'stretch',
    backgroundColor: '#111827',
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 14,
  },
  modalTitle: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { flex: 1, color: '#CBD5E1', fontSize: 14, lineHeight: 20 },
  bold: { color: '#F8FAFC', fontWeight: '700' },
  modalClose: {
    marginTop: 4,
    backgroundColor: '#0284C7',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalCloseText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
