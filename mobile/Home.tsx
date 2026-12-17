import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { Glass, GlassTarget } from './Glass';
import { Sky } from './Sky';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  BookOpen,
  Camera,
  Trash2,
  CirclePlus,
  LogOut,
  Search,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react-native';
import { Client, Person, Profile } from './api';
import { Settings, LoginPreferences } from './Settings';
import { selectPhoto } from './photo';
import {
  ClientContext,
  Avatar,
  Brand,
  Button,
  Field,
  Notice,
  Txt,
  center,
  row,
  styles,
  useTask,
} from './ui';
import { ThemePicker } from './ThemePicker';
import { useTheme } from './ThemeProvider';
import { Compose, Feed } from './Feed';

function People({ client }: { client: Client }) {
  const { accent, ink, muted, onAccent } = useTheme();
  const [all, set] = useState<Person[]>([]);
  const [query, search] = useState('');
  const [filter, choose] = useState(0);
  const { busy, run, error } = useTask();
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [loadError, fail] = useState('');
  const serial = useRef(0);
  async function load(after = 0) {
    const ticket = ++serial.current;
    setLoading(true);
    fail('');
    try {
      const batch = await client.people(query.trim(), after, filter);
      if (ticket !== serial.current) return;
      set((prev) => (after ? [...prev, ...batch] : batch));
      setMore(batch.length === 50);
    } catch (e) {
      if (ticket === serial.current) fail(e instanceof Error ? e.message : 'Ошибка загрузки');
    } finally {
      if (ticket === serial.current) setLoading(false);
    }
  }
  useEffect(() => {
    set([]);
    setMore(false);
    setLoading(true);
    const timer = setTimeout(() => void load(), 250);
    return () => {
      clearTimeout(timer);
      serial.current++;
    };
  }, [query, filter]);
  const change = (id: number, add: boolean) =>
    run(async () => {
      const person = await client.friend(id, add);
      set((prev) => prev.map((p) => (p.id === id ? person : p)));
    });

  const matching = all.filter(
    (p) =>
      p.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === 0 ||
        (filter === 1 ? p.relation === 'friend' : ['incoming', 'outgoing'].includes(p.relation))),
  );
  return (
    <View style={[styles.fill, { gap: 12, paddingTop: 16 }]}>
      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <Txt size={26} bold>
          Друзья
        </Txt>
        <Field
          icon={Search}
          placeholder="Поиск по имени"
          value={query}
          maxLength={50}
          onChangeText={search}
        />
        <Glass style={{ ...row, gap: 4, padding: 4, borderRadius: 18 }}>
          {['Все', 'Друзья', 'Заявки'].map((label, i) => (
            <Pressable
              key={i}
              style={[
                center,
                {
                  flex: 1,
                  paddingVertical: 11,
                  borderRadius: 14,
                  backgroundColor: i === filter ? accent : 'transparent',
                },
              ]}
              accessibilityRole="button"
              onPress={() => choose(i)}
            >
              <Txt bold size={14} color={filter === i ? onAccent : ink}>
                {label}
              </Txt>
            </Pressable>
          ))}
        </Glass>
        <Notice error={error || loadError} retry={() => load()} />
      </View>
      <FlatList
        data={matching}
        refreshing={busy || loading}
        ListFooterComponent={
          more ? (
            <Button
              title="Показать ещё"
              secondary
              busy={loading}
              onPress={() => load(all[all.length - 1]?.id)}
            />
          ) : null
        }
        onRefresh={() => load()}
        keyExtractor={(p) => String(p.id)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: 12,
          paddingHorizontal: 16,
          paddingBottom: 16,
        }}
        ListEmptyComponent={
          busy || loading ? (
            <ActivityIndicator color={accent} />
          ) : error ? null : (
            <Txt color={ink} style={{ textAlign: 'center', marginTop: 24 }}>
              {query
                ? 'Никого не нашли'
                : [
                    'Других участников пока нет',
                    'Добавьте друзей на вкладке «Все»',
                    'Заявок пока нет',
                  ][filter]}
            </Txt>
          )
        }
        renderItem={({ item: p }) => (
          <Glass>
            <View style={row}>
              <Avatar profile={p} />
              <View style={styles.fill}>
                <Txt bold size={17}>
                  {p.name}
                </Txt>
                {p.relation !== 'none' && (
                  <Txt color={muted} size={13}>
                    {
                      {
                        friend: 'В друзьях',
                        incoming: 'Хочет добавить вас в друзья',
                        outgoing: 'Заявка отправлена',
                      }[p.relation]
                    }
                  </Txt>
                )}
              </View>
            </View>
            {!!p.bio && <Txt>{p.bio}</Txt>}
            <View style={[row, { flexWrap: 'wrap' }]}>
              {['incoming', 'none'].includes(p.relation) && (
                <Button
                  small
                  title={p.relation === 'incoming' ? 'Принять' : 'Добавить в друзья'}
                  disabled={busy}
                  onPress={() => change(p.id, true)}
                />
              )}
              {p.relation !== 'none' && (
                <Button
                  small
                  secondary
                  disabled={busy}
                  title={
                    {
                      friend: 'Удалить из друзей',
                      outgoing: 'Отменить заявку',
                      incoming: 'Отклонить',
                    }[p.relation]
                  }
                  onPress={() => change(p.id, false)}
                />
              )}
            </View>
          </Glass>
        )}
      />
    </View>
  );
}

