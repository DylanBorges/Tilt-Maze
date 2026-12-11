import { NativeModule, requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export type GamepadAxesEvent = { x: number; y: number };
export type GamepadButtonEvent = { name: string; pressed: boolean };
export type GamepadStatusEvent = { connected: boolean; name: string };

export type TiltGamepadEvents = {
  onAxes: (event: GamepadAxesEvent) => void;
  onButton: (event: GamepadButtonEvent) => void;
  onStatus: (event: GamepadStatusEvent) => void;
};

declare class TiltGamepadModule extends NativeModule<TiltGamepadEvents> {
  /** Começa a ler o controle. Com `capture`, os eventos não chegam ao resto do app. */
  start(capture: boolean): void;
  stop(): void;
  getStatus(): GamepadStatusEvent;
}

function load(): TiltGamepadModule | null {
  if (Platform.OS !== 'android') return null;
  try {
    return requireNativeModule<TiltGamepadModule>('TiltGamepad');
  } catch {
    // Build sem o módulo nativo (ex.: Expo Go): o app cai no leitor por WebView
    return null;
  }
}

/** Módulo nativo do controle físico, ou `null` quando não está disponível. */
export const tiltGamepad = load();
