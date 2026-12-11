import { NativeModule, requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export type NfcState = 'unsupported' | 'disabled' | 'ready';

export type TiltNfcEvents = {
  onTag: (event: { text: string }) => void;
  onError: (event: { message: string }) => void;
};

declare class TiltNfcModule extends NativeModule<TiltNfcEvents> {
  getState(): NfcState;
  openSettings(): void;
  /** Emite `text` como etiqueta NFC, para o outro celular ler. */
  startEmulating(text: string): boolean;
  stopEmulating(): void;
  /** Espera encostar no celular que emite e avisa com `onTag`. */
  startReading(): boolean;
  stopReading(): void;
}

function load(): TiltNfcModule | null {
  if (Platform.OS !== 'android') return null;
  try {
    return requireNativeModule<TiltNfcModule>('TiltNfc');
  } catch {
    // Build sem o módulo nativo (ex.: Expo Go): o NFC simplesmente não aparece
    return null;
  }
}

/** Módulo nativo de NFC, ou `null` quando não está disponível. */
export const tiltNfc = load();
