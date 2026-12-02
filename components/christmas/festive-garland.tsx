import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

/* ────────────────────────────────────────────────────────────────────────────
 * Realistic Christmas garland
 *  - dense fir/pine needles in 4 depth layers, drooping with gravity
 *  - snow resting on top of the branches
 *  - holly leaves + red berry clusters, pinecones
 *  - satin red bow at the centre
 *  - twinkling fairy lights with soft glow (multi-colour, warm-white led)
 *  - glossy baubles (one with a gold band) and metallic jingle bells swinging
 *    like pendulums
 *  - gentle falling snow
 * ──────────────────────────────────────────────────────────────────────────── */

type BallColors = { light: string; mid: string; dark: string; deep: string; rim: string };
type Item =
  | { kind: 'ball'; colors: BallColors; band?: boolean }
  | { kind: 'bell' };

const RED: BallColors = {
  light: '#ff8a8a',
  mid: '#e02626',
  dark: '#8f1010',
  deep: '#4d0606',
  rim: '#ff9a9a',
};
const GOLD_BALL: BallColors = {
  light: '#ffdf80',
  mid: '#f5b301',
  dark: '#9a6200',
  deep: '#5e3b00',
  rim: '#ffe9a8',
};

const ITEMS: Item[] = [
  { kind: 'ball', colors: RED },
  { kind: 'bell' },
  { kind: 'ball', colors: RED },
  { kind: 'ball', colors: GOLD_BALL, band: true },
  { kind: 'bell' },
  { kind: 'ball', colors: RED, band: true },
  { kind: 'bell' },
];

// ── geometry ────────────────────────────────────────────────────────────────
const TOP_PAD = 8; // room above the cord for the bow loops and needles
const STRING_H = 26;
const SAGS = 2;
const WRAP_H = 94;
const TAU = Math.PI * 2;

/** Y of the draped cord at fraction t (0..1) of the width. */
function swagY(t: number): number {
  return TOP_PAD + 2 + (STRING_H - 4) * (0.5 - 0.5 * Math.cos(TAU * SAGS * t));
}
/** dy/dt of the cord — used for the tangent angle. */
function swagDy(t: number): number {
  return (STRING_H - 4) * 0.5 * TAU * SAGS * Math.sin(TAU * SAGS * t);
}

// Ornaments hang from points ON the curve (fractions of the width).
const HANG_T = [0.07, 0.19, 0.31, 0.385, 0.615, 0.74, 0.93];
const THREADS = [12, 8, 15, 10, 7, 14, 9];
const GOLD = '#E9C46A';

const BALL_W = 30;
const BALL_H = (BALL_W * 42) / 32;
const BELL_W = 28;
const BELL_H = (BELL_W * 38) / 32;

// Decor positions along the cord (fractions of width).
const BERRY_T = [0.12, 0.26, 0.36, 0.64, 0.74, 0.88];
const CONE_T = [0.17, 0.585, 0.83];
const LIGHT_COLORS = ['#ffe29a', '#ff5a5a', '#ffe29a', '#4ade80', '#ffe29a', '#ffb347', '#ffe29a', '#60a5fa'];
const LIGHT_T: number[] = Array.from({ length: 24 }, (_, k) => (k + 0.5) / 24).filter(
  (t) => HANG_T.every((h) => Math.abs(h - t) > 0.032) && Math.abs(t - 0.5) > 0.05
);

// ── helpers ─────────────────────────────────────────────────────────────────
/** Small deterministic PRNG so the garland looks identical on every render. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** useId() contains colons — strip them so url(#id) refs stay safe. */
function useSvgId(): string {
  return useId().replace(/:/g, '');
}

const f = (n: number) => n.toFixed(1);

function leafPath(x: number, y: number, ang: number, len: number, wd: number): string {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const px = -sa;
  const py = ca;
  const m1x = x + ca * len * 0.35;
  const m1y = y + sa * len * 0.35;
  const m2x = x + ca * len * 0.72;
  const m2y = y + sa * len * 0.72;
  const ex = x + ca * len;
  const ey = y + sa * len;
  return (
    `M${f(x)} ${f(y)} C${f(m1x + px * wd)} ${f(m1y + py * wd)} ${f(m2x + px * wd * 0.9)} ${f(m2y + py * wd * 0.9)} ${f(ex)} ${f(ey)} ` +
    `C${f(m2x - px * wd * 0.9)} ${f(m2y - py * wd * 0.9)} ${f(m1x - px * wd)} ${f(m1y - py * wd)} ${f(x)} ${f(y)}Z`
  );
}

