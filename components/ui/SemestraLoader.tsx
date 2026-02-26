import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';

const { width: W, height: H } = Dimensions.get('window');
const NUM_GRID = 8;

// ─── Individual pulsing grid line ─────────────────────────────────────────────

function GridLine({ x, delay }: { x: number; delay: number }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(opacity, { toValue: 0.07, duration: 600, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.02, duration: 1400, useNativeDriver: true }),
      ])
    ).start();
  }, []);
  return <Animated.View style={[s.gridLine, { left: x, opacity }]} />;
}

// ─── Scan line that sweeps top → bottom ──────────────────────────────────────

function ScanLine() {
  const ty = useRef(new Animated.Value(-H * 0.6)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(ty, {
          toValue: H * 0.6,
          duration: 2200,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(ty, { toValue: -H * 0.6, duration: 0, useNativeDriver: true }),
        Animated.delay(600),
      ])
    ).start();
  }, []);

  return (
    <Animated.View
      style={[s.scanLine, { transform: [{ translateY: ty }], opacity }]}
      pointerEvents="none"
    />
  );
}

// ─── Rotating outer ring ─────────────────────────────────────────────────────

function OrbitalRing({ size, duration, reverse = false, opacity: op = 0.25 }: {
  size: number; duration: number; reverse?: boolean; opacity?: number;
}) {
  const rot = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.timing(rot, {
        toValue: reverse ? -1 : 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();
  }, []);

  const rotate = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Animated.View
      style={[
        s.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          opacity: op,
          transform: [{ rotate }],
        },
      ]}
    />
  );
}

// ─── Corner bracket ───────────────────────────────────────────────────────────

function Corner({ pos }: { pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 800, delay: 400, useNativeDriver: true }).start();
  }, []);

  const style = {
    tl: { top: 0, left: 0, borderTopWidth: 1, borderLeftWidth: 1 },
    tr: { top: 0, right: 0, borderTopWidth: 1, borderRightWidth: 1 },
    bl: { bottom: 0, left: 0, borderBottomWidth: 1, borderLeftWidth: 1 },
    br: { bottom: 0, right: 0, borderBottomWidth: 1, borderRightWidth: 1 },
  }[pos];

  return (
    <Animated.View style={[s.corner, style, { opacity: fade }]} />
  );
}

// ─── Staggered letter reveal ──────────────────────────────────────────────────

const LETTERS = 'SEMESTRA'.split('');

function WordMark() {
  const anims = useRef(LETTERS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.stagger(
      60,
      anims.map(a =>
        Animated.spring(a, { toValue: 1, tension: 120, friction: 8, useNativeDriver: true })
      )
    ).start();
  }, []);

  return (
    <View style={s.wordRow}>
      {LETTERS.map((letter, i) => {
        const scale = anims[i].interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
        const opacity = anims[i];
        return (
          <Animated.Text key={i} style={[s.letter, { opacity, transform: [{ scale }] }]}>
            {letter}
          </Animated.Text>
        );
      })}
    </View>
  );
}

// ─── Animated glyph cluster ───────────────────────────────────────────────────

const GLYPHS = ['◈', '◉', '◫', '◧', '◇'];

function GlyphOrbit() {
  const rot = useRef(new Animated.Value(0)).current;
  const glyphFade = useRef(GLYPHS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(rot, {
        toValue: 1,
        duration: 8000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();

    GLYPHS.forEach((_, i) => {
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 300),
          Animated.timing(glyphFade[i], { toValue: 1, duration: 400, useNativeDriver: true }),
          Animated.delay(600),
          Animated.timing(glyphFade[i], { toValue: 0.15, duration: 400, useNativeDriver: true }),
          Animated.delay(300 * (GLYPHS.length - 1)),
        ])
      ).start();
    });
  }, []);

  const rotate = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const RADIUS = 68;

  return (
    <Animated.View style={[s.glyphOrbit, { transform: [{ rotate }] }]}>
      {GLYPHS.map((g, i) => {
        const angle = (i / GLYPHS.length) * 2 * Math.PI;
        const x = Math.cos(angle) * RADIUS;
        const y = Math.sin(angle) * RADIUS;
        // Counter-rotate each glyph so they stay upright
        const counter = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });
        return (
          <Animated.Text
            key={i}
            style={[
              s.orbitGlyph,
              {
                opacity: glyphFade[i],
                transform: [
                  { translateX: x },
                  { translateY: y },
                  { rotate: counter },
                ],
              },
            ]}
          >
            {g}
          </Animated.Text>
        );
      })}
    </Animated.View>
  );
}

// ─── Progress bar ─────────────────────────────────────────────────────────────

function ProgressBar() {
  const progress = useRef(new Animated.Value(0)).current;
  const shimmer  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 3200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 0, duration: 900, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  const shimmerOp = shimmer.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });

  return (
    <View style={s.progressTrack}>
      <Corner pos="tl" />
      <Corner pos="tr" />
      <Corner pos="bl" />
      <Corner pos="br" />
      <Animated.View style={[s.progressFill, { width: barWidth }]}>
        <Animated.View style={[s.progressShimmer, { opacity: shimmerOp }]} />
      </Animated.View>
    </View>
  );
}

// ─── Status text typewriter ───────────────────────────────────────────────────

