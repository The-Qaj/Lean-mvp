import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { readPreferences, Preferences, themes, ThemeId } from './themes';

const key = 'lean-theme-v1';
const web = Platform.OS === 'web';

function palette(id: ThemeId) {
  const colors = themes[id];
  return {
    id,
    ...colors,
    pane: colors.dark ? '#110e254d' : '#ffffff80',
  };
}

type Context = ReturnType<typeof palette> & {
  select: (id: ThemeId) => void;
  calm: boolean;
  motion: boolean;
  configure: (change: Partial<Preferences>) => void;
  storageError: boolean;
};
const Theme = createContext<Context | null>(null);

export function useTheme() {
  const theme = useContext(Theme);
  if (!theme) throw new Error('Missing ThemeProvider');
  return theme;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const latest = useRef(readPreferences(null));
  const [storageError, setStorageError] = useState(false);
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const value = web ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
        if (active) {
          latest.current = readPreferences(value);
          setPreferences(latest.current);
        }
      } catch {
        if (active) {
          setStorageError(true);
          setPreferences(latest.current);
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(() => {
    const { id, calm, motion } = preferences ?? latest.current;
    function configure(change: Partial<Preferences>) {
      const next = { ...latest.current, ...change };
      latest.current = next;
      setPreferences(next);
      const saved = JSON.stringify(next);
      pending.current = pending.current
        .then(async () => {
          if (web) localStorage.setItem(key, saved);
          else await SecureStore.setItemAsync(key, saved);
          setStorageError(false);
        })
        .catch(() => setStorageError(true));
    }
    return {
      ...palette(id),
      calm,
      motion,
      storageError,
      configure,
      select: (id: ThemeId) => configure({ id }),
    };
  }, [preferences, storageError]);

  return (
    <Theme.Provider value={value}>
      <View style={{ flex: 1, backgroundColor: value.paper }}>{preferences && children}</View>
    </Theme.Provider>
  );
}
