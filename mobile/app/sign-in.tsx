import React, { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthBrand } from '@/components/AuthBrand';
import { palette, spacing, type } from '@/theme';
import { Screen, Button, Input } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { isEduEmail } from '@/lib/edu';

export default function SignInScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (!isEduEmail(email)) {
      Alert.alert('University email required', 'Orbit is for students. Use your .edu email.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        throw error;
      }
      router.replace('/(tabs)/home');
    } catch (e) {
      Alert.alert('Could not sign in', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <AuthBrand />
      <Text accessibilityRole="header" style={[type.displayLg, styles.title]}>
        Sign in to Orbit
      </Text>
      <Text style={[type.bodyLg, styles.subtitle]}>Buy and sell with students on your campus.</Text>

      <Input
        label="University email"
        placeholder="you@uni.edu"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <Input
        inputRef={passwordRef}
        label="Password"
        placeholder="Your password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        containerStyle={{ marginTop: spacing.md }}
      />
      <Button label="Sign in" loading={busy} onPress={submit} fullWidth style={{ marginTop: spacing.lg }} />

      <Pressable onPress={() => router.push('/sign-up')} accessibilityRole="link" style={styles.swap}>
        <Text style={[type.body, { color: palette.body }]}>
          New here? <Text style={{ color: palette.foreground }}>Create an account</Text>
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: palette.foreground },
  subtitle: { color: palette.body, marginTop: spacing.xs, marginBottom: spacing.xl },
  swap: { minHeight: 48, marginTop: spacing.base, alignItems: 'center', justifyContent: 'center' },
});
