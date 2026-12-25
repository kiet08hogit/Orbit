import React from 'react';
import { StyleProp, StyleSheet, TextInput, View, ViewStyle } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { fontFamily, palette, radius } from '@/theme';
import { IconButton } from '@/components/ui';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
  onClear?: () => void;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Search field from the landing hero. */
export function SearchField({ value, onChangeText, onSubmit, onClear, autoFocus, style }: Props) {
  return (
    <View style={[styles.field, style]}>
      <Search size={18} color={palette.body} strokeWidth={1.8} />
      <TextInput
        keyboardAppearance="dark"
        selectionColor={palette.foreground}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        autoFocus={autoFocus}
        placeholder="Search campus listings"
        placeholderTextColor={palette.body}
        accessibilityLabel="Search campus listings"
        returnKeyType="search"
        autoCorrect={false}
        style={styles.input}
      />
      {value.length > 0 && onClear ? (
        <IconButton label="Clear search" onPress={onClear}>
          <X size={18} color={palette.body} strokeWidth={1.8} />
        </IconButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 48,
    paddingLeft: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  input: { flex: 1, paddingVertical: 12, fontFamily: fontFamily.body, fontSize: 16, color: palette.foreground },
});
