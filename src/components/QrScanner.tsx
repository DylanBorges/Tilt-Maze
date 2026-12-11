import React, { useEffect, useRef } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

interface QrScannerProps {
  /** Chamado uma única vez, com o texto do primeiro QR code lido. */
  onScanned: (data: string) => void;
  onClose: () => void;
}

/** Tela cheia com a câmera, para ler o QR code da sala. Só deve ficar montada enquanto estiver em uso. */
export function QrScanner({ onScanned, onClose }: QrScannerProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);
  const asked = useRef(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !asked.current) {
      asked.current = true;
      requestPermission();
    }
  }, [permission, requestPermission]);

  const closeButton = (
    <Pressable accessibilityRole="button" style={styles.closeButton} onPress={onClose}>
      <Text style={styles.closeLabel}>Cancelar</Text>
    </Pressable>
  );

  if (!permission) {
    return (
      <View style={styles.page}>
        <Text style={styles.message}>Abrindo a câmera…</Text>
        {closeButton}
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.page}>
        <Text style={styles.message}>
          {permission.canAskAgain
            ? 'Para ler o QR code, o Tilt Maze precisa usar a câmera.'
            : 'A câmera está bloqueada. Libere o acesso nas configurações do aparelho para ler o QR code.'}
        </Text>
        <Pressable
          accessibilityRole="button"
          style={styles.primaryButton}
          onPress={() => {
            if (permission.canAskAgain) requestPermission();
            else Linking.openSettings();
          }}
        >
          <Text style={styles.closeLabel}>{permission.canAskAgain ? 'Permitir câmera' : 'Abrir configurações'}</Text>
        </Pressable>
        {closeButton}
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={(result) => {
          if (handled.current) return;
          handled.current = true;
          onScanned(result.data);
        }}
      />
      <View style={styles.overlay} pointerEvents="box-none">
        <Text style={styles.hint}>Aponte para o QR code da sala</Text>
        <View style={styles.frame} pointerEvents="none" />
        {closeButton}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    ...StyleSheet.absoluteFill as object,
    zIndex: 100,
    backgroundColor: '#090D16',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  overlay: {
    ...StyleSheet.absoluteFill as object,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  hint: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    backgroundColor: 'rgba(9, 13, 22, 0.7)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    overflow: 'hidden',
  },
  frame: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 4,
    borderColor: '#38BDF8',
  },
  message: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: '#075985',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    minHeight: 48,
    minWidth: 200,
    justifyContent: 'center',
  },
  closeButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    minHeight: 48,
    minWidth: 200,
    justifyContent: 'center',
  },
  closeLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
