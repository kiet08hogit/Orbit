import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { palette, spacing, type } from '@/theme';
import { Input, Button, Pill } from '@/components/ui';
import { BottomBar } from '@/components/BottomBar';
import { useAuth } from '@/lib/auth-context';
import { usersApi } from '@/lib/api';

const CLASS_YEARS = ['2026', '2027', '2028', '2029', '2030', 'Grad'];

export default function Onboarding() {
  const router = useRouter();
  const { isLoaded } = useAuth();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [major, setMajor] = useState('');
  const [classYear, setClassYear] = useState('');
  const [university, setUniversity] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const loadGen = useRef(0);

  useEffect(() => {
    if (!isLoaded) return;
    const gen = ++loadGen.current;
    usersApi
      .me()
      .then((me) => {
        if (gen !== loadGen.current) return;
        if (me.onboardingComplete) {
          router.replace('/(tabs)/home');
          return;
        }
        if (me.name) setName(me.name);
        if (me.username) setUsername(me.username);
        if (me.university) setUniversity(me.university);
      })
      .catch((e: any) => {
        if (gen !== loadGen.current) return;
        if (e?.response?.status === 409) {
          const message = e.response?.data?.message;
          Alert.alert(
            'Account unavailable',
            typeof message === 'string' ? message : 'This email is already associated with an existing Orbit account.',
          );
        }
      });
  }, [router, isLoaded]);

  const submit = async () => {
    if (!name.trim() || !username.trim()) {
      Alert.alert('Almost there', 'Name and username are required.');
      return;
    }
    setBusy(true);
    try {
      await usersApi.updateMe({
        name: name.trim(),
        username: username.trim().toLowerCase(),
        major: major.trim() || undefined,
        classYear: classYear || undefined,
        university: university.trim() || undefined,
        bio: bio.trim() || undefined,
        onboardingComplete: true,
      });
      router.replace('/(tabs)/home');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Try again.';
      Alert.alert(
        'Could not save profile',
        msg.includes('409') ? 'That username is taken. Try another.' : msg,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: palette.background }}>
      <ScrollView contentContainerStyle={styles.scroll} automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        <Text style={[type.displayLg, styles.title]}>Set up your profile</Text>
        <Text style={[type.bodyLg, styles.subtitle]}>
          Buyers and sellers see this before they meet you.
        </Text>

        <Input label="Full name" placeholder="Jordan Kim" value={name} onChangeText={setName} />
        <Input
          label="Username"
          placeholder="jordan.kim"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          containerStyle={{ marginTop: spacing.lg }}
        />
        <Input
          label="University"
          placeholder="University of Illinois Chicago"
          value={university}
          onChangeText={setUniversity}
          containerStyle={{ marginTop: spacing.lg }}
        />
        <Input
          label="Major"
          placeholder="Computer Science"
          value={major}
          onChangeText={setMajor}
          containerStyle={{ marginTop: spacing.lg }}
        />

        <Text style={[type.label, styles.label, { marginTop: spacing.lg }]}>Class year</Text>
        <View style={styles.pillRow}>
          {CLASS_YEARS.map((y) => (
            <Pill key={y} label={y} selected={classYear === y} onPress={() => setClassYear(y)} />
          ))}
        </View>

        <Input
          label="Bio"
          placeholder="What are you into? What do you usually sell?"
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={280}
          containerStyle={{ marginTop: spacing.lg }}
        />

      </ScrollView>
      <BottomBar>
        <Button label="Save and continue" loading={busy} onPress={submit} style={{ flex: 1 }} />
      </BottomBar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.base, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  title: { color: palette.foreground },
  subtitle: { color: palette.body, marginTop: spacing.xs, marginBottom: spacing.xl },
  label: { color: palette.foreground, marginBottom: spacing.xs },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
