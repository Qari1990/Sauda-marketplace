import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { ErrorBoundaryProps, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { ThemeProvider, useTheme } from '@/theme';
import { AppStateProvider } from '@/lib/app-state';
import { OfflineBar, ToastHost } from '@/components/ui';

function Shell() {
  const { c, dark } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <OfflineBar />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      <ToastHost />
    </View>
  );
}

/** Shown instead of a blank page if a screen crashes. Uses no theme or fonts, so it always renders. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, backgroundColor: '#F3F0E9' }}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: '#16131D' }}>Something went wrong</Text>
      <Text style={{ fontSize: 15, color: '#5E5A66', textAlign: 'center' }}>Your data is safe. Please try again.</Text>
      <Pressable onPress={() => { retry(); }} accessibilityRole="button" style={{ backgroundColor: '#4F2FE0', borderRadius: 24, paddingHorizontal: 24, paddingVertical: 14 }}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), Platform.OS === 'web' ? 3000 : 15000); return () => clearTimeout(t); }, []);
  const [loaded, fontError] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold,
    BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold,
  });
  // On a slow or broken connection the website carries on with system fonts instead of a blank page.
  // The Android app has its fonts built in, so it waits: text measured with other fonts loses its last letter.
  if (!loaded && !fontError && !slow) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppStateProvider>
          <Shell />
        </AppStateProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