const STATUS_MESSAGES = [
  'INITIALISING SYSTEM',
  'LOADING ACADEMIC DATA',
  'CONFIGURING MODULES',
  'PREPARING ENVIRONMENT',
];

function StatusText() {
  const [msgIdx, setMsgIdx] = React.useState(0);
  const [chars, setChars]   = React.useState(0);
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let charTimer: ReturnType<typeof setInterval>;
    let msgTimer: ReturnType<typeof setTimeout>;

    const type = (idx: number) => {
      const msg = STATUS_MESSAGES[idx];
      let c = 0;
      setChars(0);
      charTimer = setInterval(() => {
        c++;
        setChars(c);
        if (c >= msg.length) {
          clearInterval(charTimer);
          msgTimer = setTimeout(() => {
            const next = (idx + 1) % STATUS_MESSAGES.length;
            setMsgIdx(next);
            type(next);
          }, 900);
        }
      }, 38);
    };

    type(0);
    return () => { clearInterval(charTimer); clearTimeout(msgTimer); };
  }, []);

  const msg = STATUS_MESSAGES[msgIdx].slice(0, chars);

  return (
    <Animated.Text style={[s.statusText, { opacity }]}>
      {msg}
      <Text style={s.cursor}>_</Text>
    </Animated.Text>
  );
}

// ─── Main loader ──────────────────────────────────────────────────────────────

export function SemestraLoader() {
  const containerFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(containerFade, {
      toValue: 1, duration: 400, useNativeDriver: true,
    }).start();
  }, []);

  return (
    <Animated.View style={[s.root, { opacity: containerFade }]}>
      {/* Grid background */}
      {Array.from({ length: NUM_GRID }).map((_, i) => (
        <GridLine key={i} x={(W / NUM_GRID) * i} delay={i * 80} />
      ))}

      {/* Scan line */}
      <ScanLine />

      {/* Center stage */}
      <View style={s.center}>
        {/* Orbital rings */}
        <OrbitalRing size={200} duration={12000} opacity={0.12} />
        <OrbitalRing size={160} duration={8000}  reverse opacity={0.18} />
        <OrbitalRing size={120} duration={5000}  opacity={0.1} />

        {/* Glyphs orbiting */}
        <GlyphOrbit />

        {/* Core hexagon glow */}
        <View style={s.core}>
          <Text style={s.coreGlyph}>◉</Text>
        </View>

        {/* Wordmark */}
        <WordMark />

        {/* Tagline */}
        <Text style={s.tagline}>Academic Intelligence Platform</Text>
      </View>

      {/* Bottom HUD */}
      <View style={s.hud}>
        <StatusText />
        <ProgressBar />
        <View style={s.hudFooter}>
          <Text style={s.hudVersion}>v1.0.0</Text>
          <Text style={s.hudDivider}>·</Text>
          <Text style={s.hudCopy}>SEMESTRA SYSTEMS</Text>
        </View>
      </View>
    </Animated.View>
  );
}

export default SemestraLoader;

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Grid
  gridLine: {
    position: 'absolute',
    top: 0, bottom: 0, width: 1,
    backgroundColor: '#10b981',
  },

  // Scan line
  scanLine: {
    position: 'absolute',
    left: 0, right: 0,
    height: 2,
    backgroundColor: 'rgba(16,185,129,0.18)',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 12,
  },

  // Center
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 80,
  },

  // Rings
  ring: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: '#10b981',
    borderStyle: 'dashed',
  },

  // Glyph orbit
  glyphOrbit: {
    position: 'absolute',
    width: 0, height: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitGlyph: {
    position: 'absolute',
    fontSize: 13,
    color: '#10b981',
    fontWeight: '700',
  },

  // Core
  core: {
    width: 64, height: 64,
    borderRadius: 2,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
  },
  coreGlyph: {
    fontSize: 28,
    color: '#10b981',
  },

  // Wordmark
  wordRow: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 12,
  },
  letter: {
    fontSize: 36,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 2,
  },

  // Tagline
  tagline: {
    fontSize: 10,
    color: '#3a3a3a',
    letterSpacing: 3,
    textTransform: 'uppercase',
  },

  // Corner brackets
  corner: {
    position: 'absolute',
    width: 10, height: 10,
    borderColor: 'rgba(16,185,129,0.5)',
  },

  // HUD
  hud: {
    position: 'absolute',
    bottom: 56,
    left: 32, right: 32,
    alignItems: 'center',
    gap: 12,
  },
  statusText: {
    fontSize: 9,
    color: '#10b981',
    letterSpacing: 2.5,
    fontWeight: '700',
    marginBottom: 4,
  },
  cursor: {
    color: '#10b981',
    fontSize: 9,
  },

  // Progress bar
  progressTrack: {
    width: '100%',
    height: 2,
    backgroundColor: '#0f0f0f',
    borderRadius: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#10b981',
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressShimmer: {
    position: 'absolute',
    top: 0, bottom: 0, right: 0,
    width: 40,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },

  // HUD footer
  hudFooter: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    marginTop: 4,
  },
  hudVersion: { fontSize: 9, color: '#1e1e1e', letterSpacing: 1, fontWeight: '700' },
  hudDivider: { fontSize: 9, color: '#1e1e1e' },
  hudCopy:    { fontSize: 9, color: '#1e1e1e', letterSpacing: 2, fontWeight: '700' },
});