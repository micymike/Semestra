import { SymbolView, SymbolViewProps, SymbolWeight } from 'expo-symbols';
import { StyleProp, ViewStyle } from 'react-native';
import { IconSymbolName } from './icon-symbol';

export function IconSymbol({
  name,
  size = 24,
  color,
  style,
  weight = 'regular',
}: {
  name: IconSymbolName;
  size?: number;
  color: string;
  style?: StyleProp<ViewStyle>;
  weight?: SymbolWeight;
}) {
  // Map our custom Material-style names to valid SF Symbols for iOS
  const SF_MAP: Record<string, SymbolViewProps['name']> = {
    'copy': 'doc.on.doc',
    'check': 'checkmark',
    'thumb.up': 'hand.thumbsup',
    'thumb.up.fill': 'hand.thumbsup.fill',
    'thumb.down': 'hand.thumbsdown',
    'thumb.down.fill': 'hand.thumbsdown.fill',
    'arrow.clockwise': 'arrow.clockwise',
    'gearshape': 'gearshape',
  };

  const sfName = (SF_MAP[name] ?? name) as SymbolViewProps['name'];

  return (
    <SymbolView
      weight={weight}
      tintColor={color}
      resizeMode="scaleAspectFit"
      name={sfName}
      style={[
        {
          width: size,
          height: size,
        },
        style,
      ]}
    />
  );
}
