import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, ChevronRight, Palette, X } from 'lucide-react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { themes, themeIds, ThemeId } from './themes';
import { useTheme } from './ThemeProvider';
import { center, row, Txt } from './ui';

function Preview({ id }: { id: ThemeId }) {
  const { scene } = themes[id];
  return (
    <Svg width="100%" height={76} viewBox="0 0 160 80" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id={'preview-' + id} x2="0" y2="100%">
          <Stop stopColor={scene.sky[1]} />
          <Stop offset=".54" stopColor={scene.sky[3]} />
          <Stop offset=".78" stopColor={scene.water[0]} />
          <Stop offset="1" stopColor={scene.water[2]} />
        </LinearGradient>
      </Defs>
      <Rect width={160} height={80} fill={'url(#preview-' + id + ')'} />
      <Circle cx={80} cy={43} r={20} fill={scene.light[0]} />
      <Circle cx={80} cy={43} r={25} fill="none" stroke={scene.sun} opacity={0.65} />
      <Path d="M0 26L23 35 40 31 79 60H0ZM160 24L142 41 130 36 83 60H160Z" fill={scene.ridges[1]} />
      <Path d="M0 29L72 63 0 65ZM160 23L95 62 160 66Z" fill={scene.ridges[3]} />
      <Path d="M0 39L60 71 0 78ZM160 41L105 70 160 78Z" fill={scene.forest[1]} />
      <Path d="M67 64H94M75 68H88M70 73H82" stroke={scene.sun} strokeWidth={1.4} />
    </Svg>
  );
}

export function ThemePicker({ variant }: { variant: 'hero' | 'icon' | 'profile' }) {
  const [open, show] = useState(false);
  const { id, select, name, surface, ink, muted, accent, onAccent, line, tint, storageError } =
    useTheme();
  const hero = variant === 'hero';
  const profile = variant === 'profile';
  const dismiss = () => show(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Тема оформления, ' + name}
        aria-expanded={open}
        onPress={() => show(true)}
        style={({ pressed }) => [
          row,
          center,
          {
            minHeight: 44,
            minWidth: 44,
            borderRadius: 22,
            gap: 8,
            opacity: pressed ? 0.75 : 1,
            paddingHorizontal: hero ? 15 : profile ? 18 : 0,
            backgroundColor: hero ? '#0c102c88' : profile ? 'transparent' : tint,
            borderWidth: hero ? 1 : 0,
            borderColor: hero ? '#ffffff66' : line,
          },
          profile && { paddingVertical: 16 },
        ]}
      >
        <Palette size={20} color={hero ? 'white' : accent} />
        {hero && (
          <Txt color="white" bold size={14}>
            Темы
          </Txt>
        )}
        {profile && (
          <>
            <Txt bold style={{ flex: 1 }}>
              Тема оформления
            </Txt>
            <Txt size={14} color={muted}>
              {name}
            </Txt>
            <ChevronRight size={18} color={muted} />
          </>
        )}
      </Pressable>
      {open && (
        <Modal transparent visible animationType="fade" onRequestClose={dismiss}>
          <View style={[center, { flex: 1, paddingHorizontal: 16, paddingVertical: 32 }]}>
            <Pressable
              accessible={false}
              style={[StyleSheet.absoluteFill, { backgroundColor: '#070a20a1' }]}
              onPress={dismiss}
            />
            <View
              accessibilityViewIsModal
              style={{
                width: '100%',
                maxWidth: 408,
                maxHeight: '100%',
                borderRadius: 26,
                backgroundColor: surface,
                overflow: 'hidden',
              }}
            >
              <ScrollView
                contentContainerStyle={{ padding: 18, gap: 16 }}
                keyboardShouldPersistTaps="handled"
              >
                <View style={row}>
                  <Txt size={21} bold style={{ flex: 1 }}>
                    Тема оформления
                  </Txt>
                  <Pressable
                    accessibilityLabel="Закрыть"
                    accessibilityRole="button"
                    onPress={dismiss}
                    style={[
                      center,
                      { width: 40, height: 40, backgroundColor: tint, borderRadius: 20 },
                    ]}
                  >
                    <X size={20} color={ink} />
                  </Pressable>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    rowGap: 12,
                  }}
                >
                  {themeIds.map((option) => {
                    const selected = option === id;
                    const sample = themes[option];
                    return (
                      <Pressable
                        key={option}
                        accessibilityRole="radio"
                        accessibilityLabel={sample.name}
                        aria-checked={selected}
                        onPress={() => select(option)}
                        style={({ pressed }) => ({
                          width: '48%',
                          borderWidth: 2,
                          borderColor: selected ? accent : line,
                          backgroundColor: sample.surface,
                          overflow: 'hidden',
                          borderRadius: 16,
                          opacity: pressed ? 0.8 : 1,
                        })}
                      >
                        <Preview id={option} />
                        <View style={[row, { gap: 6, paddingHorizontal: 9, minHeight: 44 }]}>
                          <View
                            style={{
                              backgroundColor: sample.accent,
                              width: 10,
                              height: 10,
                              borderRadius: 5,
                            }}
                          />
                          <Txt color={sample.ink} size={14} bold style={{ flex: 1 }}>
                            {sample.name}
                          </Txt>
                        </View>
                        {selected && (
                          <View
                            style={[
                              center,
                              {
                                position: 'absolute',
                                right: 7,
                                top: 7,
                                backgroundColor: accent,
                                width: 25,
                                height: 25,
                                borderRadius: 14,
                              },
                            ]}
                          >
                            <Check size={16} color={onAccent} strokeWidth={3} />
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
                {storageError && (
                  <Txt size={14} color={muted}>
                    Не удалось сохранить выбор. Тема действует до перезапуска.
                  </Txt>
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={dismiss}
                  style={({ pressed }) => [
                    center,
                    {
                      borderRadius: 15,
                      backgroundColor: accent,
                      minHeight: 50,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Txt color={onAccent} bold>
                    Готово
                  </Txt>
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}
