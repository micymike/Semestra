import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { isChristmasSeason } from '@/lib/christmas';

const { width, height } = Dimensions.get('window');

export default function SplashScreen() {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const logoRotateAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  // Dots breathe together on a loop so an 8s auth restore never reads as
  // frozen. Safe: splash mounts once, cleanup stops the loop on unmount.
  const dotPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Play-once intro — intentionally no Animated.loop. The splash mounts
    // exactly once (see _layout one-shot gate) and unmounts on dismissal;
    // looping rotation/pulse made the two-design swap read as an infinite
    // flicker and leaked native-driver loops across remounts (ghosting).
    const introAnim = Animated.parallel([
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
    ]);
    introAnim.start();

    // Single logo turn (plays once, ends upright) instead of loop(3000ms).
    const rotateAnim = Animated.timing(logoRotateAnim, {
      toValue: 1,
      duration: 1400,
      useNativeDriver: true,
    });
    rotateAnim.start();

    // Single gentle pulse (plays once) instead of loop(sequence).
    const pulseAnimChain = Animated.sequence([
      Animated.timing(pulseAnim, {
        toValue: 1.06,
        duration: 900,
        useNativeDriver: true,
      }),
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 700,
        useNativeDriver: true,
      }),
    ]);
    pulseAnimChain.start();

    const dotLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(dotPulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(dotPulse, {
          toValue: 0,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    dotLoop.start();

    return () => {
      introAnim.stop();
      rotateAnim.stop();
      pulseAnimChain.stop();
      dotLoop.stop();
    };
  }, []);

  const logoRotate = logoRotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']}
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
          {isChristmasSeason() && (
            <Text style={styles.seasonal}>🎄 Merry Christmas 🎄</Text>
          )}

          {/* Loading Dots */}
          <View style={styles.loadingContainer}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Animated.View
                key={i}
                style={[
                  styles.loadingDot,
                  {
                    opacity: dotPulse.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.35, 1],
                    }),
                    transform: [
                      {
                        translateY: dotPulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, i === 1 ? -6 : -3],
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
          <Text style={styles.version}>v1.0.8</Text>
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
    backgroundColor: 'rgba(20,184,166,0.03)',
  },
  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(20,184,166,0.03)',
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
    backgroundColor: 'rgba(20,184,166,0.06)',
  },
  orb2: {
    bottom: -80,
    left: -40,
    width: 200,
    height: 200,
    backgroundColor: 'rgba(20,184,166,0.04)',
  },
  orb3: {
    top: '40%',
    left: '10%',
    width: 120,
    height: 120,
    backgroundColor: 'rgba(20,184,166,0.03)',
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
    color: '#0F766E',
    textAlign: 'center',
    lineHeight: 80,
  },
  appName: {
    fontSize: 42,
    fontWeight: '900',
    color: '#11181C',
    letterSpacing: 8,
    marginBottom: 12,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 14,
    color: '#4B5563',
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: 48,
  },
  seasonal: {
    fontSize: 14,
    color: '#0F766E',
    letterSpacing: 1,
    textAlign: 'center',
    marginTop: -36,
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
    backgroundColor: '#14B8A6',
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
    color: '#4B5563',
    marginBottom: 4,
  },
  copyright: {
    fontSize: 10,
    color: '#4B5563',
    letterSpacing: 1,
  },
});
