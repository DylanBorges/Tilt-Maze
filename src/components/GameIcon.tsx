import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';

/**
 * Nomes semânticos dos ícones do jogo. Para trocar a biblioteca de ícones
 * (ou o desenho de um ícone), basta alterar este mapa.
 */
const ICONS = {
  back: 'arrow-back',
  next: 'arrow-forward',
  play: 'play',
  continue: 'play-circle',
  pause: 'pause',
  restart: 'refresh',
  settings: 'settings',
  levels: 'grid',
  trophy: 'trophy',
  star: 'star',
  dice: 'dice',
  players: 'people',
  lock: 'lock-closed',
  check: 'checkmark-circle',
  warning: 'warning',
  joystick: 'game-controller',
  phone: 'phone-portrait',
  speed: 'flash',
  target: 'locate',
  sensitivity: 'speedometer',
  infinite: 'infinite',
  help: 'help-circle',
} as const;

export type GameIconName = keyof typeof ICONS;

interface GameIconProps {
  name: GameIconName;
  size?: number;
  color?: string;
}

export function GameIcon({ name, size = 18, color = '#FFFFFF' }: GameIconProps) {
  return <Ionicons name={ICONS[name]} size={size} color={color} />;
}

interface IconLabelProps {
  icon: GameIconName;
  label: string;
  color: string;
  textStyle: StyleProp<TextStyle>;
  size?: number;
  iconAfter?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Ícone alinhado ao lado de um texto (botões, títulos de cartão). */
export function IconLabel({
  icon,
  label,
  color,
  textStyle,
  size = 18,
  iconAfter = false,
  style,
}: IconLabelProps) {
  const iconNode = <GameIcon name={icon} size={size} color={color} />;
  return (
    <View style={[styles.row, style]}>
      {!iconAfter && iconNode}
      <Text style={textStyle}>{label}</Text>
      {iconAfter && iconNode}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