function curveAt(t: number, w: number) {
  return { x: t * w, y: swagY(t), a: Math.atan2(swagDy(t), w) };
}

// ── garland geometry (needles, snow, base cord) ─────────────────────────────
type NeedleLayer = {
  color: string;
  sw: number;
  count: (w: number) => number;
  min: number;
  max: number;
  spread: number;
  opacity: number;
};
const NEEDLE_LAYERS: NeedleLayer[] = [
  { color: '#07301a', sw: 1.9, count: (w) => w * 0.75, min: 8, max: 13, spread: 3.2, opacity: 1 },
  { color: '#0f5a2b', sw: 1.6, count: (w) => w * 0.8, min: 7, max: 12, spread: 3.2, opacity: 1 },
  { color: '#1f7a3a', sw: 1.4, count: (w) => w * 0.65, min: 6, max: 11, spread: 3.0, opacity: 0.95 },
  { color: '#5fb065', sw: 1.1, count: (w) => w * 0.3, min: 4, max: 8, spread: 2.6, opacity: 0.85 },
];

function buildGarland(w: number) {
  const rnd = mulberry32(2026);

  // base cord (thick dark core so needles have something to sit on)
  let core = '';
  for (let k = 0; k <= 90; k++) {
    const t = k / 90;
    core += `${k === 0 ? 'M' : 'L'}${f(t * w)} ${f(swagY(t))}`;
  }

  const needles = NEEDLE_LAYERS.map((layer) => {
    let d = '';
    const n = Math.round(layer.count(w));
    for (let i = 0; i < n; i++) {
      const t = rnd();
      const c = curveAt(t, w);
      const off = (rnd() * 2 - 1) * layer.spread;
      const sx = c.x + -Math.sin(c.a) * off;
      const sy = c.y + Math.cos(c.a) * off;
      const dir = rnd() < 0.5 ? 0 : Math.PI;
      const side = rnd() < 0.5 ? -1 : 1;
      const ang = c.a + dir + side * (0.35 + rnd() * 0.95);
      const len = layer.min + rnd() * (layer.max - layer.min);
      const ex = sx + Math.cos(ang) * len;
      const ey = sy + Math.sin(ang) * len + len * 0.16; // gravity droop
      d += `M${f(sx)} ${f(sy)}L${f(ex)} ${f(ey)}`;
    }
    return { ...layer, d };
  });

  // snow resting on the upper side of the branches
  let snowBig = '';
  let snowSmall = '';
  const snowCount = Math.round(w / 9);
  for (let i = 0; i < snowCount; i++) {
    const t = rnd();
    const c = curveAt(t, w);
    const x = c.x + (rnd() - 0.5) * 5;
    const y = c.y - 1.5 - rnd() * 4.5;
    if (i % 3 === 0) snowBig += `M${f(x)} ${f(y)}h0.1`;
    else snowSmall += `M${f(x)} ${f(y)}h0.1`;
  }

  return { core, needles, snowBig, snowSmall };
}

