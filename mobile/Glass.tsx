import React from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from './ThemeProvider';

const abs = StyleSheet.absoluteFill;

type Target = React.RefObject<View | null>;
export const GlassTarget = React.createContext<Target | undefined>(undefined);

function Frost({ overScene = false }: { overScene?: boolean }) {
  const target = React.useContext(GlassTarget);
  const { dark } = useTheme();
  return (
    <BlurView
      style={abs}
      intensity={Platform.OS === 'web' ? 90 : 62}
      tint={overScene || dark ? 'systemUltraThinMaterialDark' : 'default'}
      {...(Platform.OS === 'android'
        ? { blurTarget: target, blurMethod: 'dimezisBlurViewSdk31Plus' as const }
        : {})}
    />
  );
}

// Only frost the controls, keeping the landscape visible between them.
export function SceneFrost() {
  const { scene } = useTheme();
  return (
    <View style={abs} pointerEvents="none">
      <Frost overScene />
      <View style={[abs, { backgroundColor: scene.sky[0] + '73' }]} />
    </View>
  );
}

export function Glass({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { dark, surface, scene } = useTheme();
  const id = 'pane' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const radius = style?.borderRadius ?? 24;
  const edge = dark ? '#ffffff35' : '#ffffffae';
  return (
    <View
      style={[
        {
          padding: 20,
          gap: 15,
          borderRadius: radius,
          boxShadow: [
            { offsetX: 0, offsetY: 5, blurRadius: 15, color: dark ? '#05031532' : '#25144512' },
          ],
        },
        style,
      ]}
    >
      <View pointerEvents="none" style={[abs, { overflow: 'hidden', borderRadius: radius }]}>
        <Frost />
        <Svg width="100%" height="100%" style={abs}>
          <Defs>
            <LinearGradient id={id} x2="96%" y2="82%">
              <Stop stopColor={surface} stopOpacity={dark ? 0.84 : 0.9} />
              <Stop offset=".42" stopColor={surface} stopOpacity={dark ? 0.57 : 0.48} />
              <Stop offset=".78" stopColor={surface} stopOpacity={dark ? 0.65 : 0.64} />
              <Stop offset="1" stopColor={scene.clouds} stopOpacity={dark ? 0.08 : 0.13} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={'url(#' + id + ')'} />
        </Svg>
        <View
          style={[
            abs,
            {
              borderRadius: radius,
              borderWidth: 1,
              borderColor: edge,
              borderTopColor: dark ? '#ffffff66' : '#ffffff',
              borderLeftColor: dark ? '#ffffff45' : '#ffffffde',
              boxShadow: [
                { inset: true, offsetX: 0, offsetY: 1, blurRadius: 3, color: edge },
                {
                  inset: true,
                  offsetX: -2,
                  offsetY: -3,
                  blurRadius: 12,
                  color: dark ? '#ffffff10' : '#ffffff55',
                },
              ],
            },
          ]}
        />
      </View>
      {children}
    </View>
  );
}