type HomeProps = LoginPreferences & {
  client: Client;
  user: Profile;
  leave: () => void;
};
function Account({
  client,
  user,
  leave,
  update,
  remember,
  changeRemember,
}: HomeProps & { update: (p: Profile) => void }) {
  const { muted, error: danger } = useTheme();
  const { width, height } = useWindowDimensions();
  const compact = height < 620;
  const narrow = width < 430;
  const [uploading, setUploading] = useState(false);
  const [removing, confirmRemove] = useState(false);
  const [passwordOpen, showPassword] = useState(false);
  const [oldPassword, setOld] = useState('');
  const [newPassword, setNew] = useState('');
  const [editing, edit] = useState(false);
  const [name, rename] = useState(user.name);
  const [bio, describe] = useState(user.bio);
  const { run, busy, error, setError } = useTask();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingVertical: compact ? 9 : 16,
        gap: compact ? 9 : 16,
      }}
    >
      <Txt size={26} bold>
        Профиль
      </Txt>
      <Glass>
        {editing ? (
          <>
            <Field label="Имя" maxLength={50} value={name} onChangeText={rename} />
            <Field label="О себе" multiline maxLength={300} value={bio} onChangeText={describe} />
            <Button
              busy={busy}
              disabled={!name.trim()}
              title="Сохранить"
              onPress={() =>
                run(async () => {
                  update(await client.save(name.trim(), bio.trim()));
                  edit(false);
                })
              }
            />
            <Button
              secondary
              title="Отмена"
              disabled={busy}
              onPress={() => {
                edit(false);
                setError('');
              }}
            />
          </>
        ) : (
          <>
            <View style={[row, { flexWrap: 'wrap' }]}>
              <Avatar profile={user} size={narrow ? 62 : 78} />
              {narrow && (
                <Txt size={20} bold style={styles.fill}>
                  {user.name}
                </Txt>
              )}
              <View style={narrow ? { width: '100%' } : [styles.fill, { gap: 6 }]}>
                {!narrow && (
                  <Txt size={21} bold>
                    {user.name}
                  </Txt>
                )}
                <View style={[row, { flexWrap: 'wrap', gap: 6 }]}>
                  <Button
                    small
                    secondary
                    icon={Camera}
                    busy={uploading}
                    style={narrow ? { flex: 1 } : undefined}
                    title={user.avatar_version ? 'Сменить фото' : 'Добавить фото'}
                    disabled={busy}
                    onPress={() =>
                      run(async () => {
                        confirmRemove(false);
                        const picture = await selectPhoto(true);
                        if (!picture) return;
                        try {
                          setUploading(true);
                          update(await client.setAvatar(picture));
                        } finally {
                          setUploading(false);
                          if (picture.blob) URL.revokeObjectURL(picture.uri);
                        }
                      })
                    }
                  />
                  {user.avatar_version && !removing && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Удалить фото"
                      disabled={busy}
                      onPress={() => confirmRemove(true)}
                      style={({ pressed }) => [
                        center,
                        {
                          width: 44,
                          height: 44,
                          borderRadius: 14,
                          opacity: pressed ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Trash2 size={19} color={danger} />
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
            {removing && (
              <View style={{ gap: 10 }}>
                <Txt bold>Удалить фото профиля?</Txt>
                <View style={[row, { flexWrap: 'wrap' }]}>
                  <Button
                    title="Удалить"
                    small
                    disabled={busy}
                    onPress={() =>
                      run(async () => {
                        update(await client.removeAvatar());
                        confirmRemove(false);
                      })
                    }
                  />
                  <Button
                    title="Отмена"
                    small
                    secondary
                    disabled={busy}
                    onPress={() => confirmRemove(false)}
                  />
                </View>
              </View>
            )}
            <Txt color={user.bio ? undefined : muted}>
              {user.bio || 'Расскажите немного о себе'}
            </Txt>
            <Button
              secondary
              title="Редактировать профиль"
              disabled={busy}
              onPress={() => {
                confirmRemove(false);
                setError('');
                rename(user.name);
                describe(user.bio);
                edit(true);
              }}
            />
          </>
        )}
        <Notice error={error} />
      </Glass>
      {!editing && <Settings remember={remember} changeRemember={changeRemember} />}
      {!editing && (
        <Button
          title="Выйти из аккаунта"
          secondary
          icon={LogOut}
          busy={busy}
          onPress={() =>
            run(async () => {
              await client.logout();
              leave();
            })
          }
        />
      )}
      {!editing && (
        <>
          <Button
            title="Выйти на всех устройствах"
            secondary
            disabled={busy}
            onPress={() =>
              run(async () => {
                await client.logoutAll();
                leave();
              })
            }
          />
          <Button
            title={passwordOpen ? 'Отмена' : 'Сменить пароль'}
            secondary
            disabled={busy}
            onPress={() => {
              showPassword(!passwordOpen);
              setNew('');
              setOld('');
              setError('');
            }}
          />
          {passwordOpen && (
            <Glass>
              <Field
                label="Текущий пароль"
                value={oldPassword}
                onChangeText={setOld}
                maxLength={128}
                secret
                autoComplete="current-password"
              />
              <Field
                label="Новый пароль"
                placeholder="Минимум 10 символов"
                value={newPassword}
                onChangeText={setNew}
                maxLength={128}
                secret
                autoComplete="new-password"
              />
              <Txt size={14}>После смены пароля потребуется заново войти на всех устройствах.</Txt>
              <Notice error={error} />
              <Button
                title="Сохранить пароль"
                busy={busy}
                disabled={newPassword.length < 10 || !oldPassword}
                onPress={() =>
                  run(async () => {
                    await client.changePassword(oldPassword, newPassword);
                    leave();
                  })
                }
              />
            </Glass>
          )}
        </>
      )}
    </ScrollView>
  );
}

const tabs = [
  ['Лента', BookOpen],
  ['Создать', CirclePlus],
  ['Друзья', UsersRound],
  ['Профиль', UserRound],
] as const;

function Sidebar({ tab, go, me }: { tab: number; go: (i: number) => void; me: Profile }) {
  const { ink, accent, muted, onAccent, pane } = useTheme();
  return (
    <Glass
      style={{
        width: 244,
        marginVertical: 16,
        padding: 14,
        borderRadius: 28,
        gap: 8,
      }}
    >
      <View
        style={[
          row,
          {
            justifyContent: 'space-between',
            paddingHorizontal: 6,
            marginVertical: 8,
          },
        ]}
      >
        <Brand />
        <ThemePicker variant="icon" />
      </View>
      {tabs.map(([title, Icon], i) => {
        const active = tab === i;
        const color = active ? onAccent : ink;
        return (
          <Pressable
            key={title}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => go(i)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              row,
              {
                minHeight: 53,
                borderRadius: 17,
                paddingHorizontal: 16,
                backgroundColor: active ? accent : pressed || hovered ? pane : 'transparent',
              },
            ]}
          >
            <Icon size={22} color={active ? onAccent : accent} />
            <Txt bold size={16} color={color}>
              {title}
            </Txt>
          </Pressable>
        );
      })}
      <View style={styles.fill} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Мой профиль"
        onPress={() => go(3)}
        style={[row, { padding: 10, borderRadius: 18, backgroundColor: pane }]}
      >
        <Avatar profile={me} />
        <View style={{ flex: 1, maxHeight: 63, overflow: 'hidden' }}>
          <Txt bold>{me.name}</Txt>
          <Txt color={muted} size={13}>
            Мой профиль
          </Txt>
        </View>
      </Pressable>
    </Glass>
  );
}

