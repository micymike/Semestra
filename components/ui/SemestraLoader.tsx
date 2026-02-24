import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Dimensions } from 'react-native';

const { width: screenWidth } = Dimensions.get('window');

export function SemestraLoader() {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(-50)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const lightAnim = useRef(new Animated.Value(-200)).current;

  useEffect(() => {
    // Initial entrance animation
    const entranceAnimation = Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
    ]);

    // Continuous pulse animation
    const pulseAnimation = Animated.loop(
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
    );

    // Light passing through effect
    const lightAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(lightAnim, {
          toValue: screenWidth + 200,
          duration: 2000,
          useNativeDriver: true,
        }),
        Animated.timing(lightAnim, {
          toValue: -200,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );

    entranceAnimation.start(() => {
      pulseAnimation.start();
      lightAnimation.start();
    });

    return () => {
      entranceAnimation.stop();
      pulseAnimation.stop();
      lightAnimation.stop();
    };
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.logoContainer}>
        {/* Main logo text */}
        <Animated.View
          style={[
            styles.logoWrapper,
            {
              opacity: fadeAnim,
              transform: [
                { translateY: slideAnim },
                { scale: pulseAnim },
              ],
            },
          ]}
        >
          <Text style={styles.logoText}>SEMESTRA</Text>
        </Animated.View>

        {/* Light passing through effect */}
        <Animated.View
          style={[
            styles.lightBeam,
            {
              transform: [{ translateX: lightAnim }],
            },
          ]}
        />

        {/* Subtle glow effect */}
        <View style={styles.glowContainer}>
          <Text style={styles.glowText}>SEMESTRA</Text>
        </View>

        {/* Loading dots */}
        <View style={styles.dotsContainer}>
          {[0, 1, 2].map((index) => (
            <Animated.View
              key={index}
              style={[
                styles.dot,
                {
                  opacity: fadeAnim,
                  transform: [
                    {
                      scale: pulseAnim.interpolate({
                        inputRange: [1, 1.1],
                        outputRange: [1, 1.2],
                      }),
                    },
                  ],
                },
              ]}
            />
          ))}
        </View>
      </View>

      {/* Subtitle */}
      <Animated.Text
        style={[
          styles.subtitle,
          {
            opacity: fadeAnim,
            transform: [
              {
                translateY: slideAnim.interpolate({
                  inputRange: [-50, 0],
                  outputRange: [20, 0],
                }),
              },
            ],
          },
        ]}
      >
        Preparing your academic journey
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  logoContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
  },
  logoWrapper: {
    position: 'relative',
    zIndex: 2,
  },
  logoText: {
    fontSize: 48,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 8,
    textShadowColor: 'rgba(16, 185, 129, 0.5)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 20,
  },
  lightBeam: {
    position: 'absolute',
    top: -20,
    bottom: -20,
    width: 80,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    zIndex: 3,
    transform: [{ skewX: '-15deg' }],
  },
  glowContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  glowText: {
    fontSize: 48,
    fontWeight: '900',
    color: 'rgba(16, 185, 129, 0.3)',
    letterSpacing: 8,
    opacity: 0.6,
  },
  dotsContainer: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  subtitle: {
    fontSize: 16,
    color: '#6a6a6a',
    textAlign: 'center',
    letterSpacing: 1,
    marginTop: 20,
  },
});

export default SemestraLoader;
