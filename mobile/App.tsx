import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurTargetView } from 'expo-blur';
import { GlassTarget, SceneFrost } from './Glass';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Manrope_500Medium, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { ArrowRight, LockKeyhole, Mail, UserRound } from 'lucide-react-native';
import { Client, manualLogin, persist, Profile, restore, Session } from './api';
import { Brand, Button, Field, Notice, Txt, center, row, styles, useTask } from './ui';
import { useTheme, ThemeProvider } from './ThemeProvider';
import { ThemePicker } from './ThemePicker';
import { Scene } from './Scene';
import { Home } from './Home';

function Auth({ enter, message }: { enter: (s: Session) => Promise<void>; message: string }) {
  const { scene, calm } = useTheme();
  const target = useRef<View>(null);
  const { width, height } = useWindowDimensions();
  const wide = width >= 700;
  const insets = useSafeAreaInsets();
  const [signup, switchMode] = useState(false);
  const [reset, setReset] = useState(false);
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const verifying = reset || signup;
  function clearForm() {
    setCode('');
    setSent(false);
    setPassword('');
    setError('');
  }
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const { run, busy, error, setError } = useTask();
  useEffect(() => {
    if (!verifying || Platform.OS !== 'android') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) {
        switchMode(false);
        setReset(false);
        setCode('');
        setSent(false);
        setError('');
        setPassword('');
      }
      return true;
    });
    return () => listener.remove();
  }, [verifying, busy, setError]);
  const submit = () =>
    run(async () => {
      if (signup && !name.trim()) throw new Error('Укажите имя');
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Введите корректный email');
      if (verifying && !sent) {
        await new Client().code(email.trim(), reset ? 'reset' : 'register');
        setSent(true);
        return;
      }
      if (verifying && !/^[0-9]{8}$/.test(code)) throw new Error('Введите 8 цифр из письма');
      if (password.length < 10) throw new Error('Пароль должен содержать минимум 10 символов');
      await enter(
        reset
          ? await new Client().reset(email.trim(), password, code)
          : await new Client().auth(
              email.trim(),
              password,
              signup ? name.trim() : undefined,
              signup ? code : undefined,
            ),
      );
    });
  const compact = width < 360;
  const short = height < 660 || (!wide && height < 740);
  return (
    <GlassTarget.Provider value={target}>
      <KeyboardAvoidingView
        style={[styles.fill, { backgroundColor: scene.forest[2] }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <StatusBar style="light" />
        <BlurTargetView ref={target} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Scene wide={wide} />
          {calm && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#25293e45' }]} />}
        </BlurTargetView>
        <ScrollView
          style={styles.fill}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <View
            style={[
              row,
              {
                position: 'absolute',
                zIndex: 1,
                left: 0,
                top: insets.top + (wide ? 30 : 14),
                right: 0,
                paddingHorizontal: wide ? 32 : 18,
                justifyContent: 'space-between',
              },
            ]}
          >
            <Brand light />
            <ThemePicker variant="hero" />
          </View>
          <View
            style={[
              center,
              {
                flexGrow: 1,
                flexShrink: 0,
                paddingHorizontal: compact ? 16 : 24,
                paddingTop: insets.top + (wide ? 84 : 68),
                paddingBottom: insets.bottom + (wide ? 84 : 68),
              },
            ]}
          >
            <View
              style={{
                width: '100%',
                maxWidth: wide ? Math.min(398, width * 0.43) : 394,
                gap: short ? 14 : 22,
              }}
            >
              <View style={{ gap: 4, alignItems: 'center' }}>
                <Txt size={wide ? 36 : compact ? 27 : 30} color="white" bold style={authTitle}>
                  {reset ? 'Новый пароль' : signup ? 'Создать аккаунт' : 'С возвращением!'}
                </Txt>
                {(!short || wide) && (
                  <Txt color="white" size={wide ? 16 : 15} style={authTitle}>
                    {verifying ? 'Используйте почту из приглашения' : 'Войдите в свой аккаунт Lean'}
                  </Txt>
                )}
              </View>
              <View style={{ gap: short ? 10 : 14 }}>
                {signup && (
                  <Field
                    overScene
                    label="Имя"
                    icon={UserRound}
                    placeholder="Как вас зовут?"
                    value={name}
                    onChangeText={setName}
                    maxLength={50}
                    autoComplete="name"
                  />
                )}
                <Field
                  overScene
                  label="Электронная почта"
                  placeholder="name@example.com"
                  value={email}
                  onChangeText={(v) => {
                    setEmail(v);
                    setCode('');
                    setSent(false);
                  }}
                  autoComplete="email"
                  icon={Mail}
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {sent && (
                  <>
                    <Txt color="white" size={14}>
                      Если адрес подходит, письмо с кодом придёт на указанную почту. Код действует
                      10 минут.
                    </Txt>
                    <Field
                      overScene
                      label="Код из письма"
                      icon={Mail}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={8}
                      value={code}
                      onChangeText={setCode}
                    />
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => {
                        setSent(false);
                        setCode('');
                      }}
                    >
                      <Txt color="white" bold>
                        Запросить другой код
                      </Txt>
                    </Pressable>
                  </>
                )}
                {(!verifying || sent) && (
                  <Field
                    overScene
                    key={String(signup)}
                    label={reset ? 'Новый пароль' : 'Пароль'}
                    placeholder={signup ? 'Минимум 10 символов' : 'Введите пароль'}
                    value={password}
                    autoComplete={verifying ? 'new-password' : 'current-password'}
                    autoCorrect={false}
                    autoCapitalize="none"
                    icon={LockKeyhole}
                    secret
                    maxLength={128}
                    onChangeText={setPassword}
                    onSubmitEditing={submit}
                  />
                )}
                {!!(error || message) && <Notice error={error || message} />}
              </View>
              <Button
                title={
                  verifying && !sent
                    ? 'Получить код'
                    : reset
                      ? 'Сменить пароль'
                      : signup
                        ? 'Зарегистрироваться'
                        : 'Войти'
                }
                icon={ArrowRight}
                onPress={submit}
                busy={busy}
              />
              {!verifying && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  style={center}
                  onPress={() => {
                    clearForm();
                    setReset(true);
                  }}
                >
                  <Txt color="white" bold>
                    Забыли пароль?
                  </Txt>
                </Pressable>
              )}
              <View
                style={[
                  row,
                  center,
                  {
                    alignSelf: 'center',
                    paddingHorizontal: compact ? 11 : 17,
                    paddingVertical: 11,
                    borderRadius: 24,
                    borderWidth: 1,
                    borderColor: '#ffffff40',
                    overflow: 'hidden',
                    gap: 6,
                    flexWrap: 'wrap',
                  },
                ]}
              >
                <SceneFrost />
                <Txt color="white" size={compact ? 13 : 14}>
                  {verifying ? 'Уже есть аккаунт?' : 'Нет аккаунта?'}
                </Txt>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={9}
                  disabled={busy}
                  onPress={() => {
                    clearForm();
                    switchMode(!verifying);
                    setReset(false);
                    setError('');
                    setPassword('');
                  }}
                >
                  <Txt
                    size={compact ? 13 : 14}
                    color={scene.sun}
                    bold
                    style={{ textDecorationLine: 'underline' }}
                  >
                    {verifying ? 'Войти' : 'Зарегистрироваться'}
                  </Txt>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </GlassTarget.Provider>
  );
}

