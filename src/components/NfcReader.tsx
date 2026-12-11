import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tiltNfc, type NfcState } from '../../modules/tilt-nfc';

interface NfcReaderProps {
  /** Chamado uma única vez, com o texto lido do outro celular. */
  onRead: (text: string) => void;
  onClose: () => void;
}

/** Tela cheia que espera o jogador encostar no celular que criou a sala. Só deve ficar montada enquanto estiver em uso. */
export function NfcReader({ onRead, onClose }: NfcReaderProps) {
  const [state, setState] = useState<NfcState>(() => tiltNfc?.getState() ?? 'unsupported');
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);
  const onReadRef = useRef(onRead);
  useEffect(() => {
    onReadRef.current = onRead;
  }, [onRead]);

  useEffect(() => {
    if (!tiltNfc || state !== 'ready') return;
    const tag = tiltNfc.addListener('onTag', ({ text }) => {
      if (handled.current) return;
      handled.current = true;
      onReadRef.current(text);
    });
    const failure = tiltNfc.addListener('onError', ({ message }) => setError(message));
    tiltNfc.startReading();
    return () => {
      tag.remove();
      failure.remove();
      tiltNfc?.stopReading();
    };
  }, [state]);

  const cancel = (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onClose}>
      <Text style={styles.label}>Cancelar</Text>
    </Pressable>
  );

  if (state !== 'ready') {
    return (
      <View style={styles.page}>
        <Text style={styles.title}>{state === 'disabled' ? 'NFC desligado' : 'NFC indisponível'}</Text>
        <Text style={styles.message}>
          {state === 'disabled'
            ? 'Ligue o NFC nas configurações do aparelho para entrar encostando os celulares.'
            : 'Este aparelho não tem NFC. Use o QR code ou digite o endereço da sala.'}
        </Text>
        {state === 'disabled' && (
          <Pressable
            accessibilityRole="button"
            style={[styles.button, styles.primary]}
            onPress={() => {
              tiltNfc?.openSettings();
              // Ao voltar, confere de novo; se ligou, o efeito acima começa a ler
              setTimeout(() => setState(tiltNfc?.getState() ?? 'unsupported'), 1500);
            }}
          >
            <Text style={styles.label}>Abrir configurações</Text>
          </Pressable>
        )}
        {cancel}
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Encoste para entrar</Text>
      <Text style={styles.message}>
        Aproxime a parte de trás deste celular da parte de trás do celular que criou a sala. A tela dele precisa estar ligada.
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      {cancel}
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
  title: { color: '#F8FAFC', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  message: { color: '#CBD5E1', fontSize: 16, lineHeight: 24, textAlign: 'center' },
  error: { color: '#FCA5A5', fontSize: 15, textAlign: 'center' },
  button: {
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
  primary: { backgroundColor: '#075985', borderColor: '#075985' },
  label: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
