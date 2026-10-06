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
  'arrow.clockwise': 'refresh',
  'gearshape': 'settings',
  // --- Added 2026-10-06 UX pass: these were used in the app but missing from
  // the map, so on Android/web every one rendered as a BLANK space (including
  // close buttons and the Study Tools tab icon).
  'arrow.down.circle': 'arrow-circle-down',
  'arrow.up.doc.fill': 'file-upload',
  'bell.fill': 'notifications',
  'book.fill': 'menu-book',
  'brain': 'psychology',
  'bubble.left': 'chat-bubble',
  'chart.pie.fill': 'pie-chart',
  'doc.fill': 'description',
  'doc.on.doc': 'content-copy',
  'ellipsis': 'more-horiz',
  'exclamationmark.triangle': 'warning',
  'exclamationmark.triangle.fill': 'warning',
  'eye.fill': 'visibility',
  'globe': 'public',
  'graduationcap.fill': 'school',
  'lightbulb.circle.fill': 'lightbulb',
  'lightbulb.fill': 'lightbulb',
  'line.3.horizontal.decrease': 'filter-list',
  'line.3.horizontal.decrease.circle': 'filter-list',
  'megaphone': 'campaign',
  'person.2': 'group',
  'pin': 'push-pin',
  'pin.fill': 'push-pin',
  'play.fill': 'play-arrow',
  'play.rectangle': 'play-circle',
  'plus': 'add',
  'paperclip': 'attach-file',
  'questionmark.circle.fill': 'help',
  'square.and.arrow.up': 'share',
  'star.fill': 'star',
  'stop.fill': 'stop',
  'text.alignleft': 'format-align-left',
  'textformat': 'text-fields',
  'wand.and.stars': 'auto-awesome',
  'xmark': 'close',
  'xmark.circle': 'cancel',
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
