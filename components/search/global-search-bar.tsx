import { IconSymbol } from '@/components/ui/icon-symbol';
import { useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface GlobalSearchBarProps {
  onPress: () => void;
  isExpanded: boolean;
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 20,
    marginVertical: 12,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  searchContainerExpanded: {
    borderColor: '#e94560',
    backgroundColor: '#FFFFFF',
  },
  searchIcon: {
    marginRight: 12,
  },
  searchPlaceholder: {
    flex: 1,
    color: '#4B5563',
    fontSize: 16,
  },
  filterButton: {
    padding: 4,
  },
  timeTravelButton: {
    padding: 4,
    marginLeft: 8,
  },
  pulseAnimation: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 12,
    backgroundColor: '#e94560',
    opacity: 0.1,
  },
});

export default function GlobalSearchBar({ onPress, isExpanded }: GlobalSearchBarProps) {
  const [pulseAnim] = useState(new Animated.Value(1));
  const [scaleAnim] = useState(new Animated.Value(1));

  const handlePress = () => {
    // Pulse animation
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.98,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1.02,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start();

    onPress();
  };

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.pulseAnimation, { transform: [{ scale: scaleAnim }] }]} />
      <TouchableOpacity
        style={[
          styles.searchContainer,
          isExpanded && styles.searchContainerExpanded
        ]}
        onPress={handlePress}
        activeOpacity={0.8}
      >
        <IconSymbol name="magnifyingglass" size={20} color="#4B5563" style={styles.searchIcon} />
        <Text style={styles.searchPlaceholder}>Search across all semesters...</Text>
        <TouchableOpacity style={styles.filterButton}>
          <IconSymbol name="line.3.horizontal.decrease.circle" size={20} color="#4B5563" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.timeTravelButton}>
          <IconSymbol name="clock.arrow.circlepath" size={20} color="#e94560" />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
}
