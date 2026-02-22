import { colors, components, typography } from '@/constants/design-system-simple';
import { Text, View } from 'react-native';

interface SectionHeaderProps {
  title: string;
  symbol?: string;
  showLine?: boolean;
}

export function SectionHeader({ 
  title, 
  symbol = '◈', 
  showLine = true 
}: SectionHeaderProps) {
  return (
    <View style={components.sectionHeader}>
      <Text style={[typography.micro, { color: colors.primary }]}>
        {symbol} {title.toUpperCase()}
      </Text>
      {showLine && <View style={components.sectionLine} />}
    </View>
  );
}
