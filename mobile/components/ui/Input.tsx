import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { palette, radius, spacing, type } from '@/theme';

interface Props extends TextInputProps {
  label?: string;
  hint?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  containerStyle?: ViewStyle;
  variant?: 'default' | 'pill';
  inputRef?: React.Ref<React.ComponentRef<typeof TextInput>>;
}

export function Input({
  label,
  hint,
  error,
  leadingIcon,
  trailingIcon,
  containerStyle,
  variant = 'default',
  inputRef,
  ...rest
}: Props) {
  const [focused, setFocused] = useState(false);
  const showHint = !error && !!hint;

  return (
    <View style={containerStyle}>
      {label ? <Text style={[type.label, styles.label]}>{label}</Text> : null}
      <View
        style={[
          styles.field,
          variant === 'pill' && styles.fieldPill,
          focused && { borderColor: palette.accent },
          error ? { borderColor: palette.error } : null,
        ]}
      >
        {leadingIcon ? <View style={styles.iconLeft}>{leadingIcon}</View> : null}
        <TextInput
          ref={inputRef}
          keyboardAppearance="dark"
          selectionColor={palette.foreground}
          accessibilityLabel={label}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          placeholderTextColor={palette.mutedForeground}
          style={[
            styles.input,
            styles.text,
            rest.multiline && styles.multiline,
            rest.style,
          ]}
        />
        {trailingIcon ? <View style={styles.iconRight}>{trailingIcon}</View> : null}
      </View>
      {error ? (
        <Text style={[type.caption, { color: palette.error, marginTop: spacing.xs }]}>
          {error}
        </Text>
      ) : showHint ? (
        <Text style={[type.caption, { color: palette.body, marginTop: spacing.xs }]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: palette.foreground,
    marginBottom: spacing.xs,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    minHeight: 48,
  },
  fieldPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
  },
  input: {
    flex: 1,
    paddingVertical: spacing.sm,
  },
  text: { fontFamily: type.body.fontFamily, fontSize: 16, color: palette.foreground },
  multiline: { minHeight: 112, lineHeight: 22, textAlignVertical: 'top' },
  iconLeft: { marginRight: spacing.xs },
  iconRight: { marginLeft: spacing.xs },
});
