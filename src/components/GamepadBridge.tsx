import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView as RNWebView, WebViewMessageEvent } from 'react-native-webview';
import { tiltGamepad } from '../../modules/tilt-gamepad';

// A tipagem do WebView mistura props de várias plataformas; usamos uma interface mínima.
interface WebViewHandle {
  requestFocus?: () => void;
}
const WebView = RNWebView as unknown as React.ComponentType<any>;

/**
 * Lê controles físicos (USB-C / Bluetooth) usando a Gamepad API de um WebView
 * escondido. Mapeamento "standard": analógico esquerdo = eixos 0 e 1, e os
 * botões seguem a ordem abaixo.
 */
export const GAMEPAD_BUTTON_NAMES = [
  'a',
  'b',
  'x',
  'y',
  'lb',
  'rb',
  'lt',
  'rt',
  'back',
  'start',
  'ls',
  'rs',
  'up',
  'down',
  'left',
  'right',
  'home',
] as const;

export type GamepadButtonName = (typeof GAMEPAD_BUTTON_NAMES)[number];

export interface GamepadStatus {
  connected: boolean;
  name: string;
}

interface GamepadBridgeProps {
  enabled?: boolean;
  /**
   * Android: consome os eventos do controle, para o analógico não navegar pelos menus do sistema
   * enquanto se joga. Em telas de menu, deixe desligado.
   */
  capture?: boolean;
  /** Direção do analógico (ou direcional) esquerdo, de -1 a 1. Y negativo = cima. */
  onAxes?: (x: number, y: number) => void;
  onButton?: (name: GamepadButtonName, pressed: boolean) => void;
  onStatus?: (status: GamepadStatus) => void;
}

const POLL_SCRIPT = `
(function () {
  var connected = false, lastKey = '', prev = [];
  function post(o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function dz(v) { return Math.abs(v) < 0.12 ? 0 : v; }
  function pressed(p, i) { return !!(p.buttons[i] && p.buttons[i].pressed); }
  function tick() {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    var p = null;
    for (var i = 0; i < pads.length; i++) { if (pads[i]) { p = pads[i]; break; } }
    if (p) {
      if (!connected) { connected = true; post({ t: 'status', connected: true, name: p.id }); }
      var x = dz(p.axes[0] || 0), y = dz(p.axes[1] || 0);
      if (x === 0 && y === 0) {
        x = (pressed(p, 15) ? 1 : 0) - (pressed(p, 14) ? 1 : 0);
        y = (pressed(p, 13) ? 1 : 0) - (pressed(p, 12) ? 1 : 0);
      }
      x = Math.round(x * 100) / 100; y = Math.round(y * 100) / 100;
      var key = x + ',' + y;
      if (key !== lastKey) { lastKey = key; post({ t: 'axes', x: x, y: y }); }
      for (var b = 0; b < 17; b++) {
        var now = pressed(p, b);
        if (now !== !!prev[b]) { prev[b] = now; post({ t: 'button', i: b, pressed: now }); }
      }
    } else if (connected) {
      connected = false; lastKey = '';
      post({ t: 'status', connected: false, name: '' });
      post({ t: 'axes', x: 0, y: 0 });
    }
  }
  setInterval(tick, 16);
})();
true;
`;

const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body></body></html>`;

/**
 * Android: lê o controle pelo módulo nativo `tilt-gamepad` (botões e analógicos).
 * Outras plataformas ou builds sem o módulo: usa o leitor por WebView abaixo.
 */
export function GamepadBridge(props: GamepadBridgeProps) {
  if (tiltGamepad) {
    return <NativeGamepadBridge {...props} />;
  }
  return <WebViewGamepadBridge {...props} />;
}

function NativeGamepadBridge({
  enabled = true,
  capture = false,
  onAxes,
  onButton,
  onStatus,
}: GamepadBridgeProps) {
  const handlers = useRef({ onAxes, onButton, onStatus });

  useEffect(() => {
    handlers.current = { onAxes, onButton, onStatus };
  });

  useEffect(() => {
    const native = tiltGamepad;
    if (!enabled || !native) return;
    const subscriptions = [
      native.addListener('onAxes', (e) => handlers.current.onAxes?.(e.x, e.y)),
      native.addListener('onButton', (e) => {
        if ((GAMEPAD_BUTTON_NAMES as readonly string[]).includes(e.name)) {
          handlers.current.onButton?.(e.name as GamepadButtonName, e.pressed);
        }
      }),
      native.addListener('onStatus', (e) => handlers.current.onStatus?.(e)),
    ];
    native.start(capture);
    handlers.current.onStatus?.(native.getStatus());
    return () => {
      subscriptions.forEach((subscription) => subscription.remove());
      native.stop();
      handlers.current.onAxes?.(0, 0);
    };
  }, [enabled, capture]);

  return null;
}

function WebViewGamepadBridge({
  enabled = true,
  onAxes,
  onButton,
  onStatus,
}: GamepadBridgeProps) {
  const webRef = useRef<WebViewHandle>(null);
  const handlers = useRef({ onAxes, onButton, onStatus });

  useEffect(() => {
    handlers.current = { onAxes, onButton, onStatus };
  });

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (data.t === 'axes' && typeof data.x === 'number' && typeof data.y === 'number') {
      handlers.current.onAxes?.(data.x, data.y);
    } else if (data.t === 'button' && typeof data.i === 'number') {
      const name = GAMEPAD_BUTTON_NAMES[data.i];
      if (name) handlers.current.onButton?.(name, data.pressed === true);
    } else if (data.t === 'status') {
      handlers.current.onStatus?.({
        connected: data.connected === true,
        name: typeof data.name === 'string' ? data.name : '',
      });
    }
  }, []);

  if (!enabled || Platform.OS === 'web') {
    return null;
  }

  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView
        ref={webRef}
        source={{ html: HTML }}
        originWhitelist={['*']}
        injectedJavaScript={POLL_SCRIPT}
        onMessage={handleMessage}
        onLoadEnd={() => webRef.current?.requestFocus?.()}
        javaScriptEnabled
        scrollEnabled={false}
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 1,
    opacity: 0.01,
  },
  webview: {
    width: 1,
    height: 1,
    backgroundColor: 'transparent',
  },
});