// ── ornaments ───────────────────────────────────────────────────────────────
/** Glossy 3D bauble: radial sphere shading, specular highlight, bounce light, ridged metal cap. */
function Bauble({ colors, band }: { colors: BallColors; band?: boolean }) {
  const id = useSvgId();
  const ballId = `ball-${id}`;
  const capId = `cap-${id}`;
  return (
    <Svg width={BALL_W} height={BALL_H} viewBox="0 0 32 42">
      <Defs>
        <RadialGradient id={ballId} cx="38%" cy="28%" r="72%">
          <Stop offset="0%" stopColor="#ffe3e3" />
          <Stop offset="16%" stopColor={colors.light} />
          <Stop offset="38%" stopColor={colors.mid} />
          <Stop offset="68%" stopColor={colors.dark} />
          <Stop offset="100%" stopColor={colors.deep} />
        </RadialGradient>
        <LinearGradient id={capId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#8a6a1f" />
          <Stop offset="35%" stopColor={GOLD} />
          <Stop offset="55%" stopColor="#fff2c0" />
          <Stop offset="75%" stopColor={GOLD} />
          <Stop offset="100%" stopColor="#6b4e12" />
        </LinearGradient>
      </Defs>
      {/* hanging ring */}
      <Circle cx={16} cy={3} r={2.2} fill="none" stroke="#caa64b" strokeWidth={1.6} />
      {/* ridged cap */}
      <Path d="M12.5 6.5 L19.5 6.5 L20.5 12 L11.5 12 Z" fill={`url(#${capId})`} stroke="rgba(0,0,0,0.3)" strokeWidth={0.6} />
      <Line x1={14} y1={7} x2={14} y2={11.5} stroke="rgba(0,0,0,0.35)" strokeWidth={0.8} />
      <Line x1={16} y1={7} x2={16} y2={11.5} stroke="rgba(0,0,0,0.35)" strokeWidth={0.8} />
      <Line x1={18} y1={7} x2={18} y2={11.5} stroke="rgba(0,0,0,0.35)" strokeWidth={0.8} />
      <Line x1={13} y1={7} x2={13} y2={11.5} stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1} />
      {/* glass ball */}
      <Circle cx={16} cy={25} r={13.5} fill={`url(#${ballId})`} stroke="rgba(0,0,0,0.4)" strokeWidth={1} />
      {/* decorative band */}
      {band && (
        <>
          <Path d="M3.6 22.6 Q16 29.2 28.4 22.6" fill="none" stroke="#fff2c0" strokeOpacity={0.9} strokeWidth={1.8} />
          <Path d="M3.2 27.4 Q16 34 28.8 27.4" fill="none" stroke="#fff2c0" strokeOpacity={0.55} strokeWidth={1} />
        </>
      )}
      {/* bottom bounce light */}
      <Path d="M6.5 31 A12.5 12.5 0 0 0 25.5 31" fill="none" stroke={colors.rim} strokeOpacity={0.55} strokeWidth={1.6} />
      {/* specular highlight + secondary reflection */}
      <Ellipse cx={10.5} cy={19} rx={3.6} ry={5} fill="#ffffff" opacity={0.85} rotation={-18} originX={10.5} originY={19} />
      <Circle cx={22} cy={31} r={1.4} fill="#ffffff" opacity={0.28} />
    </Svg>
  );
}

