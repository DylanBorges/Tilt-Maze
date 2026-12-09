import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeBack } from '../hooks/useSafeBack';
import { IconLabel } from '../components/GameIcon';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function CreditsScreen() {
  const goBack = useSafeBack('/');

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
          Créditos
        </Text>
        <View style={styles.headerBalance} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>TILT MAZE</Text>
        <Text style={styles.line}>Labirinto Controlado por Movimento</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Desenvolvimento</Text>
          <Text style={styles.value}>Catarina Silva</Text>
          <Text style={styles.value}>Dylan Borges</Text>
          <Text style={styles.value}>Rubens Lira</Text>
          <Text style={[styles.label, styles.labelGap]}>Feito com</Text>
          <Text style={styles.value}>Expo · React Native</Text>
        </View>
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
  headerBalance: { width: 96 },
  backButtonText: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: '#F8FAFC', fontSize: 30, fontWeight: '900', letterSpacing: 2 },
  line: { color: '#94A3B8', fontSize: 14, marginTop: 6, marginBottom: 28 },
  card: {
    alignSelf: 'stretch',
    backgroundColor: '#131C2E',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 20,
    alignItems: 'center',
  },
  label: { color: '#64748B', fontSize: 12, fontWeight: '700' },
  labelGap: { marginTop: 16 },
  value: { color: '#E2E8F0', fontSize: 16, fontWeight: '700', marginTop: 4 },
  pressed: { opacity: 0.84 },
});
