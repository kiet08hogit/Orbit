import React from 'react';
import { Switch } from 'react-native';
import { palette } from '@/theme';
import { ListRow } from './ListRow';

interface Props {
  title: string;
  body: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}

/** Settings row with a switch. White track and dark thumb when on. */
export function ToggleRow({ title, body, value, disabled, onChange }: Props) {
  return (
    <ListRow
      label={title}
      detail={body}
      trailing={
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          accessibilityLabel={title}
          trackColor={{ true: palette.primary, false: palette.border }}
          ios_backgroundColor={palette.border}
          thumbColor={value ? palette.onAccent : palette.foreground}
        />
      }
    />
  );
}