/** Metallic gold bell: cylindrical sheen, flared rim, dark mouth, clapper. */
function Bell() {
  const id = useSvgId();
  const bodyId = `bellBody-${id}`;
  const shadeId = `bellShade-${id}`;
  const rimId = `bellRim-${id}`;
  const clapId = `clap-${id}`;
  return (
    <Svg width={BELL_W} height={BELL_H} viewBox="0 0 32 38">
      <Defs>
        <LinearGradient id={bodyId} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor="#7a4d00" />
          <Stop offset="30%" stopColor="#f7c948" />
          <Stop offset="45%" stopColor="#fff3c4" />
          <Stop offset="60%" stopColor="#f7c948" />
          <Stop offset="100%" stopColor="#7a4d00" />
        </LinearGradient>
        <LinearGradient id={shadeId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="40%" stopColor="#000000" stopOpacity={0} />
          <Stop offset="100%" stopColor="#000000" stopOpacity={0.38} />
        </LinearGradient>
        <LinearGradient id={rimId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#ffdf80" />
          <Stop offset="100%" stopColor="#8a5a00" />
        </LinearGradient>
        <RadialGradient id={clapId} cx="38%" cy="30%" r="80%">
          <Stop offset="0%" stopColor="#ffe9a8" />
          <Stop offset="55%" stopColor="#c78a06" />
          <Stop offset="100%" stopColor="#6b3d00" />
        </RadialGradient>
      </Defs>
      {/* hanging loop + cap */}
      <Circle cx={16} cy={2.6} r={2} fill="none" stroke="#8a5a00" strokeWidth={1.6} />
      <Rect x={13} y={4} width={6} height={3} rx={1.2} fill="#caa64b" stroke="rgba(0,0,0,0.3)" strokeWidth={0.5} />
      {/* body */}
      <Path
        d="M16 7 C11.5 7 10 11 10 15 C10 19.5 8 23 5 26.5 C4.6 27 5 27.8 5.6 27.8 L26.4 27.8 C27 27.8 27.4 27 27 26.5 C24 23 22 19.5 22 15 C22 11 20.5 7 16 7 Z"
        fill={`url(#${bodyId})`}
        stroke="#6b3d00"
        strokeOpacity={0.6}
        strokeWidth={0.8}
      />
      <Path
        d="M16 7 C11.5 7 10 11 10 15 C10 19.5 8 23 5 26.5 C4.6 27 5 27.8 5.6 27.8 L26.4 27.8 C27 27.8 27.4 27 27 26.5 C24 23 22 19.5 22 15 C22 11 20.5 7 16 7 Z"
        fill={`url(#${shadeId})`}
      />
      {/* sheen stripes */}
      <Ellipse cx={11.8} cy={15} rx={1.8} ry={5.5} fill="#ffffff" opacity={0.55} />
      <Ellipse cx={20.5} cy={12} rx={1} ry={2.5} fill="#ffffff" opacity={0.3} />
      {/* flared rim + dark mouth */}
      <Ellipse cx={16} cy={27.8} rx={10.6} ry={2.6} fill={`url(#${rimId})`} stroke="#5e3b00" strokeOpacity={0.8} strokeWidth={0.6} />
      <Ellipse cx={16} cy={27.8} rx={8} ry={1.8} fill="#3d2500" />
      {/* clapper */}
      <Rect x={15.4} y={28.5} width={1.2} height={2.5} fill="#6b4e12" />
      <Circle cx={16} cy={33} r={2.8} fill={`url(#${clapId})`} />
      <Circle cx={15} cy={32} r={0.7} fill="#ffffff" opacity={0.8} />
    </Svg>
  );
}

/** Soft radial glow for a fairy light. */
const GLOW = 26;
function Glow({ color }: { color: string }) {
  const id = useSvgId();
  return (
    <Svg width={GLOW} height={GLOW} viewBox="0 0 26 26">
      <Defs>
        <RadialGradient id={`glow-${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.95} />
          <Stop offset="22%" stopColor={color} stopOpacity={0.85} />
          <Stop offset="55%" stopColor={color} stopOpacity={0.28} />
          <Stop offset="100%" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={13} cy={13} r={13} fill={`url(#${`glow-${id}`})`} />
    </Svg>
  );
}

// ── animation data (module-level so it is stable across renders) ────────────
type GustStep = { to: number; ms: number };
const GUSTS: GustStep[][] = ITEMS.map(() =>
  Array.from({ length: 10 }, () => ({
    to: (Math.random() * 2 - 1) * (0.55 + Math.random() * 0.45),
    ms: 450 + Math.random() * 750,
  }))
);

const TWINKLES: GustStep[][] = LIGHT_T.map(() =>
  Array.from({ length: 4 }, () => ({
    to: 0.35 + Math.random() * 0.65,
    ms: 500 + Math.random() * 1100,
  }))
);

const SNOW = (() => {
  const rnd = mulberry32(99);
  return Array.from({ length: 18 }, () => ({
    left: 3 + rnd() * 94,
    size: 2 + rnd() * 2.4,
    dur: 4500 + rnd() * 4500,
    delay: rnd() * 4000,
    drift: 4 + rnd() * 7,
  }));
})();

function Snowflake({ left, size, dur, delay, drift }: (typeof SNOW)[number]) {
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(p, { toValue: 1, duration: dur, easing: Easing.linear, useNativeDriver: true })
    );
    const timer = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [p, dur, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: `${left}%`,
        top: 0,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#ffffff',
        opacity: p.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 0.85, 0.7, 0] }),
        transform: [
          { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [TOP_PAD + 6, WRAP_H] }) },
          {
            translateX: p.interpolate({
              inputRange: [0, 0.25, 0.5, 0.75, 1],
              outputRange: [0, drift, 0, -drift, 0],
            }),
          },
        ],
      }}
    />
  );
}

