import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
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

  const eduError =
    email.length > 3 && !isEduEmail(email)
      ? 'Orbit is for students — use your .edu email.'
      : undefined;

  const sendCode = async () => {
    await api.post('/auth/signup/send', { email: email.trim() });
  };

  const submit = async () => {
    if (eduError || !isEduEmail(email)) {
      Alert.alert('University email required', eduError || 'Orbit is for students — use your .edu email.');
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

      <Text style={[type.displayLg, styles.title]}>
        {step === 'details' ? 'Create your Orbit account' : 'Enter your code'}
      </Text>
      <Text style={[type.bodyLg, styles.subtitle]}>
        {step === 'details'
          ? 'Join your campus marketplace — .edu email required.'
          : `We sent a 6-digit code to ${email.trim()}.`}
      </Text>
      {step === 'details' ? (
        <>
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
        </>
      ) : (
        <Input
          label="VERIFICATION CODE"
          placeholder="6-digit code"
          value={code}
          onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
        />
      )}
      <Button
        label={
          busy
            ? step === 'details'
              ? 'Sending code…'
              : 'Creating account…'
            : step === 'details'
              ? 'Send code'
              : 'Verify and create account'
        }
        loading={busy}
        onPress={submit}
        fullWidth
        size="lg"
        style={{ marginTop: spacing.lg }}
      />
      {step === 'code' ? (
        <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
          <Pressable onPress={resendCode} disabled={busy} hitSlop={8} style={{ alignItems: 'center' }}>
            <Text style={[type.body, { color: palette.accent }]}>Resend code</Text>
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
      ) : null}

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
