import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  ImageURISource,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { ImagePlus, Heart, MessageCircle, RefreshCw, Send, Sparkles, X } from 'lucide-react-native';
import { selectPhoto } from './photo';
import { randomUUID } from 'expo-crypto';
import { Attachment, Client, Comment, Post, Profile } from './api';
import { Avatar, Button, Field, Notice, Txt, center, row, styles, useTask } from './ui';
import { Glass } from './Glass';
import { useTheme } from './ThemeProvider';

function useSubmission() {
  const request = useRef('');
  return {
    id: () => (request.current ||= randomUUID()),
    reset: () => {
      request.current = '';
    },
  };
}

export function Compose({
  client,
  user,
  done,
}: {
  client: Client;
  user: Profile;
  done: () => void;
}) {
  const [text, write] = useState('');
  const { muted, tint } = useTheme();
  const [photo, attach] = useState<Attachment>();
  useEffect(
    () => () => {
      if (photo?.blob) URL.revokeObjectURL(photo.uri);
    },
    [photo],
  );
  const { busy, run, error } = useTask();
  const key = useSubmission();
  function select() {
    void run(async () => {
      const picture = await selectPhoto();
      if (!picture) return;
      key.reset();
      attach(picture);
    });
  }
  return (
    <ScrollView
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16 }}
    >
      <Glass>
        <View style={row}>
          <Avatar profile={user} />
          <View style={styles.fill}>
            <Txt bold>{user.name}</Txt>
            <Txt size={13} color={muted}>
              Видно всем участникам
            </Txt>
          </View>
        </View>
        <Field
          multiline
          placeholder="Чем хотите поделиться?"
          maxLength={2000}
          value={text}
          editable={!busy}
          onChangeText={(value) => {
            key.reset();
            write(value);
          }}
        />
        <Txt size={13} color={muted} style={{ textAlign: 'right' }}>
          {text.length} / 2000
        </Txt>
        {photo ? (
          <View style={{ gap: 10 }}>
            <Image
              source={{ uri: photo.uri }}
              resizeMode="contain"
              style={{
                width: '100%',
                height: 245,
                borderRadius: 17,
                backgroundColor: tint,
              }}
            />
            <Button
              small
              title="Убрать фото"
              secondary
              disabled={busy}
              icon={X}
              onPress={() => {
                key.reset();
                attach(undefined);
              }}
            />
          </View>
        ) : (
          <Button
            title="Добавить фото"
            icon={ImagePlus}
            secondary
            disabled={busy}
            onPress={select}
          />
        )}
        <Notice error={error} />
        <Button
          title="Опубликовать"
          icon={Send}
          busy={busy}
          disabled={!text.trim()}
          onPress={() =>
            run(async () => {
              await client.publish(text.trim(), key.id(), photo);
              done();
            })
          }
        />
      </Glass>
    </ScrollView>
  );
}

function Photo({ client, id }: { client: Client; id: number }) {
  const { accent, paper } = useTheme();
  const [source, set] = useState<ImageURISource>();
  const [failure, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true,
      url = '';
    client
      .photo(id)
      .then((value) => {
        url = value.uri;
        if (active) set(value);
        else if (Platform.OS === 'web') URL.revokeObjectURL(url);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      if (url && Platform.OS === 'web') URL.revokeObjectURL(url);
    };
  }, [client, id, attempt]);
  if (failure)
    return (
      <Button
        small
        secondary
        title="Загрузить фото снова"
        onPress={() => {
          fail(false);
          set(undefined);
          retry(attempt + 1);
        }}
      />
    );
  if (!source) return <ActivityIndicator color={accent} />;
  return (
    <Image
      source={source}
      resizeMode="contain"
      onError={() => fail(true)}
      style={{
        width: '100%',
        aspectRatio: 1.28,
        borderRadius: 16,
        backgroundColor: paper,
      }}
    />
  );
}

