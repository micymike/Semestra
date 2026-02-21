import { useFonts } from 'expo-font'
import { SplashScreen } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'

// Custom hook for loading fonts
export default function CustomSplashScreen() {
  const [fontsLoaded] = useFonts({
    'Inter_400Regular': require('../assets/fonts/Inter-Regular.ttf'),
    'Inter_500Medium': require('../assets/fonts/Inter-Medium.ttf'),
    'Inter_600SemiBold': require('../assets/fonts/Inter-SemiBold.ttf'),
  })

  useEffect(() => {
    // Hide splash screen when fonts are loaded
    if (fontsLoaded) {
      SplashScreen.hideAsync()
    }
  }, [fontsLoaded])

  if (!fontsLoaded) {
    return null // Keep showing native splash screen
  }

  return (
    <View style={styles.container}>
      {/* Logo Container */}
      <View style={styles.logoContainer}>
        <View style={styles.logoBackground}>
          <Text style={styles.logoText}>S</Text>
          <Text style={styles.logoText}>E</Text>
          <Text style={styles.logoText}>M</Text>
          <Text style={styles.logoText}>E</Text>
          <Text style={styles.logoText}>S</Text>
          <Text style={styles.logoText}>T</Text>
          <Text style={styles.logoText}>R</Text>
          <Text style={styles.logoText}>A</Text>
        </View>
      </View>

      {/* Loading Indicator */}
      <View style={styles.loadingContainer}>
        <View style={styles.loadingDots}>
          <View style={[styles.dot, styles.dotActive]} />
          <View style={[styles.dot, styles.dotAnimating]} />
          <View style={[styles.dot, styles.dotAnimating]} />
        </View>
        <Text style={styles.loadingText}>Organizing Academic Knowledge</Text>
      </View>

      {/* Bottom Branding */}
      <View style={styles.brandingContainer}>
        <Text style={styles.brandingText}>The Intelligent Academic OS</Text>
        <View style={styles.divider} />
        <Text style={styles.versionText}>v1.0.0</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000', // Black background
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  logoContainer: {
    marginBottom: 60,
  },
  logoBackground: {
    width: 120,
    height: 120,
    backgroundColor: '#FF6B35', // Orange primary color
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 10,
    paddingVertical: 10,
    shadowColor: '#FF6B35',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 12,
  },
  logoText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    marginHorizontal: 2,
    fontFamily: 'Inter_600SemiBold',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  loadingContainer: {
    alignItems: 'center',
    marginBottom: 80,
  },
  loadingDots: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#333333', // Dark grey
  },
  dotActive: {
    backgroundColor: '#FF6B35', // Orange accent
  },
  dotAnimating: {
    backgroundColor: '#666666', // Medium grey
  },
  loadingText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
    opacity: 0.8,
  },
  brandingContainer: {
    position: 'absolute',
    bottom: 80,
    alignItems: 'center',
  },
  brandingText: {
    fontSize: 12,
    color: '#FFFFFF',
    fontFamily: 'Inter_500Medium',
    textAlign: 'center',
    opacity: 0.6,
    marginBottom: 8,
  },
  divider: {
    width: 40,
    height: 1,
    backgroundColor: '#333333',
    opacity: 0.3,
    marginBottom: 8,
  },
  versionText: {
    fontSize: 10,
    color: '#FFFFFF',
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
    opacity: 0.4,
  },
})
