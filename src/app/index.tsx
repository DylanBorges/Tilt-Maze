import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

function MenuButton({
  label,
  onPress,
  primary,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.center, isLandscape && styles.centerLandscape]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.logoBadge}>
            <View style={styles.logoOuterRing}>
              <View style={styles.logoInnerBall} />
            </View>
          </View>
          <Text style={styles.titleTop}>TILT</Text>
          <Text style={styles.titleBottom}>MAZE</Text>
          <Text style={styles.subtitle}>Labirinto Controlado por Movimento</Text>
        </View>

        <View style={[styles.buttons, isLandscape && styles.buttonsLandscape]}>
          <MenuButton
            primary
            label="JOGAR"
            onPress={() => router.push('/play')}
          />
          <MenuButton
            label="CONFIGURAÇÕES"
            onPress={() => router.push('/settings')}
          />
          <MenuButton label="CRÉDITOS" onPress={() => router.push('/credits')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#090D16' },
  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 16,
    gap: 44,
  },
  centerLandscape: {
    flexDirection: 'row',
    gap: 40,
  },
  buttonsLandscape: { width: 'auto', flex: 1, maxWidth: 340 },
  hero: { alignItems: 'center' },
  logoBadge: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  logoOuterRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 3,
    borderColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoInnerBall: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#38BDF8',
    borderWidth: 2,
    borderColor: '#E0F2FE',
  },
  titleTop: {
    fontSize: 52,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: 6,
    lineHeight: 58,
  },
  titleBottom: {
    fontSize: 72,
    fontWeight: '900',
    color: '#38BDF8',
    letterSpacing: 6,
    lineHeight: 78,
  },
  subtitle: { fontSize: 14, color: '#94A3B8', marginTop: 8, fontWeight: '500' },
  buttons: { alignItems: 'center', gap: 16, width: '100%' },
  button: {
    width: '70%',
    maxWidth: 300,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: '#0284C7', borderColor: '#38BDF8' },
  buttonSecondary: { backgroundColor: '#131C2E', borderColor: '#334155' },
  buttonLabel: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
});
