import { gradients } from '@/constants/design-system-simple';
import { LinearGradient } from 'expo-linear-gradient';
import { ReactNode } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface ScreenWrapperProps {
  children: ReactNode;
  showGrid?: boolean;
  showTopGlow?: boolean;
  showBottomGlow?: boolean;
  topGlowSize?: number;
  bottomGlowSize?: number;
}

const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(20,184,166,0.04)',
  },
  glowOrbTop: {
    position: 'absolute',
    top: -100,
    left: -60,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(20,184,166,0.07)',
    zIndex: 0,
  },
  glowOrbBottom: {
    position: 'absolute',
    bottom: -80,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(20,184,166,0.05)',
    zIndex: 0,
  },
  gradient: {
    flex: 1,
  },
});

export function ScreenWrapper({
  children,
  showGrid = true,
  showTopGlow = true,
  showBottomGlow = true,
  topGlowSize = 280,
  bottomGlowSize = 240,
}: ScreenWrapperProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Grid overlay */}
      {showGrid && (
        <View style={styles.gridOverlay} pointerEvents="none">
          {Array.from({ length: 8 }).map((_, i) => (
            <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
          ))}
        </View>
      )}

      {/* Glow orbs */}
      {showTopGlow && (
        <View 
          style={[
            styles.glowOrbTop,
            { 
              width: topGlowSize, 
              height: topGlowSize, 
              borderRadius: topGlowSize / 2 
            }
          ]} 
          pointerEvents="none" 
        />
      )}
      {showBottomGlow && (
        <View 
          style={[
            styles.glowOrbBottom,
            { 
              width: bottomGlowSize, 
              height: bottomGlowSize, 
              borderRadius: bottomGlowSize / 2 
            }
          ]} 
          pointerEvents="none" 
        />
      )}

      <LinearGradient colors={gradients.background} style={styles.gradient}>
        {children}
      </LinearGradient>
    </SafeAreaView>
  );
}