// ── main component ──────────────────────────────────────────────────────────
export default function FestiveGarland() {
  const id = useSvgId();
  const [w, setW] = useState(0);
  const swings = useRef<Animated.Value[]>(ITEMS.map(() => new Animated.Value(0)));
  const twinkles = useRef<Animated.Value[]>(LIGHT_T.map(() => new Animated.Value(0.6)));

  const garland = useMemo(() => (w > 0 ? buildGarland(w) : null), [w]);

  useEffect(() => {
    const anims: Animated.CompositeAnimation[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];

    // ornaments: pendulum gusts
    swings.current.forEach((v, i) => {
      const sway = Animated.loop(
        Animated.sequence(
          GUSTS[i].map((s) =>
            Animated.timing(v, {
              toValue: s.to,
              duration: s.ms,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            })
          )
        )
      );
      timers.push(setTimeout(() => sway.start(), i * 350));
      anims.push(sway);
    });

    // fairy lights: random twinkle
    twinkles.current.forEach((v, i) => {
      const tw = Animated.loop(
        Animated.sequence(
          TWINKLES[i].map((s) =>
            Animated.timing(v, {
              toValue: s.to,
              duration: s.ms,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: true,
            })
          )
        )
      );
      timers.push(setTimeout(() => tw.start(), i * 130));
      anims.push(tw);
    });

    return () => {
      timers.forEach(clearTimeout);
      anims.forEach((a) => a.stop());
    };
  }, []);

  const onLayout = (e: LayoutChangeEvent) => {
    const nw = Math.round(e.nativeEvent.layout.width);
    if (nw > 0 && nw !== w) setW(nw);
  };

  const berryId = `${id}-berry`;
  const coneId = `${id}-cone`;
  const ribbonId = `${id}-ribbon`;
  const tailId = `${id}-tail`;
  const knotId = `${id}-knot`;
  const pinId = `${id}-pin`;

  return (
    <View style={styles.wrap} pointerEvents="none" onLayout={onLayout}>
      {/* ───────── static garland layer ───────── */}
      {w > 0 && garland && (
        <Svg width={w} height={WRAP_H} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={berryId} cx="35%" cy="30%" r="75%">
              <Stop offset="0%" stopColor="#ff9a9a" />
              <Stop offset="35%" stopColor="#e11d2a" />
              <Stop offset="100%" stopColor="#5a0409" />
            </RadialGradient>
            <LinearGradient id={coneId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#3b2210" />
              <Stop offset="45%" stopColor="#8a5a30" />
              <Stop offset="100%" stopColor="#3b2210" />
            </LinearGradient>
            <LinearGradient id={ribbonId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#ff4d4d" />
              <Stop offset="50%" stopColor="#c8102e" />
              <Stop offset="100%" stopColor="#7a0a1c" />
            </LinearGradient>
            <LinearGradient id={tailId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#d6192f" />
              <Stop offset="100%" stopColor="#6e0818" />
            </LinearGradient>
            <RadialGradient id={knotId} cx="40%" cy="30%" r="80%">
              <Stop offset="0%" stopColor="#ff7a7a" />
              <Stop offset="60%" stopColor="#b80f26" />
              <Stop offset="100%" stopColor="#650716" />
            </RadialGradient>
            <RadialGradient id={pinId} cx="35%" cy="30%" r="80%">
              <Stop offset="0%" stopColor="#fff2c0" />
              <Stop offset="60%" stopColor={GOLD} />
              <Stop offset="100%" stopColor="#6b4e12" />
            </RadialGradient>
          </Defs>

          {/* core cord */}
          <Path d={garland.core} fill="none" stroke="#052414" strokeWidth={8} strokeLinecap="round" />
          <Path d={garland.core} fill="none" stroke="#0a3d1e" strokeWidth={5} strokeLinecap="round" />

          {/* needle layers, dark → light */}
          {garland.needles.map((l, i) => (
            <Path
              key={i}
              d={l.d}
              fill="none"
              stroke={l.color}
              strokeWidth={l.sw}
              strokeLinecap="round"
              strokeOpacity={l.opacity}
            />
          ))}

          {/* snow on top of the branches */}
          <Path d={garland.snowSmall} stroke="#eaf4ff" strokeWidth={1.6} strokeLinecap="round" opacity={0.85} />
          <Path d={garland.snowBig} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" opacity={0.95} />

          {/* pinecones */}
          {CONE_T.map((t, i) => {
            const c = curveAt(t, w);
            const cx = c.x;
            const cy = c.y + 5;
            const rot = i % 2 === 0 ? -14 : 12;
            return (
              <G key={`cone-${i}`}>
                <Ellipse cx={cx} cy={cy} rx={3.8} ry={6} fill={`url(#${coneId})`} stroke="#241206" strokeWidth={0.6} rotation={rot} originX={cx} originY={cy} />
                {[-3.2, -0.4, 2.4].map((dy, j) => (
                  <Path
                    key={j}
                    d={`M${f(cx - 3)} ${f(cy + dy)} Q${f(cx)} ${f(cy + dy + 2.4)} ${f(cx + 3)} ${f(cy + dy)}`}
                    fill="none"
                    stroke="#1d0f05"
                    strokeOpacity={0.75}
                    strokeWidth={0.8}
                    rotation={rot}
                    originX={cx}
                    originY={cy}
                  />
                ))}
                <Ellipse cx={cx - 1.4} cy={cy - 2} rx={0.9} ry={2.2} fill="#d9a36b" opacity={0.5} rotation={rot} originX={cx} originY={cy} />
              </G>
            );
          })}

          {/* holly leaves + berry clusters */}
          {BERRY_T.map((t, i) => {
            const c = curveAt(t, w);
            const baseY = c.y + 1;
            return (
              <G key={`berry-${i}`}>
                {[c.a + 2.5, c.a + 0.65, c.a - 0.9].map((ang, j) => (
                  <G key={j}>
                    <Path d={leafPath(c.x, baseY, ang, 12, 3.2)} fill={j === 1 ? '#17622f' : '#0f4d25'} stroke="#06301a" strokeWidth={0.6} />
                    <Line
                      x1={c.x}
                      y1={baseY}
                      x2={c.x + Math.cos(ang) * 11}
                      y2={baseY + Math.sin(ang) * 11}
                      stroke="#9fe0a8"
                      strokeOpacity={0.35}
                      strokeWidth={0.6}
                    />
                  </G>
                ))}
                {[
                  [-3.2, 1.2],
                  [3.0, 0.8],
                  [0, 4.6],
                ].map(([dx, dy], j) => (
                  <G key={j}>
                    <Circle cx={c.x + dx} cy={baseY + dy} r={2.6} fill={`url(#${berryId})`} stroke="#3a0307" strokeOpacity={0.5} strokeWidth={0.5} />
                    <Circle cx={c.x + dx - 0.8} cy={baseY + dy - 0.9} r={0.65} fill="#ffffff" opacity={0.85} />
                  </G>
                ))}
              </G>
            );
          })}

          {/* fairy light bulbs (the glow is an animated overlay below) */}
          {LIGHT_T.map((t, i) => {
            const c = curveAt(t, w);
            const col = LIGHT_COLORS[i % LIGHT_COLORS.length];
            return (
              <G key={`bulb-${i}`}>
                <Rect x={c.x - 1.3} y={c.y + 0.5} width={2.6} height={3} rx={0.6} fill="#1a3d24" />
                <Ellipse cx={c.x} cy={c.y + 6.2} rx={2.7} ry={3.5} fill={col} stroke="rgba(0,0,0,0.25)" strokeWidth={0.4} />
                <Circle cx={c.x - 0.9} cy={c.y + 5} r={0.8} fill="#ffffff" opacity={0.85} />
              </G>
            );
          })}

          {/* satin bow at the centre pin */}
          {(() => {
            const cx = w / 2;
            const cy = swagY(0.5) + 1;
            return (
              <G>
                {/* tails */}
                <Path d={`M${f(cx - 1)} ${f(cy + 1)} L${f(cx - 10)} ${f(cy + 19)} L${f(cx - 6)} ${f(cy + 16.5)} L${f(cx - 3.5)} ${f(cy + 21)} L${f(cx + 1.5)} ${f(cy + 3)} Z`} fill={`url(#${tailId})`} stroke="#4d0511" strokeWidth={0.5} />
                <Path d={`M${f(cx + 1)} ${f(cy + 1)} L${f(cx + 10)} ${f(cy + 19)} L${f(cx + 6)} ${f(cy + 16.5)} L${f(cx + 3.5)} ${f(cy + 21)} L${f(cx - 1.5)} ${f(cy + 3)} Z`} fill={`url(#${tailId})`} stroke="#4d0511" strokeWidth={0.5} />
                {/* loops */}
                <Path d={`M${f(cx)} ${f(cy)} C${f(cx - 6)} ${f(cy - 10)} ${f(cx - 18)} ${f(cy - 9)} ${f(cx - 16)} ${f(cy + 1)} C${f(cx - 15)} ${f(cy + 9)} ${f(cx - 6)} ${f(cy + 7)} ${f(cx)} ${f(cy)}Z`} fill={`url(#${ribbonId})`} stroke="#5a0715" strokeWidth={0.6} />
                <Path d={`M${f(cx)} ${f(cy)} C${f(cx + 6)} ${f(cy - 10)} ${f(cx + 18)} ${f(cy - 9)} ${f(cx + 16)} ${f(cy + 1)} C${f(cx + 15)} ${f(cy + 9)} ${f(cx + 6)} ${f(cy + 7)} ${f(cx)} ${f(cy)}Z`} fill={`url(#${ribbonId})`} stroke="#5a0715" strokeWidth={0.6} />
                {/* satin highlights */}
                <Path d={`M${f(cx - 4)} ${f(cy - 3)} C${f(cx - 8)} ${f(cy - 7)} ${f(cx - 13)} ${f(cy - 6)} ${f(cx - 13)} ${f(cy - 1)}`} fill="none" stroke="#ffffff" strokeOpacity={0.4} strokeWidth={1} strokeLinecap="round" />
                <Path d={`M${f(cx + 4)} ${f(cy - 3)} C${f(cx + 8)} ${f(cy - 7)} ${f(cx + 13)} ${f(cy - 6)} ${f(cx + 13)} ${f(cy - 1)}`} fill="none" stroke="#ffffff" strokeOpacity={0.4} strokeWidth={1} strokeLinecap="round" />
                {/* knot */}
                <Rect x={cx - 3.4} y={cy - 4} width={6.8} height={8} rx={2.4} fill={`url(#${knotId})`} stroke="#4d0511" strokeWidth={0.5} />
                <Ellipse cx={cx - 1} cy={cy - 1.6} rx={1} ry={1.8} fill="#ffffff" opacity={0.45} />
              </G>
            );
          })()}

          {/* gold pins at the ends */}
          <Circle cx={3} cy={swagY(0) + 1} r={3.4} fill={`url(#${pinId})`} stroke="#5e3b00" strokeWidth={0.5} />
          <Circle cx={w - 3} cy={swagY(1) + 1} r={3.4} fill={`url(#${pinId})`} stroke="#5e3b00" strokeWidth={0.5} />
        </Svg>
      )}

      {/* ───────── twinkling glows ───────── */}
      {w > 0 &&
        LIGHT_T.map((t, i) => (
          <Animated.View
            key={`glow-${i}`}
            style={{
              position: 'absolute',
              left: `${t * 100}%`,
              top: swagY(t) + 6.2 - GLOW / 2,
              marginLeft: -GLOW / 2,
              width: GLOW,
              height: GLOW,
              opacity: twinkles.current[i],
            }}
          >
            <Glow color={LIGHT_COLORS[i % LIGHT_COLORS.length]} />
          </Animated.View>
        ))}

      {/* ───────── swinging ornaments ───────── */}
      {ITEMS.map((item, i) => {
        const swing = swings.current[i];
        const amp = item.kind === 'bell' ? 1.3 : 1;
        const ornH = item.kind === 'bell' ? BELL_H : BALL_H;
        // Pendulum pivot at the hang point: RN transforms compose
        // leftmost-outermost, so this applies +H/2 first, rotates about the
        // view center, then shifts back — pinning the thread's top end.
        const pivotH = THREADS[i] + ornH;
        return (
          <View
            key={i}
            style={[styles.hanger, { left: `${HANG_T[i] * 100}%`, top: swagY(HANG_T[i]) }]}
          >
            <Animated.View
              style={[
                styles.ornament,
                {
                  transform: [
                    { translateY: -pivotH / 2 },
                    {
                      rotate: swing.interpolate({
                        inputRange: [-1, 1],
                        outputRange: [`${-20 * amp}deg`, `${20 * amp}deg`],
                      }),
                    },
                    { translateY: pivotH / 2 },
                  ],
                },
              ]}
            >
              <View style={[styles.thread, { height: THREADS[i] }]} />
              {item.kind === 'bell' ? <Bell /> : <Bauble colors={item.colors} band={item.band} />}
            </Animated.View>
          </View>
        );
      })}

      {/* ───────── gentle falling snow ───────── */}
      {SNOW.map((s, i) => (
        <Snowflake key={i} {...s} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    height: WRAP_H,
    marginBottom: 8,
  },
  hanger: {
    position: 'absolute',
    width: 72,
    marginLeft: -36,
    alignItems: 'center',
  },
  ornament: {
    alignItems: 'center',
  },
  thread: {
    width: 1.5,
    backgroundColor: GOLD,
    opacity: 0.9,
  },
});