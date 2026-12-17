import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { readPreview, savePreview } from './previewStore';
import type { components } from './schema';

type Models = components['schemas'];
export type Profile = Models['Profile'];
export type Session = Models['Session'];
export type Person = Models['Person'];
export type Post = Models['Post'];
export type Comment = Models['Message'];
export type Attachment = { uri: string; blob?: Blob };

const web = Platform.OS === 'web';
type Desktop = {
  api: string;
  read: () => Promise<string | null>;
  save: (token: string | null) => Promise<void>;
};
const desktop = web ? (window as Window & { lean?: Desktop }).lean : undefined;
const base =
  (desktop?.api || process.env.EXPO_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '') +
  '/v2';
function requireTransport() {
  const loopback =
    web &&
    (desktop || ['localhost', '127.0.0.1'].includes(window.location.hostname)) &&
    /^http:\/\/127\.0\.0\.1:\d+\/v2$/.test(base);
  if (!loopback && !base.startsWith('https://')) throw new Error('Укажите HTTPS-адрес API');
}
const key = 'lean-v2-' + base.replace(/[^a-zA-Z0-9._-]/g, (c) => '-' + c.charCodeAt(0) + '-');
// A disabled preference replaces the token atomically in the same store.
export const manualLogin = 'manual-login';
export const restore = async () => {
  if (desktop) return desktop.read();
  return web ? readPreview(base) : SecureStore.getItemAsync(key);
};
let saving = Promise.resolve();
export function persist(token: string | null) {
  const next = saving.then(() => writeSession(token));
  saving = next.catch(() => {});
  return next;
}
async function writeSession(token: string | null) {
  if (desktop) return desktop.save(token);
  if (web) return savePreview(base, token);
  if (token)
    await SecureStore.setItemAsync(key, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  else await SecureStore.deleteItemAsync(key);
}

export class Client {
  constructor(
    public token = '',
    private expired: () => void = () => {},
  ) {}

  private async request<T>(path: string, method = 'GET', body?: object, image = false): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      requireTransport();
      const res = await fetch(base + path, {
        method,
        headers,
        signal: controller.signal,
        body: body instanceof FormData ? body : JSON.stringify(body),
      });
      if (!res.ok) {
        if (res.status === 401 && this.token) this.expired();
        const error = await res.json().catch(() => null);
        throw new Error(
          typeof error?.detail === 'string'
            ? error.detail
            : res.status === 413
              ? 'Файл слишком большой'
              : 'Ошибка сервера. Попробуйте ещё раз',
        );
      }
      if (image) return (await res.blob()) as T;
      return res.status === 204 || res.status === 202 ? (undefined as T) : await res.json();
    } catch (error) {
      if (controller.signal.aborted || error instanceof TypeError)
        throw new Error('Нет связи с сервером. Проверьте подключение и повторите');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  code = (email: string, purpose: 'reset' | 'register') =>
    this.request<void>('/auth/code', 'POST', { email, purpose });
  reset = (email: string, password: string, code: string) =>
    this.request<Session>('/auth/reset', 'POST', { email, password, code });
  changePassword = (current_password: string, password: string) =>
    this.request<void>('/auth/password', 'POST', {
      current_password,
      password,
    });
  resume = async () => {
    // A browser preview may have several tabs sharing a single IndexedDB entry.
    if (web && !desktop) return { token: this.token, user: await this.me() };
    const session = await this.request<Session>('/auth/rotate', 'POST');
    try {
      await persist(session.token);
    } catch (error) {
      await new Client(session.token).logout().catch(() => {});
      throw error;
    }
    return session;
  };
  logoutAll = () => this.request<void>('/auth/sessions', 'DELETE');
  auth = (email: string, password: string, name?: string, code?: string) =>
    this.request<Session>(name ? '/auth/register' : '/auth/login', 'POST', {
      email,
      password,
      name,
      code,
    });
  logout = () => this.request<void>('/auth/session', 'DELETE');
  me = () => this.request<Profile>('/me');
  save = (name: string, bio: string) => this.request<Profile>('/me', 'PATCH', { name, bio });
  people = (q: string, after = 0, group = 0) =>
    this.request<Person[]>(
      '/people?q=' + encodeURIComponent(q) + '&after=' + after + '&group=' + group,
    );
  friend = (id: number, add: boolean) =>
    this.request<Person>('/friends/' + id, add ? 'PUT' : 'DELETE');
  feed = (before?: number) => this.request<Post[]>('/posts' + (before ? '?before=' + before : ''));
  like = (post: Post) =>
    this.request<Post>('/posts/' + post.id + '/like', post.liked ? 'DELETE' : 'PUT');
  comments = (id: number, after = 0) =>
    this.request<Comment[]>('/posts/' + id + '/comments?after=' + after);
  reply = (id: number, text: string, request_id: string) =>
    this.request<Comment>('/posts/' + id + '/comments', 'POST', {
      text,
      request_id,
    });
  photo = (id: number) => this.image('/posts/' + id + '/photo');
  avatar = (id: number, version: string) =>
    this.image('/people/' + id + '/avatar?v=' + encodeURIComponent(version));
  setAvatar(picture: Attachment) {
    const data = new FormData();
    appendPhoto(data, picture);
    return this.request<Profile>('/me/avatar', 'PUT', data);
  }
  removeAvatar = () => this.request<Profile>('/me/avatar', 'DELETE');
  private async image(path: string) {
    requireTransport();
    if (web)
      return {
        uri: URL.createObjectURL(await this.request<Blob>(path, 'GET', undefined, true)),
      };
    return {
      uri: base + path,
      headers: { Authorization: 'Bearer ' + this.token },
    };
  }
  publish(text: string, requestId: string, picture?: Attachment) {
    const data = new FormData();
    data.append('request_id', requestId);
    data.append('text', text);
    if (picture) appendPhoto(data, picture);
    return this.request<Post>('/posts', 'POST', data);
  }
}

function appendPhoto(data: FormData, picture: Attachment) {
  if (picture.blob) data.append('photo', picture.blob, 'photo.jpg');
  else
    data.append('photo', {
      uri: picture.uri,
      type: 'image/jpeg',
      name: 'photo.jpg',
    } as unknown as Blob);
}
