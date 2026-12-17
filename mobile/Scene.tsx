import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { Meteors, Orbits, Sailboat, useAmbientMotion } from './SceneMotion';
import { useTheme } from './ThemeProvider';
const abs = StyleSheet.absoluteFill;
const noise = (i: number) => (((Math.sin(i * 523.212 + 102) * 4463.52) % 1) + 1) % 1;
const repeat = (n: number, draw: (n: number) => React.ReactNode) =>
  Array.from({ length: n }, (_, i) => draw(i));

export function Mark({ color = 'white', size = 37 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 42 42">
      <G stroke={color} fill="none" strokeWidth={4.6} strokeLinecap="round">
        <Path d="M37 18A16.5 16.5 0 1 1 24 5" />
        <Path d="M27 27a8.6 8.6 0 1 1-10-14" />
        <Path d="M21 21L36 6" />
      </G>
    </Svg>
  );
}

function Forest({
  start,
  end,
  y,
  slope,
  h,
  color,
  count,
}: {
  start: number;
  end: number;
  y: number;
  slope: number;
  h: number;
  color: string;
  count: number;
}) {
  return (
    <G fill={color}>
      <Path
        d={`M${start} ${y - h * 0.14} L${end} ${y + slope - h * 0.035} Q${start + (end - start) * 0.72} ${y + slope + 13} ${start} ${y + slope + 32}Z`}
      />
      {repeat(count, (i) => {
        const t = i / count,
          scale = (h * (0.24 + 0.85 * noise(i)) * (1 - 0.65 * t)) / 100;
        return (
          <Path
            key={i}
            transform={`translate(${start + t * (end - start)},${y + slope * t}) scale(${scale})`}
            d="M0 -100L-5 -78L-2 -81L-10 -64L-5 -66L-14 -47L-9 -50L-18 -29L-12 -32L-23 -7L-3 -12L-2 2H2L3 -12L21 -8L14 -19L17 -19L10 -35L16 -32L8 -52L12 -49L5 -68L9 -65L3 -83L5 -80Z"
          />
        );
      })}
    </G>
  );
}

