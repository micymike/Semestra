import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const { width, height } = Dimensions.get('window');

export default function SplashScreen() {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const logoRotateAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Start animations
    const startAnimations = () => {
      // Fade in and scale up
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          tension: 50,
          friction: 7,
          useNativeDriver: true,
        }),
      ]).start();

      // Continuous logo rotation
      Animated.loop(
        Animated.timing(logoRotateAnim, {
          toValue: 1,
          duration: 3000,
          useNativeDriver: true,
        })
      ).start();

      // Pulse effect for background elements
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.1,
            duration: 1500,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1500,
            useNativeDriver: true,
          }),
        ])
      ).start();
    };

    startAnimations();
  }, []);

  const logoRotate = logoRotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#000000', '#050f05', '#000000']}
        style={styles.gradient}
      >
        {/* Background Grid */}
        <View style={styles.gridContainer} pointerEvents="none">
          {Array.from({ length: 8 }).map((_, i) => (
            <View
              key={i}
              style={[styles.gridLine, { left: (width / 8) * i }]}
            />
          ))}
          {Array.from({ length: 12 }).map((_, i) => (
            <View
              key={`h-${i}`}
              style={[styles.gridLineHorizontal, { top: (height / 12) * i }]}
            />
          ))}
        </View>

        {/* Animated Background Orbs */}
        <Animated.View style={[styles.orb, styles.orb1, { transform: [{ scale: pulseAnim }] }]} />
        <Animated.View style={[styles.orb, styles.orb2, { transform: [{ scale: pulseAnim }] }]} />
        <Animated.View style={[styles.orb, styles.orb3, { transform: [{ scale: pulseAnim }] }]} />

        {/* Main Content */}
        <Animated.View
          style={[
            styles.content,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {/* Logo */}
          <Animated.View
            style={[
              styles.logoContainer,
              {
                transform: [{ rotate: logoRotate }],
              },
            ]}
          >
            <Text style={styles.logo}>◈</Text>
          </Animated.View>

          {/* App Name */}
          <Text style={styles.appName}>SEMESTRA</Text>
          
          {/* Tagline */}
          <Text style={styles.tagline}>Academic Excellence Platform</Text>

          {/* Loading Dots */}
          <View style={styles.loadingContainer}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Animated.View
                key={i}
                style={[
                  styles.loadingDot,
                  {
                    opacity: fadeAnim,
                    transform: [
                      {
                        translateY: fadeAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, -10],
                        }),
                      },
                    ],
                  },
                ]}
              />
            ))}
          </View>
        </Animated.View>

        {/* Bottom Text */}
        <Animated.View
          style={[
            styles.bottomText,
            {
              opacity: fadeAnim,
            },
          ]}
        >
          <Text style={styles.version}>v1.0.0</Text>
          <Text style={styles.copyright}>© 2026 Semestra</Text>
        </Animated.View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  gradient: {
    flex: 1,
    position: 'relative',
  },
  gridContainer: {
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
    backgroundColor: 'rgba(16,185,129,0.03)',
  },
  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.03)',
  },
  orb: {
    position: 'absolute',
    borderRadius: 150,
    zIndex: 0,
  },
  orb1: {
    top: -100,
    right: -60,
    width: 280,
    height: 280,
    backgroundColor: 'rgba(16,185,129,0.06)',
  },
  orb2: {
    bottom: -80,
    left: -40,
    width: 200,
    height: 200,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  orb3: {
    top: '40%',
    left: '10%',
    width: 120,
    height: 120,
    backgroundColor: 'rgba(16,185,129,0.03)',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  logoContainer: {
    marginBottom: 24,
  },
  logo: {
    fontSize: 80,
    fontWeight: '300',
    color: '#10b981',
    textAlign: 'center',
    lineHeight: 80,
  },
  appName: {
    fontSize: 42,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 8,
    marginBottom: 12,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 14,
    color: '#6b7280',
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: 48,
  },
  loadingContainer: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 32,
  },
  loadingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  bottomText: {
    position: 'absolute',
    bottom: 48,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1,
  },
  version: {
    fontSize: 12,
    color: '#4a4a4a',
    marginBottom: 4,
  },
  copyright: {
    fontSize: 10,
    color: '#3a3a3a',
    letterSpacing: 1,
  },
});
