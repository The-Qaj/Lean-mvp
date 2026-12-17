import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Line, Path, Stop } from 'react-native-svg';
import { useTheme } from './ThemeProvider';

const abs = StyleSheet.absoluteFill;
export type Frame = { x: number; y: number; unit: number };

export function useAmbientMotion(enabled: boolean) {
  const { motion } = useTheme();
  const [reduce, setReduce] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduce(value);
      })
      .catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    const state = AppState.addEventListener('change', (next) => setActive(next === 'active'));
    return () => {
      live = false;
      motion?.remove();
      state?.remove();
    };
  }, [enabled]);
  return motion && enabled && active && !reduce;
}

// Animate small transform layers only. Never rebuild SVG paths on a frame tick.
export function useCycle(run: boolean, duration: number) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!run) {
      value.setValue(0);
      return;
    }
    const cycle = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        // On web Animated.loop must restart the timing on the JS thread.
        useNativeDriver: Platform.OS !== 'web',
        isInteraction: false,
      }),
    );
    cycle.start();
    return () => cycle.stop();
  }, [run, duration, value]);
  return value;
}

function square({ x, y, unit }: Frame, diameter: number) {
  const size = unit * diameter;
  return {
    position: 'absolute' as const,
    left: x - size / 2,
    top: y - size / 2,
    width: size,
    height: size,
  };
}

export function Orbits({
  frame,
  run,
  entry,
}: {
  frame: Frame;
  run: boolean;
  entry: Animated.Value;
}) {
  const {
    scene: { sun, clouds, light },
  } = useTheme();
  const clock = useCycle(run, 108000);
  const rotate = (turns: number) =>
    clock.interpolate({ inputRange: [0, 1], outputRange: ['0deg', turns * 360 + 'deg'] });
  return (
    <Animated.View
      style={[
        square(frame, 760),
        {
          transform: [
            { scale: entry.interpolate({ inputRange: [0, 1], outputRange: [1, 3.1] }) },
            { rotate: entry.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '218deg'] }) },
          ],
        },
      ]}
    >
      <Animated.View testID="clock-ring" style={[abs, { transform: [{ rotate: rotate(2) }] }]}>
        <Svg width="100%" height="100%" viewBox="-380 -380 760 760">
          <G stroke={sun} fill="none">
            <Circle r="144" opacity=".66" />
            <Circle r="210" opacity=".51" />
            <Circle r="229" opacity=".33" />
            {Array.from({ length: 120 }, (_, i) => (
              <Line
                key={i}
                x1={0}
                x2={0}
                y1={-210}
                y2={i % 10 === 0 ? -229 : i % 5 === 0 ? -222 : -216}
                strokeWidth={i % 10 === 0 ? 2 : 1.2}
                opacity=".82"
                transform={`rotate(${i * 3})`}
              />
            ))}
          </G>
          <Circle cx="-197" cy="-73" r="7" fill={sun} />
          <Circle cy="-229" r="4" fill={sun} />
          <Circle cx="144" r="4" fill={light[0]} />
          <Circle cx="149" cy="148" r="6" fill={sun} />
        </Svg>
      </Animated.View>
      <Animated.View testID="orbit" style={[abs, { transform: [{ rotate: rotate(-1) }] }]}>
        <Svg width="100%" height="100%" viewBox="-380 -380 760 760">
          <G transform="rotate(-21)">
            <Ellipse rx="355" ry="85" stroke={sun} fill="none" opacity=".8" />
            <Circle cx="251" cy="-60" r="10" fill={clouds} />
            <Circle cx="251" cy="-60" r="16" stroke={sun} fill="none" opacity=".6" />
            <Circle cx="-307" cy="42.7" r="4.5" fill={sun} />
          </G>
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