const authTitle = StyleSheet.create({
  title: {
    textAlign: 'center',
    textShadowColor: '#080c27cc',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
}).title;

function Journey({ done }: { done: () => void }) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const timer = setTimeout(done, 1850);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <View style={[styles.fill, center]}>
      <StatusBar style="light" />
      <Scene moving />
      <View style={{ position: 'absolute', top: insets.top + 38 }}>
        <Txt color="white" bold size={25}>
          Машина времени
        </Txt>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={done}
        hitSlop={16}
        style={{
          position: 'absolute',
          bottom: insets.bottom + 38,
          backgroundColor: '#171632aa',
          paddingVertical: 12,
          paddingHorizontal: 24,
          borderRadius: 24,
        }}
      >
        <Txt color="white" bold>
          Пропустить
        </Txt>
      </Pressable>
    </View>
  );
}

function Root() {
  const { accent, dark, motion } = useTheme();
  const [ready, fontError] = useFonts({
    Body: Manrope_500Medium,
    Heavy: Manrope_800ExtraBold,
  });
  const [session, setSession] = useState<{ client: Client; user: Profile }>();
  const [remember, setRemember] = useState(true);
  const rememberRef = useRef(true);
  function rememberOnDevice(value: boolean) {
    rememberRef.current = value;
    setRemember(value);
  }
  const [starting, start] = useState(true);
  const [journey, play] = useState(false);
  const [message, notify] = useState('');
  const activeToken = useRef('');
  const task = useTask();
  function leave(reason = '') {
    activeToken.current = '';
    setSession(undefined);
    notify(reason);
    void persist(rememberRef.current ? null : manualLogin).catch(() =>
      notify('Не удалось очистить хранилище устройства'),
    );
  }
  function clientFor(token: string) {
    activeToken.current = token;
    return new Client(token, () => {
      if (activeToken.current === token) leave('Сессия истекла. Войдите снова');
    });
  }
  function boot() {
    void task.run(async () => {
      const token = await restore();
      if (token === manualLogin) rememberOnDevice(false);
      else if (token) {
        const client = new Client(token, () => {
          leave('Сессия истекла. Войдите снова');
          start(false);
        });
        const resumed = await client.resume();
        setSession({ client: clientFor(resumed.token), user: resumed.user });
      }
      start(false);
    });
  }
  useEffect(boot, []);
  if ((!ready && !fontError) || starting)
    return (
      <View style={[styles.fill, center, { padding: 24, gap: 20 }]}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        {task.error ? (
          <>
            <Notice error={task.error} retry={boot} />
            <Button
              title="Завершить сеанс на сервере"
              secondary
              onPress={() =>
                task.run(async () => {
                  const token = await restore();
                  if (token && token !== manualLogin)
                    await new Client(token, () => {
                      leave();
                      start(false);
                    }).logout();
                  leave();
                  start(false);
                })
              }
            />
          </>
        ) : (
          <ActivityIndicator color={accent} />
        )}
      </View>
    );
  if (!session)
    return (
      <Auth
        message={message}
        enter={async (s) => {
          if (remember) {
            try {
              await persist(s.token);
            } catch (e) {
              await new Client(s.token).logout().catch(() => {});
              throw e;
            }
          }
          play(motion && !(await AccessibilityInfo.isReduceMotionEnabled().catch(() => false)));
          setSession({ client: clientFor(s.token), user: s.user });
        }}
      />
    );
  if (journey) return <Journey done={() => play(false)} />;
  return (
    <Home
      client={session.client}
      user={session.user}
      leave={() => leave()}
      remember={remember}
      changeRemember={async (next) => {
        await persist(next ? session.client.token : manualLogin);
        rememberOnDevice(next);
      }}
    />
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Root />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
