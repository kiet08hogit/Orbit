import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { palette, spacing, type } from '@/theme';
import { Screen, Button, Input } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { isEduEmail } from '@/lib/edu';

export default function SignUpScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const eduError =
    email.length > 3 && !isEduEmail(email)
      ? 'Orbit is for students — use your .edu email.'
      : undefined;

  const submit = async () => {
    if (eduError || !isEduEmail(email)) {
      Alert.alert('University email required', eduError || 'Orbit is for students — use your .edu email.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });
      if (error) {
        throw error;
      }
      if (data.session) {
        router.replace('/onboarding');
        return;
      }
      setNotice('Check your university inbox to confirm the account, then sign in.');
    } catch (e) {
      Alert.alert('Could not sign up', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.brand}>
        <Image
          source={require('@/assets/images/orbit-logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={[type.captionUpper, { color: palette.muted, marginTop: spacing.xs, letterSpacing: 2 }]}>
          ORBIT
        </Text>
      </View>

      <Text style={[type.displayLg, styles.title]}>Create your Orbit account</Text>
      <Text style={[type.bodyLg, styles.subtitle]}>
        Join your campus marketplace — .edu email required.
      </Text>
      <Input
        label="UNIVERSITY EMAIL"
        placeholder="you@uni.edu"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        error={eduError}
      />
      <Input
        label="PASSWORD"
        placeholder="At least 8 characters"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password-new"
        textContentType="newPassword"
        containerStyle={{ marginTop: spacing.base }}
      />
      {notice ? (
        <Text style={[type.body, { color: palette.body, marginTop: spacing.base }]}>{notice}</Text>
      ) : null}
      <Button
        label={busy ? 'Creating account…' : 'Create account'}
        loading={busy}
        onPress={submit}
        fullWidth
        size="lg"
        style={{ marginTop: spacing.lg }}
      />

      <Pressable
        onPress={() => router.replace('/sign-in')}
        style={{ marginTop: spacing.xl, alignItems: 'center' }}
        hitSlop={8}
      >
        <Text style={[type.body, { color: palette.body }]}>
          Already have an account? <Text style={{ color: palette.accent }}>Sign in</Text>
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: {
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.xxl,
  },
  logo: { width: 56, height: 56 },
  title: {
    color: palette.foreground,
    letterSpacing: -0.6,
    marginBottom: spacing.sm,
  },
  subtitle: {
    color: palette.body,
    marginBottom: spacing.xl,
  },
});
