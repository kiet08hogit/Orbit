import React, { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AuthBrand } from '@/components/AuthBrand';
import { palette, spacing, type } from '@/theme';
import { Screen, Button, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { isEduEmail } from '@/lib/edu';

function apiMessage(error: unknown) {
  if (typeof error === 'object' && error && 'response' in error) {
    const message = (error as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
    if (Array.isArray(message) && message[0]) return message[0];
    if (typeof message === 'string' && message) return message;
  }
  return error instanceof Error ? error.message : 'Try again.';
}

export default function SignUpScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const eduError =
    email.length > 3 && !isEduEmail(email)
      ? 'Orbit is for students. Use your .edu email.'
      : undefined;

  const sendCode = async () => {
    await api.post('/auth/signup/send', { email: email.trim() });
  };

  const submit = async () => {
    if (eduError || !isEduEmail(email)) {
      Alert.alert('University email required', eduError || 'Orbit is for students. Use your .edu email.');
      return;
    }
    setBusy(true);
    try {
      if (step === 'details') {
        await sendCode();
        setStep('code');
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        Alert.alert('Enter the 6-digit code', 'Check your university inbox for the Orbit code.');
        return;
      }
      await api.post('/auth/signup/verify', {
        email: email.trim(),
        password,
        code,
      });
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        throw error;
      }
      router.replace('/onboarding');
    } catch (e) {
      Alert.alert(step === 'details' ? 'Could not send code' : 'Could not sign up', apiMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    setBusy(true);
    try {
      await sendCode();
    } catch (e) {
      Alert.alert('Could not send code', apiMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <AuthBrand />
      {step === 'code' ? (
        <>
          <Text style={[type.displayLg, styles.title]}>Check your inbox</Text>
          <Text style={[type.bodyLg, styles.subtitle]}>
            We sent a 6-digit code to {email.trim()}.
          </Text>
          <Input
            label="Verification code"
            placeholder="123456"
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
          />
          <Button
            label="Verify and continue"
            loading={busy}
            onPress={submit}
            fullWidth
            style={{ marginTop: spacing.lg }}
          />
          <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            <Pressable onPress={resendCode} disabled={busy} hitSlop={8} style={{ alignItems: 'center' }}>
              <Text style={[type.body, { color: palette.foreground }]}>Resend code</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setStep('details');
                setCode('');
              }}
              hitSlop={8}
              style={{ alignItems: 'center' }}
            >
              <Text style={[type.body, { color: palette.body }]}>Edit email</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <Text style={[type.displayLg, styles.title]}>Join Orbit</Text>
          <Text style={[type.bodyLg, styles.subtitle]}>You need a .edu email to join.</Text>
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
            error={eduError}
          />
          <Input
            inputRef={passwordRef}
            label="Password"
            placeholder="At least 8 characters"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password-new"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={submit}
            containerStyle={{ marginTop: spacing.md }}
          />
          <Button
            label="Create account"
            loading={busy}
            onPress={submit}
            fullWidth
            style={{ marginTop: spacing.lg }}
          />
        </>
      )}

      <Pressable
        onPress={() => router.replace('/sign-in')}
        accessibilityRole="link"
        style={styles.swap}
      >
        <Text style={[type.body, { color: palette.body }]}>
          Already have an account? <Text style={{ color: palette.foreground }}>Sign in</Text>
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