export function Home({ client, user, leave, remember, changeRemember }: HomeProps) {
  const { accent, muted, paper, onAccent, dark } = useTheme();
  const target = React.useRef<View>(null);
  const [tab, go] = useState(0);
  const [me, update] = useState(user);
  const { width, height } = useWindowDimensions();
  const desktop = width >= 900 && height >= 500;
  const [previous, setPrevious] = useState(0);
  function navigate(index: number) {
    if (index === 1 && tab !== 1) setPrevious(tab);
    go(index);
  }
  useEffect(() => {
    if (Platform.OS !== 'android' || tab === 0) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      go(tab === 1 ? previous : 0);
      return true;
    });
    return () => back.remove();
  }, [tab, previous]);
  return (
    <ClientContext.Provider value={client}>
      <GlassTarget.Provider value={target}>
        <View style={[styles.fill, { backgroundColor: paper }]}>
          <BlurTargetView ref={target} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Sky />
          </BlurTargetView>
          <SafeAreaView style={styles.fill}>
            <StatusBar style={dark ? 'light' : 'dark'} />
            <KeyboardAvoidingView
              style={[
                styles.fill,
                {
                  maxWidth: desktop ? 1010 : 680,
                  width: '100%',
                  alignSelf: 'center',
                  flexDirection: 'row',
                  paddingLeft: desktop ? 16 : 0,
                },
              ]}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              {desktop && <Sidebar tab={tab} go={navigate} me={me} />}
              <View style={[styles.fill, { minWidth: 0 }]}>
                {(!desktop || tab === 1) && (
                  <Glass
                    style={{
                      ...row,
                      marginHorizontal: 16,
                      marginTop: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 9,
                      justifyContent: 'space-between',
                      borderRadius: 26,
                    }}
                  >
                    {tab === 1 ? (
                      <>
                        <Txt bold size={21}>
                          Новый пост
                        </Txt>
                        <View style={row}>
                          {!desktop && <ThemePicker variant="icon" />}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Закрыть"
                            onPress={() => go(previous)}
                            hitSlop={14}
                          >
                            <X color={muted} />
                          </Pressable>
                        </View>
                      </>
                    ) : (
                      <>
                        <Brand />
                        <View style={row}>
                          <ThemePicker variant="icon" />
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Мой профиль"
                            onPress={() => go(3)}
                          >
                            <Avatar profile={me} />
                          </Pressable>
                        </View>
                      </>
                    )}
                  </Glass>
                )}
                {tab === 0 && <Feed client={client} compose={() => navigate(1)} />}
                {tab === 1 && <Compose client={client} user={me} done={() => go(0)} />}
                {tab === 2 && <People client={client} />}
                {tab === 3 && (
                  <Account
                    client={client}
                    user={me}
                    update={update}
                    leave={leave}
                    remember={remember}
                    changeRemember={changeRemember}
                  />
                )}
                {!desktop && tab !== 1 && (
                  <Glass
                    style={{
                      ...row,
                      marginHorizontal: 16,
                      marginTop: 8,
                      marginBottom: 10,
                      gap: 2,
                      padding: 6,
                      borderRadius: 25,
                    }}
                  >
                    {tabs.map(([title, Icon], i) => (
                      <Pressable
                        key={title}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: tab === i }}
                        onPress={() => navigate(i)}
                        style={[
                          center,
                          {
                            flex: 1,
                            gap: 4,
                            paddingVertical: 7,
                            borderRadius: 20,
                            backgroundColor: tab === i ? accent : 'transparent',
                          },
                        ]}
                      >
                        <Icon color={tab === i ? onAccent : muted} size={23} />
                        <Txt bold color={tab === i ? onAccent : muted} size={12}>
                          {title}
                        </Txt>
                      </Pressable>
                    ))}
                  </Glass>
                )}
              </View>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </View>
      </GlassTarget.Provider>
    </ClientContext.Provider>
  );
}
