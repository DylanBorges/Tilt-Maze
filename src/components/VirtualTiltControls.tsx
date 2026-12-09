import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Vector2D } from '../types/game';
import { FloatingJoystick } from './FloatingJoystick';

interface VirtualTiltControlsProps {
  onChangeTilt: (vector: Vector2D) => void;
  isSensorAvailable: boolean;
}

export function VirtualTiltControls({
  onChangeTilt,
  isSensorAvailable,
}: VirtualTiltControlsProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.infoCol}>
        <Text style={styles.headerTitle}>Controles na Tela</Text>
        <Text style={styles.headerSubtitle}>
          {isSensorAvailable
            ? 'Use o toque na tela ou incline o aparelho'
            : 'Sensor inativo. Controle com o dedo ou setas'}
        </Text>
      </View>

      <FloatingJoystick onTiltChange={onChangeTilt} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  // Sem flex: 1 — dentro de um contêiner de altura automática a coluna colapsava e o texto sumia
  infoCol: {
    alignSelf: 'stretch',
  },
  headerTitle: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 11,
  },
});
