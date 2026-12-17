import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageURISource,
  Platform,
  Pressable,
  StyleSheet,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { LucideIcon, Eye, EyeOff } from 'lucide-react-native';
import { SceneFrost } from './Glass';
import type { Client, Profile } from './api';
import { Mark } from './Scene';

import { useTheme } from './ThemeProvider';

export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 12 };
export const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

export function Txt({
  children,
  size = 15,
  bold,
  color,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  bold?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  const { ink } = useTheme();
  return (
    <Text
      style={[
        {
          fontFamily: bold ? 'Heavy' : 'Body',
          color: color ?? ink,
          fontSize: size,
          lineHeight: Math.ceil(size * 1.41),
          letterSpacing: size >= 25 ? -1 : 0,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Brand({ light = false }: { light?: boolean }) {
  const { ink, accent } = useTheme();
  const color = light ? 'white' : ink;
  return (
    <View style={[row, { gap: 8 }]}>
      <Mark color={light ? 'white' : accent} size={34} />
      <Txt size={30} bold color={color} style={{ letterSpacing: -1.6 }}>
        Lean
      </Txt>
    </View>
  );
}

export function Field({
  label,
  icon: Icon,
  secret,
  overScene,
  ...props
}: TextInputProps & { label?: string; icon?: LucideIcon; secret?: boolean; overScene?: boolean }) {
  const { accent, muted, ink, dark, scene } = useTheme();
  const [focus, setFocus] = useState(false);
  const [shown, show] = useState(false);
  const iconColor = overScene ? (focus ? scene.sun : '#ffffffdd') : focus ? accent : muted;
  return (
    <View style={{ gap: 8 }}>
      {label && !overScene && (
        <Txt bold size={14}>
          {label}
        </Txt>
      )}
      <View
        style={[
          row,
          {
            backgroundColor: overScene ? 'transparent' : dark ? '#090c2070' : '#ffffffb5',
            overflow: 'hidden',
            borderRadius: overScene ? 19 : 15,
            paddingHorizontal: 15,
            borderWidth: 1.3,
            borderColor: overScene
              ? focus
                ? scene.sun
                : '#ffffff69'
              : focus
                ? accent
                : dark
                  ? '#ffffff47'
                  : '#ffffffdc',
            boxShadow: [
              {
                inset: true,
                offsetX: 0,
                offsetY: 2,
                blurRadius: 6,
                color: dark ? '#00000023' : '#392f660c',
              },
            ],
          },
        ]}
      >
        {overScene && <SceneFrost />}
        {Icon && (
          <View>
            <Icon size={20} color={iconColor} />
          </View>
        )}
        {overScene && label && (
          <View pointerEvents="none" style={{ position: 'absolute', left: Icon ? 47 : 15, top: 9 }}>
            <Txt bold color="white" size={13}>
              {label}
            </Txt>
          </View>
        )}
        <TextInput
          accessibilityLabel={label || props.placeholder}
          placeholderTextColor={overScene ? '#ffffffcd' : muted}
          selectionColor={overScene ? scene.sun : accent}
          keyboardAppearance={overScene || dark ? 'dark' : 'light'}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          secureTextEntry={secret && !shown}
          style={[
            {
              fontFamily: 'Body',
              position: 'relative',
              color: overScene ? 'white' : ink,
              fontSize: 16,
              minWidth: 0,
              minHeight: overScene ? 67 : props.multiline ? 108 : 53,
              textAlignVertical: props.multiline ? 'top' : 'center',
              paddingBottom: props.multiline ? 14 : 0,
              paddingTop: overScene ? 20 : props.multiline ? 14 : 0,
              flex: 1,
            },
            // The rounded wrapper already shows focus in the current theme.
            Platform.OS === 'web' && {
              outlineStyle: 'solid',
              outlineWidth: 0,
              outlineColor: 'transparent',
            },
          ]}
          {...props}
        />
        {secret && (
          <Pressable
            style={[center, { width: 36, height: 44, marginRight: -8 }]}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Скрыть пароль' : 'Показать пароль'}
            onPress={() => show(!shown)}
          >
            {shown ? <EyeOff size={20} color={iconColor} /> : <Eye size={20} color={iconColor} />}
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Button({
  title,
  onPress,
  icon: Icon,
  busy,
  disabled,
  secondary,
  small,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  busy?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  small?: boolean;
  style?: ViewStyle;
}) {
  const { accent, surface, dark, onAccent } = useTheme();
  const color = secondary ? accent : onAccent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        row,
        center,
        {
          gap: 9,
          backgroundColor: secondary ? surface + (dark ? 'a8' : '91') : accent,
          borderWidth: 1,
          borderColor: dark ? '#ffffff36' : '#ffffffae',
          boxShadow: [
            {
              inset: true,
              offsetX: 0,
              offsetY: 2,
              blurRadius: 5,
              color: secondary ? '#ffffff20' : '#ffffff30',
            },
            {
              offsetX: 0,
              offsetY: 3,
              blurRadius: 8,
              color: secondary ? '#2710480a' : accent + '24',
            },
          ],
          paddingHorizontal: small ? 15 : 21,
          minHeight: small ? 42 : 55,
          borderRadius: small ? 13 : 16,
          opacity: disabled ? 0.5 : pressed ? 0.78 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          <Txt
            bold
            color={color}
            size={small ? 14 : 16}
            style={{ textAlign: 'center', flexShrink: 1 }}
          >
            {title}
          </Txt>
          {Icon && <Icon color={color} size={small ? 17 : 20} />}
        </>
      )}
    </Pressable>
  );
}

export function Notice({ error, retry }: { error: string; retry?: () => void }) {
  const { error: errorColor, errorBg } = useTheme();
  if (!error) return null;
  return (
    <View
      style={{ backgroundColor: errorBg, padding: 14, borderRadius: 15, gap: 12 }}
      accessibilityRole="alert"
    >
      <Txt color={errorColor} size={14}>
        {error}
      </Txt>
      {retry && <Button small secondary title="Повторить" onPress={retry} />}
    </View>
  );
}

export const ClientContext = React.createContext<Client | null>(null);
export function Avatar({ profile, size = 45 }: { profile: Profile; size?: number }) {
  const { name, avatar_version: version, id } = profile;
  const client = React.useContext(ClientContext);
  const [photo, setPhoto] = useState<{ version: string; source: ImageURISource }>();
  React.useEffect(() => {
    if (!client || !version) return;
    let active = true,
      url: string | undefined;
    client
      .avatar(id, version)
      .then((source) => {
        if (active) {
          url = source.uri;
          setPhoto({ version, source });
        } else if (Platform.OS === 'web') URL.revokeObjectURL(source.uri);
      })
      .catch(() => {
        if (active) setPhoto(undefined);
      });
    return () => {
      active = false;
      if (url && Platform.OS === 'web') URL.revokeObjectURL(url);
    };
  }, [client, id, version]);
  const { accent, tint, dark } = useTheme();
  const i = dark ? 0 : name.charCodeAt(0) % 4;
  return (
    <View
      style={[
        center,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          backgroundColor: [tint, '#ffded4', '#d4f1ec', '#ffe8bb'][i],
        },
      ]}
    >
      {version && version === photo?.version ? (
        <Image
          accessibilityLabel={'Фото профиля ' + name}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          source={photo.source}
          onError={() => setPhoto(undefined)}
        />
      ) : (
        <Txt
          bold
          size={Math.round(size * 0.39)}
          color={[accent, '#9b3d33', '#177569', '#875223'][i]}
        >
          {Array.from(name)[0]?.toUpperCase()}
        </Txt>
      )}
    </View>
  );
}

export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = React.useRef(false);
  async function run(work: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setError('');
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Попробуйте ещё раз');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
});
