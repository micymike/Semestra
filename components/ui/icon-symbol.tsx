// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { SymbolWeight } from 'expo-symbols';
import { ComponentProps } from 'react';
import { OpaqueColorValue, type StyleProp, type TextStyle } from 'react-native';

type IconMapping = Record<string, ComponentProps<typeof MaterialIcons>['name']>;
type IconSymbolName = keyof typeof MAPPING;

/**
 * Add your SF Symbols to Material Icons mappings here.
 * - see Material Icons in the [Icons Directory](https://icons.expo.fyi).
 * - see SF Symbols in the [SF Symbols](https://developer.apple.com/sf-symbols/) app.
 */
const MAPPING = {
  'house.fill': 'home',
  'paperplane.fill': 'send',
  'chevron.left.forwardslash.chevron.right': 'code',
  'chevron.right': 'chevron-right',
  'chevron.left': 'chevron-left',
  'arrow.turn.down.right': 'arrow-downward',
  'trash': 'delete',
  'sparkles': 'auto-awesome',
  'at': 'alternate-email',
  'xmark.circle.fill': 'cancel',
  'xmark': 'close',
  'plus': 'add',
  'paperclip': 'attach-file',
  'clock.arrow.circlepath': 'update',
  'calendar.badge.exclamationmark': 'event-available',
  'doc.text.magnifyingglass': 'search',
  'photo': 'image',
  'doc': 'description',
  'arrow.up': 'arrow-upward',
  'clock': 'access-time',
  'lightbulb': 'lightbulb',
  'archivebox': 'archive',
  'star': 'star',
  'magnifyingglass': 'search',
  'doc.text': 'description',
  'doc.text.fill': 'description',
  'rectangle.stack.fill': 'layers',
  'pencil': 'edit',
  'folder': 'folder',
  'questionmark.circle': 'help-outline',
  'checkmark.circle.fill': 'check-circle',
  'function': 'functions',
  'copy': 'content-copy',
  'check': 'check',
  'thumb.up': 'thumb-up-off-alt',
  'thumb.up.fill': 'thumb-up',
  'thumb.down': 'thumb-down-off-alt',
  'thumb.down.fill': 'thumb-down',
  'hand.thumbsup': 'thumb-up-off-alt',
  'hand.thumbsup.fill': 'thumb-up',
  'hand.thumbsdown': 'thumb-down-off-alt',
  'hand.thumbsdown.fill': 'thumb-down',
  'stop.fill': 'stop',
  'speaker.slash.fill': 'volume-off',
  'speaker.wave.2.fill': 'volume-up',
  'arrow.clockwise': 'refresh',
  'gearshape': 'settings',
  'line.3.horizontal': 'menu',
  'open_in_full': 'open-in-full',
  'close_fullscreen': 'close-fullscreen',
  'square.and.arrow.down': 'download',
  'graduationcap.fill': 'school',
  'eye.fill': 'visibility',
  'checklist': 'fact-check',
  'book.fill': 'menu-book',
  'doc.fill': 'description',
  'flame.fill': 'whatshot',
  'camera': 'photo-camera',
  'play.fill': 'play-arrow',
  'pause.fill': 'pause',
  'mic.fill': 'mic',
  'timer': 'timer',
  'chart.line.uptrend.xyaxis': 'trending-up',
  'calendar': 'event',
  'person.fill': 'person',
  'person.2.fill': 'group',
  'link': 'link',
  'gift': 'card-giftcard',
  'square.and.arrow.up': 'share',
  'ticket': 'confirmation-number',
  'moon.fill': 'dark-mode',
  'bell.fill': 'notifications',
  'message.fill': 'message',
  'info.circle': 'info',
  'creditcard.fill': 'credit-card',
  'power': 'logout',
} as unknown as IconMapping;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 * This ensures a consistent look across platforms, and optimal resource usage.
 * Icon `name`s are based on SF Symbols and require manual mapping to Material Icons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name]} style={style} />;
}

export type { IconSymbolName };
