import React from 'react';
import { View, Pressable } from 'react-native';
import { Waves, Sparkles, KeyRound, LucideIcon } from 'lucide-react-native';
import { Glass } from './Glass';
import { useTheme } from './ThemeProvider';
import { ThemePicker } from './ThemePicker';
import { Txt, row, styles, Notice, useTask } from './ui';

export type LoginPreferences = {
  remember: boolean;
  changeRemember: (value: boolean) => Promise<void>;
};

function Option({
  icon: Icon,
  title,
  hint,
  value,
  change,
  disabled,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  value: boolean;
  change: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { accent, muted, line, onAccent, surface } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={title}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => change(!value)}
      style={({ pressed }) => [
        row,
        {
          marginHorizontal: 18,
          paddingVertical: 14,
          borderTopWidth: 1,
          borderTopColor: line,
          gap: 10,
          opacity: disabled ? 0.55 : pressed ? 0.72 : 1,
        },
      ]}
    >
      <Icon size={20} color={accent} />
      <View style={[styles.fill, { gap: 3 }]}>
        <Txt bold>{title}</Txt>
        <Txt size={13} color={muted}>
          {hint}
        </Txt>
      </View>
      <View
        style={{
          width: 46,
          height: 26,
          borderRadius: 13,
          padding: 3,
          backgroundColor: value ? accent : line,
          alignItems: value ? 'flex-end' : 'flex-start',
        }}
      >
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: value ? onAccent : surface,
          }}
        />
      </View>
    </Pressable>
  );
}

export function Settings({ remember, changeRemember }: LoginPreferences) {
  const { calm, motion, configure, storageError } = useTheme();
  const { busy, run, error } = useTask();
  return (
    <>
      <Txt size={20} bold>
        Настройки приложения
      </Txt>
      <Glass style={{ padding: 0, gap: 0 }}>
        <ThemePicker variant="profile" />
        <Option
          icon={Waves}
          title="Спокойный фон"
          hint="Приглушить цвета во всех темах"
          value={calm}
          change={(calm) => configure({ calm })}
        />
        <Option
          icon={Sparkles}
          title="Анимация фона"
          hint="Учитывает настройки движения устройства"
          value={motion}
          change={(motion) => configure({ motion })}
        />
        <Option
          icon={KeyRound}
          title="Запоминать вход"
          hint={
            remember
              ? 'Открывать Lean без пароля на этом устройстве'
              : 'При следующем запуске понадобится пароль'
          }
          value={remember}
          disabled={busy}
          change={(value) => run(() => changeRemember(value))}
        />
      </Glass>
      <Notice
        error={error || (storageError ? 'Не удалось сохранить оформление на устройстве' : '')}
      />
    </>
  );
}