// All layers use the same virtual horizon. Only their transforms change during entry.
export const Scene = React.memo(function Scene({
  moving = false,
  wide = false,
}: {
  moving?: boolean;
  wide?: boolean;
}) {
  const [{ width, height }, measure] = React.useState({ width: 0, height: 0 });
  const run = useAmbientMotion(!moving);
  // Frame the lake beside the form on desktops, above and below it on phones.
  const portrait = !wide && !moving;
  const world = wide ? 1500 : 800;
  const left = wide ? Math.min(165, Math.max(100, 370 - width * 0.22)) : 0;
  const span = world - left;
  const crown = Math.max(44, Math.min(height * 0.14, (height - (height < 740 ? 400 : 476)) * 0.26));
  const unit = Math.min(width / span, portrait ? crown / 255 : height / 820);
  const sunFrame = {
    x: (width * (400 - left)) / span,
    y: portrait ? crown : (height * 447) / 940,
    unit,
  };
  const waterline = portrait ? (height < 740 ? 855 : 833) : 710;
  const boatFrame = {
    x: (width * ((moving ? 465 : 390) - left)) / span,
    y: (height * waterline) / 940,
    unit: Math.min(width / span, height / 680) * 1.13,
  };
  const { scene } = useTheme();
  const { sun, sky, light, glow, clouds, water, ridges, forest } = scene;
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!moving) return;
    const run = Animated.timing(phase, {
      toValue: 1,
      duration: 1850,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [moving, phase]);
  const zoom = (to: number) => phase.interpolate({ inputRange: [0, 1], outputRange: [1, to] });
  const box = {
    width: '100%',
    height: '100%',
    viewBox: left + ' 0 ' + span + ' 940',
    preserveAspectRatio: 'none',
  } as const;
  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        measure({ width, height });
      }}
      style={[abs, { overflow: 'hidden', backgroundColor: sky[0] }]}
      pointerEvents="none"
    >
      <Svg {...box} style={abs}>
        <Defs>
          <LinearGradient id="sky" x2="0" y2="100%">
            <Stop stopColor={sky[0]} />
            <Stop offset=".23" stopColor={sky[1]} />
            <Stop offset=".407" stopColor={sky[2]} />
            <Stop offset=".53" stopColor={sky[3]} />
            <Stop offset=".66" stopColor={sky[4]} />
            <Stop offset="1" stopColor={sky[5]} />
          </LinearGradient>
          <RadialGradient id="halo">
            <Stop stopColor={light[0]} />
            <Stop offset=".45" stopColor={glow} stopOpacity=".72" />
            <Stop offset="1" stopColor={glow} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width={world} height="940" fill="url(#sky)" />
        {repeat(wide ? 260 : 135, (i) => (
          <Circle
            key={i}
            cx={noise(i) * world}
            cy={noise(1230 + i) * 468}
            r={noise(315 + i) * 1.5 + 0.4}
            fill={sun}
            opacity={noise(111 + i) * 0.76 + 0.2}
          />
        ))}
        <Rect
          x="55"
          y={portrait ? -40 : 102}
          width="690"
          height={portrait ? 344 : 690}
          opacity={portrait ? 0.64 : 1}
          fill="url(#halo)"
        />
        <G fill={sun}>
          {[
            [130, 314, 7],
            [607, 189, 6],
            [695, 389, 9],
            [282, 156, 4],
            [479, 99, 5],
            [80, 166, 4],
            [301, 301, 7],
            [536, 277, 5],
            [1122, 184, 6],
            [1382, 241, 5],
            [1250, 330, 9],
            [1040, 97, 4],
          ].map(([x, y, r]) => (
            <Path
              key={x}
              transform={`translate(${x} ${y}) scale(${r / 10})`}
              d="M0 -12 Q1 0 9 0 Q1 1 0 12 Q-1 1 -9 0 Q-1 0 0 -12"
            />
          ))}
        </G>
        <G fill={clouds} opacity=".65">
          <Path d="M0 400L82 405L132 415L207 418L233 425H0ZM0 440H198L271 445H0Z" />
          <Path d="M1052 384L902 369L812 371L744 380L707 389L657 393L626 401H1194ZM944 427L713 434L566 442H1100Z" />
        </G>
      </Svg>
      <Meteors width={width} height={height} run={run} />
      <View
        style={{
          position: 'absolute',
          width: 254 * unit,
          height: 254 * unit,
          left: sunFrame.x - 127 * unit,
          top: sunFrame.y - 127 * unit,
        }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 254 254">
          <Defs>
            <LinearGradient id="sunDisk" x2="0" y2="100%">
              <Stop stopColor={light[0]} />
              <Stop offset=".9" stopColor={light[1]} />
            </LinearGradient>
          </Defs>
          <Circle cx="127" cy="127" r="127" fill="url(#sunDisk)" />
        </Svg>
      </View>
      <Orbits frame={sunFrame} run={run} entry={phase} />
      <Animated.View
        style={[
          abs,
          {
            transform: [
              { scale: zoom(1.7) },
              { translateY: phase.interpolate({ inputRange: [0, 1], outputRange: [0, 100] }) },
            ],
          },
        ]}
      >
        <Svg {...box}>
          <Defs>
            <LinearGradient id="water" x2="0" y2="100%">
              <Stop stopColor={water[0]} />
              <Stop offset=".19" stopColor={water[1]} />
              <Stop offset=".47" stopColor={water[2]} />
              <Stop offset="1" stopColor={water[3]} />
            </LinearGradient>
          </Defs>
          <Path
            fill={ridges[0]}
            d="M0 453L124 445L227 483L281 460L360 524L395 513L435 537L510 476L550 482L657 420L800 411L864 435L931 414L1022 486L1148 455L1193 485L1370 364L1500 447V610H0Z"
          />
          <Path
            fill={ridges[1]}
            d="M0 400L46 436L85 427L123 453L163 465L225 512L272 503L390 580L466 556L507 519L537 518L627 450L695 465L778 397L800 421L855 470L916 442L1050 513L1110 490L1205 526L1334 460L1390 471L1500 412V620H0Z"
          />
          <Path
            fill={ridges[2]}
            d="M0 459L88 453L134 482L175 491L245 549L295 558L373 601H404L547 551L640 491L697 484L735 455L800 466L852 513L947 476L1080 555L1236 584L1360 519L1433 531L1500 498V640H0Z"
          />
          <Rect y="606" width={world} height="334" fill="url(#water)" />
          {repeat(130, (i) => (
            <Rect
              key={i}
              x={noise(i) * world}
              y={606 + noise(i + 567) * 318}
              width={noise(i + 599) * 105}
              height={noise(i + 435) * 3 + 1}
              fill={i % 2 ? clouds : ridges[3]}
              opacity=".23"
            />
          ))}
          {repeat(portrait ? 78 : 60, (i) => (
            <Rect
              key={i}
              x={385 + (noise(i) - 0.5) * (164 - i * 1.6)}
              y={607 + i * 3.4}
              width={noise(201 + i) * 64 + 3}
              height={noise(i + 123) * 3 + 1}
              rx="2"
              fill={sun}
              opacity={0.96 - i * 0.014}
            />
          ))}
          <Path
            fill={ridges[3]}
            d="M0 446L84 505L221 570L339 617L0 623ZM800 427L741 472L702 484L538 586L463 615L845 625L1080 634L975 584L845 476ZM1500 516L1395 527L1242 615L1500 633Z"
          />
        </Svg>
        <Sailboat frame={boatFrame} run={run} />
      </Animated.View>
      <Animated.View style={[abs, { transform: [{ scale: zoom(2.9) }] }]}>
        <Svg {...box}>
          <Forest start={0} end={305} y={528} slope={105} h={82} count={91} color={forest[0]} />
          {wide && (
            <Forest
              start={800}
              end={1090}
              y={510}
              slope={127}
              h={94}
              count={84}
              color={forest[0]}
            />
          )}
          <Forest start={800} end={525} y={510} slope={127} h={94} count={88} color={forest[0]} />
          <Forest start={0} end={251} y={627} slope={73} h={184} count={52} color={forest[1]} />
          {wide && (
            <Forest
              start={800}
              end={1140}
              y={593}
              slope={100}
              h={182}
              count={72}
              color={forest[1]}
            />
          )}
          <Forest start={800} end={596} y={593} slope={100} h={182} count={49} color={forest[1]} />
          <Forest start={0} end={324} y={717} slope={154} h={258} count={37} color={forest[2]} />
          {wide && (
            <>
              <Forest
                start={800}
                end={1210}
                y={688}
                slope={148}
                h={231}
                count={67}
                color={forest[2]}
              />
              <Forest
                start={1505}
                end={1200}
                y={595}
                slope={100}
                h={185}
                count={70}
                color={forest[1]}
              />
              <Forest
                start={1510}
                end={1110}
                y={703}
                slope={164}
                h={290}
                count={83}
                color={forest[2]}
              />
            </>
          )}
          <Forest start={800} end={514} y={688} slope={148} h={231} count={39} color={forest[2]} />
          <Path
            fill={forest[2]}
            d="M0 758L318 861L451 885L519 833L800 747L1200 825L1360 788L1500 720V940H0Z"
          />
        </Svg>
      </Animated.View>
    </View>
  );
});