// Waterline is the pivot. Two expanding wakes follow alternating dips of the hull.
export function Sailboat({ frame, run }: { frame: Frame; run: boolean }) {
  const {
    scene: { sun, forest },
  } = useTheme();
  const tide = useCycle(run, 4600);
  const eased = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
  const bob = tide.interpolate({
    inputRange: eased,
    outputRange: [0, -2.8, -4, -2.8, 0, 2.8, 4, 2.8, 0].map((n) => n * frame.unit),
  });
  const roll = tide.interpolate({
    inputRange: eased,
    outputRange: [
      '4deg',
      '2.8deg',
      '0deg',
      '-2.8deg',
      '-4deg',
      '-2.8deg',
      '0deg',
      '2.8deg',
      '4deg',
    ],
  });
  return (
    <View style={square(frame, 220)}>
      <Svg width="100%" height="100%" viewBox="-110 -110 220 220" style={abs}>
        <Path
          fill={forest[1]}
          opacity=".52"
          d="M-25 7h52l-6 2h-49ZM-14 12h33l-4 3h-27ZM-6 19H9L6 21H-9Z"
        />
      </Svg>
      {[0, 0.5].map((start) => {
        const pulse = tide.interpolate({
          inputRange: [start, start + 0.5],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        });
        return (
          <Animated.View
            key={start}
            testID={'ripple-' + start}
            style={[
              abs,
              {
                opacity: pulse.interpolate({
                  inputRange: [0, 0.16, 0.56, 1],
                  outputRange: [0, 0.86, 0.54, 0],
                }),
                transform: [
                  { translateY: Animated.multiply(pulse, 8 * frame.unit) },
                  { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.34, 1] }) },
                ],
              },
            ]}
          >
            <Svg width="100%" height="100%" viewBox="-110 -110 220 220">
              <Path
                d="M-47 -5C-109 -4 -112 5 -51 9L-22 10M48 -6C120 -1 90 8 24 11"
                stroke={sun}
                strokeWidth={2.2}
                fill="none"
                strokeLinecap="round"
              />
              <Path
                d="M-65 12Q-44 17 -8 16M50 14Q67 13 73 10"
                stroke={sun}
                opacity=".64"
                strokeWidth="1.7"
                fill="none"
              />
            </Svg>
          </Animated.View>
        );
      })}
      <Animated.View
        testID="sailboat"
        style={[abs, { transform: [{ translateY: bob }, { rotate: roll }] }]}
      >
        <Svg width="100%" height="100%" viewBox="-110 -110 220 220">
          <Path fill={forest[1]} d="M-34 -6L35 -8 22 0H-26Z M2 -64L3 -10H-33Z M6 -50L7 -11H30Z" />
          <Path d="M-32 -11L2 -64M-33 -6L34 -8" stroke={sun} opacity=".65" strokeWidth="1.2" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const paths = [
  { x: 0.29, y: 0.13, start: 0.09, travel: 0.19 },
  { x: 0.88, y: 0.25, start: 0.54, travel: 0.2 },
];

export function Meteors({ width, height, run }: { width: number; height: number; run: boolean }) {
  const clock = useCycle(run, 17600);
  const {
    scene: { sun },
  } = useTheme();
  if (!run) return null;
  const length = Math.min(width * 0.19, height * 0.23);
  return (
    <>
      {paths.map(({ x, y, start, travel }, i) => {
        const t = clock.interpolate({
          inputRange: [start, start + 0.061],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        });
        return (
          <Animated.View
            key={i}
            testID={'meteor-' + i}
            style={{
              position: 'absolute',
              top: y * height,
              left: x * width,
              width: length,
              height: 16,
              opacity: t.interpolate({
                inputRange: [0, 0.15, 0.65, 1],
                outputRange: [0, 1, 0.86, 0],
              }),
              transform: [
                { translateX: Animated.multiply(t, -width * travel) },
                { translateY: Animated.multiply(t, width * travel * 0.56) },
                { rotate: '-29deg' },
              ],
            }}
          >
            <Svg width="100%" height="100%" viewBox="0 0 152 16" preserveAspectRatio="none">
              <Defs>
                <LinearGradient id={'trail' + i}>
                  <Stop stopColor="#ffffff" />
                  <Stop offset="1" stopColor={sun} stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Path d="M7 6.3L152 8 7 9.7Z" fill={'url(#trail' + i + ')'} />
              <Circle cx={7} cy={8} r={6} fill={sun} opacity=".27" />
              <Circle cx={7} cy={8} r={2.8} fill="white" />
            </Svg>
          </Animated.View>
        );
      })}
    </>
  );
}
