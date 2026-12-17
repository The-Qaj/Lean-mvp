import React from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useAmbientMotion, useCycle } from './SceneMotion';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useTheme } from './ThemeProvider';

const waves = [
  { path: 'M0 395 C440 872 976 688 1440 192V940H0Z', duration: 22000, drift: 1 },
  { path: 'M0 724 C533 449 860 994 1440 388V940H0Z', duration: 16000, drift: -1 },
  { path: 'M0 525 C350 511 754 996 1440 663V940H0Z', duration: 26000, drift: -1 },
  { path: 'M0 847 C540 998 952 436 1440 578V940H0Z', duration: 19000, drift: 1 },
];

// Sample one complete turn so the native driver can interpolate without JS frame callbacks.
const turn = Array.from({ length: 33 }, (_, i) => i / 32);
function oscillate(clock: Animated.Value, phase: number, amplitude: number, center = 0) {
  return clock.interpolate({
    inputRange: turn,
    outputRange: turn.map((t) => center + amplitude * Math.sin(2 * Math.PI * ((t % 1) + phase))),
  });
}

function Wave({ index, run }: { index: number; run: boolean }) {
  const { scene, dark } = useTheme();
  const { width, height } = useWindowDimensions();
  const { path, duration, drift } = waves[index];
  const clock = useCycle(run, duration);
  const phase = index * 0.29;
  const foam = index % 2 === 1;
  const fill = 'water-layer-' + index;
  const edge = 'water-edge-' + index;
  return (
    <Animated.View
      testID={'sky-wave-' + index}
      style={{
        // Keep every edge outside the viewport throughout the loop.
        position: 'absolute',
        left: '-7%',
        right: '-7%',
        top: '-5%',
        bottom: '-7%',
        opacity: oscillate(clock, phase + 0.38, 0.16, 0.84),
        transform: [
          { translateX: oscillate(clock, phase, width * 0.055 * drift) },
          { translateY: oscillate(clock, phase + 0.25, height * 0.038) },
          { scaleY: oscillate(clock, phase + 0.5, 0.045, 1) },
        ],
      }}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={width < height ? '300 0 840 940' : '0 0 1440 940'}
        preserveAspectRatio="none"
      >
        <Defs>
          {!foam && (
            <LinearGradient id={fill} x1="0%" y1="0%" x2="16%" y2="98%">
              <Stop stopColor={scene.sun} stopOpacity={dark ? 0.19 : 0.52} />
              <Stop offset=".48" stopColor={scene.sky[3]} stopOpacity={dark ? 0.11 : 0.22} />
              <Stop offset="1" stopColor={scene.sky[1]} stopOpacity={dark ? 0.55 : 0.33} />
            </LinearGradient>
          )}
          <LinearGradient id={edge} x2="60%" y2="100%">
            <Stop stopColor="#ffffff" stopOpacity={dark ? 0.29 : 0.82} />
            <Stop offset=".65" stopColor="#ffffff" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Path d={path} fill={'url(#' + (foam ? edge : fill) + ')'} stroke={'url(#' + edge + ')'} />
      </Svg>
    </Animated.View>
  );
}

// Positions are relative to the visible area, independent of the landscape crop.
const stars = [
  [5, 11, 6],
  [22, 9, 4],
  [25, 43, 6],
  [82, 31, 5],
  [92, 22, 8],
  [78, 80, 5],
  [13, 73, 7],
  [95, 61, 4],
  [37, 62, 5],
  [66, 76, 6],
  [58, 11, 4],
  [86, 88, 4],
];

function Stars({ run }: { run: boolean }) {
  const { scene } = useTheme();
  const { width } = useWindowDimensions();
  const slow = useCycle(run, 6300);
  const fast = useCycle(run, 4400);
  return (
    <>
      {stars.map(([x, y, r], i) => {
        const clock = i % 2 ? slow : fast;
        const phase = (i * 0.382) % 1;
        const size = r * 4;
        // Leave a few points of light visible alongside full-width cards on phones.
        const left = width < 700 && i < 6 ? (i % 2 ? width - 8 : 8) : (width * x) / 100;
        return (
          <Animated.View
            key={i}
            testID={'sky-star-' + i}
            style={{
              position: 'absolute',
              left: left - size / 2,
              top: (y + '%') as `${number}%`,
              marginTop: -size / 2,
              width: size,
              height: size,
              opacity: oscillate(clock, phase, 0.39, 0.61),
              transform: [{ scale: oscillate(clock, phase, 0.27, 0.93) }],
            }}
          >
            <Svg width="100%" height="100%" viewBox="-20 -20 40 40">
              <Circle r="13" fill={scene.sun} opacity=".09" />
              <Path d="M0 -12 Q1 0 9 0 Q1 1 0 12 Q-1 1 -9 0 Q-1 0 0 -12" fill={scene.sun} />
              <Circle r="1.8" fill="#ffffff" />
            </Svg>
          </Animated.View>
        );
      })}
    </>
  );
}
export const Sky = React.memo(function Sky() {
  const { scene, dark, paper, tint, accent, calm } = useTheme();
  const run = useAmbientMotion(true);
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { overflow: 'hidden', opacity: calm ? (dark ? 0.43 : 0.4) : 1 },
      ]}
      pointerEvents="none"
    >
      <Svg
        width="100%"
        height="100%"
        style={StyleSheet.absoluteFill}
        viewBox="0 0 1440 940"
        preserveAspectRatio="xMidYMid slice"
      >
        <Defs>
          <LinearGradient id="air" x2="25%" y2="100%">
            <Stop stopColor={paper} />
            <Stop offset=".54" stopColor={tint} />
            <Stop offset="1" stopColor={paper} />
          </LinearGradient>
          <RadialGradient id="dawn" cx="11%" cy="36%" rx="56%" ry="55%">
            <Stop stopColor={scene.light[1]} stopOpacity={dark ? 0.32 : 0.84} />
            <Stop offset=".47" stopColor={scene.sky[3]} stopOpacity={dark ? 0.48 : 0.45} />
            <Stop offset="1" stopColor={scene.sky[2]} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="dusk" cx="94%" cy="75%" rx="69%" ry="74%">
            <Stop stopColor={scene.sky[2]} stopOpacity={dark ? 0.66 : 0.43} />
            <Stop offset=".62" stopColor={accent} stopOpacity={dark ? 0.16 : 0.26} />
            <Stop offset="1" stopColor={accent} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="crest" x2="60%" y2="100%">
            <Stop stopColor="#ffffff" stopOpacity={dark ? 0.25 : 0.76} />
            <Stop offset=".65" stopColor="#ffffff" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        {['air', 'dawn', 'dusk'].map((name) => (
          <Rect key={name} width={1440} height={940} fill={'url(#' + name + ')'} />
        ))}
        <Circle cx={205} cy={342} r={116} fill="url(#crest)" />
        <Circle cx={205} cy={342} r={138} stroke={scene.sun} opacity=".58" fill="none" />
        <Ellipse
          cx={205}
          cy={342}
          rx={324}
          ry={62}
          rotation={-23}
          origin="205,342"
          stroke={scene.sun}
          opacity=".74"
          fill="none"
        />
        <Circle cx={306} cy={238} r={8} fill={scene.sun} />
        <Circle cx={306} cy={238} r={14} stroke={scene.sun} opacity=".64" fill="none" />
      </Svg>
      {waves.map((wave, index) => (
        <Wave key={wave.path} index={index} run={run} />
      ))}
      <Stars run={run} />
    </View>
  );
});