function Replies({
  client,
  id,
  count,
  update,
}: {
  client: Client;
  id: number;
  count: number;
  update: (n: number) => void;
}) {
  const { muted, tint, accent } = useTheme();
  const [list, set] = useState<Comment[]>([]);
  const [text, write] = useState('');
  const key = useSubmission();
  const { run, busy, error } = useTask();
  const [after, cursor] = useState(0);
  const [more, hasMore] = useState(false);
  const load = () =>
    run(async () => {
      const batch = await client.comments(id, after);
      const unique = new Map([...list, ...batch].map((c) => [c.id, c]));
      set(Array.from(unique.values()).sort((a, b) => a.id - b.id));
      if (batch.length) cursor(batch[batch.length - 1].id);
      hasMore(batch.length === 50);
      if (batch.length < 50) update(unique.size);
    });
  useEffect(() => {
    void load();
  }, []);
  const send = () =>
    run(async () => {
      if (!text.trim()) return;
      const message = await client.reply(id, text.trim(), key.id());
      key.reset();
      write('');
      const next = [...list.filter((c) => c.id !== message.id), message];
      set(next);
      update(more ? count + 1 : next.length);
    });
  return (
    <View style={{ gap: 14 }}>
      {list.map((c) => (
        <View key={c.id} style={{ gap: 3 }}>
          <View style={[row, { gap: 8 }]}>
            <Avatar profile={c.author} size={28} />
            <Txt bold size={14} style={styles.fill}>
              {c.author.name}
            </Txt>
          </View>
          <Txt size={14}>{c.text}</Txt>
        </View>
      ))}
      {more && <Button title="Ещё комментарии" secondary busy={busy} onPress={load} />}
      {!list.length && !busy && !error && (
        <Txt color={muted} size={14}>
          Пока нет комментариев
        </Txt>
      )}
      <Notice error={error} retry={load} />
      <View style={row}>
        <View style={styles.fill}>
          <Field
            placeholder="Комментарий"
            value={text}
            editable={!busy}
            maxLength={500}
            onChangeText={(v) => {
              key.reset();
              write(v);
            }}
            onSubmitEditing={send}
          />
        </View>
        <Pressable
          accessibilityLabel="Отправить комментарий"
          accessibilityRole="button"
          disabled={!text.trim() || busy}
          style={[center, { backgroundColor: tint, width: 48, height: 48, borderRadius: 15 }]}
          onPress={send}
        >
          {busy ? (
            <ActivityIndicator color={accent} />
          ) : (
            <Send color={text.trim() ? accent : muted} size={21} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

function Entry({
  client,
  item,
  patch,
}: {
  client: Client;
  item: Post;
  patch: (p: Partial<Post>) => void;
}) {
  const { muted, accent, like, pane } = useTheme();
  const [show, toggle] = useState(false);
  const { busy, run, error } = useTask();
  const heart = item.liked ? like : muted;
  return (
    <Glass>
      <View style={row}>
        <Avatar profile={item.author} />
        <View style={styles.fill}>
          <Txt bold>{item.author.name}</Txt>
          <Txt color={muted} size={13}>
            {new Date(item.created_at).toLocaleString('ru-RU', {
              day: 'numeric',
              month: 'long',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </Txt>
        </View>
      </View>
      <Txt size={16}>{item.text}</Txt>
      {item.has_photo && <Photo client={client} id={item.id} />}
      <View style={[row, { gap: 10 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.liked ? 'Снять лайк' : 'Поставить лайк'}
          style={[
            row,
            {
              gap: 7,
              minHeight: 44,
              paddingHorizontal: 13,
              paddingVertical: 8,
              borderRadius: 20,
              backgroundColor: pane,
            },
          ]}
          hitSlop={9}
          disabled={busy}
          onPress={() =>
            run(async () => {
              const { likes, liked } = await client.like(item);
              patch({ likes, liked });
            })
          }
        >
          <Heart size={19} color={heart} fill={item.liked ? heart : 'transparent'} />
          <Txt bold color={heart}>
            {item.likes}
          </Txt>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Комментарии"
          hitSlop={9}
          style={[
            row,
            {
              gap: 7,
              minHeight: 44,
              paddingHorizontal: 13,
              paddingVertical: 8,
              borderRadius: 20,
              backgroundColor: pane,
            },
          ]}
          onPress={() => toggle(!show)}
        >
          <MessageCircle size={19} color={show ? accent : muted} />
          <Txt bold color={muted}>
            {item.comments}
          </Txt>
        </Pressable>
      </View>
      <Notice error={error} />
      {show && (
        <Replies
          count={item.comments}
          client={client}
          id={item.id}
          update={(comments) => patch({ comments })}
        />
      )}
    </Glass>
  );
}

export function Feed({ client, compose }: { client: Client; compose: () => void }) {
  const { accent, muted, tint } = useTheme();
  const [items, set] = useState<Post[]>([]);
  const [more, setMore] = useState(false);
  const { run, busy, error } = useTask();
  const load = (append = false) =>
    run(async () => {
      const page = await client.feed(append ? items[items.length - 1]?.id : undefined);
      set((prev) => (append ? [...prev, ...page] : page));
      setMore(page.length === 20);
    });
  useEffect(() => {
    void load();
  }, []);
  return (
    <FlatList
      data={items}
      refreshing={busy}
      onRefresh={() => load()}
      keyExtractor={(item) => String(item.id)}
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 15 }}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <View style={[row, { justifyContent: 'space-between' }]}>
            <Txt bold size={26}>
              Лента
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Обновить ленту"
              hitSlop={12}
              onPress={() => load()}
            >
              {busy ? <ActivityIndicator color={accent} /> : <RefreshCw size={21} color={muted} />}
            </Pressable>
          </View>
          <Notice error={error} retry={() => load()} />
        </View>
      }
      ListEmptyComponent={
        busy || error ? null : (
          <Glass style={{ ...center, paddingVertical: 45 }}>
            <View
              style={[
                center,
                {
                  backgroundColor: tint,
                  borderRadius: 38,
                  width: 76,
                  height: 76,
                },
              ]}
            >
              <Sparkles color={accent} size={33} />
            </View>
            <Txt size={21} bold>
              Здесь появятся посты
            </Txt>
            <Button title="Создать первый пост" onPress={compose} />
          </Glass>
        )
      }
      renderItem={({ item }) => (
        <Entry
          item={item}
          client={client}
          patch={(changes) =>
            set((prev) => prev.map((p) => (p.id === item.id ? { ...p, ...changes } : p)))
          }
        />
      )}
      ListFooterComponent={
        more ? (
          <Button secondary title="Показать ещё" busy={busy} onPress={() => load(true)} />
        ) : null
      }
    />
  );
}
