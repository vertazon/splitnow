import { useEffect, useRef, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import { useFonts } from 'expo-font';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { useAuthInit } from '@/hooks/useAuth';
import { useUserStore } from '@/store/useUserStore';
import { colors } from '@/constants/colors';
import { fonts } from '@/constants/typography';
import { APP_NAME } from '@/constants/app';
import { usePendingInvite } from '@/store/usePendingInvite';
import { initOneSignal, loginOneSignal, logoutOneSignal } from '@/lib/notifications';

let _OneSignal: any = null;
try { _OneSignal = require('react-native-onesignal').OneSignal; } catch {}
import { useForceUpdate } from '@/hooks/useForceUpdate';
import { UpdateModal } from '@/components/UpdateModal';

SplashScreen.preventAutoHideAsync();

const loadingStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  icon: {
    width: 96,
    height: 96,
    borderRadius: 22,
  },
  wordmark: {
    fontFamily: fonts.syne,
    fontSize: 34,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: -0.5,
  },
  wordmarkFallback: {
    fontSize: 34,
    fontWeight: '800',
    color: '#00D6A0',
    letterSpacing: -0.5,
  },
});

// ─── Auth guard ───────────────────────────────────────────────────────────────
// Reads from useUserStore (populated by useAuthInit) and redirects:
//   no session          → /(auth)/phone
//   session, no name    → /(auth)/profile   (new user, needs profile setup)
//   session, has name   → /(tabs)

function AuthGuard() {
  const router      = useRouter();
  const segments    = useSegments();
  const isLoading   = useUserStore(s => s.isLoading);
  const currentUser = useUserStore(s => s.currentUser);
  const currentUserId = useUserStore(s => s.currentUserId);

  useEffect(() => {
    if (isLoading) return;

    const inAuth  = segments[0] === '(auth)';
    const inTabs  = segments[0] === '(tabs)';

    if (!currentUserId) {
      // Not signed in — must be on an auth screen
      if (!inAuth) router.replace('/(auth)/phone' as never);
    } else if (!currentUser?.name) {
      // Signed in but no profile yet — must be on profile setup
      if (segments[1] !== 'profile') router.replace('/(auth)/profile' as never);
    } else {
      // Fully authenticated — only redirect if still sitting on an auth screen
      if (inAuth) router.replace('/(tabs)' as never);
    }
  }, [isLoading, currentUserId, currentUser?.name, segments]);

  return null;
}

// ─── Deep link capture ────────────────────────────────────────────────────────
// Runs at all times. Intercepts join/<code> URLs and saves the code to the
// pending store so it survives an auth redirect (unauthenticated users).
// Authenticated users are routed directly by Expo Router; this acts as a safety
// net for the unauthenticated case before AuthGuard fires.

const JOIN_CODE_RE = /^join\/([a-z2-9]{8})$/i;

function DeepLinkCapture() {
  const url = Linking.useURL();

  useEffect(() => {
    if (!url) return;
    try {
      const parsed = Linking.parse(url);
      const path = (parsed.path ?? '').replace(/^\//, '');
      const match = path.match(JOIN_CODE_RE);
      if (match) {
        usePendingInvite.getState().setCode(match[1].toLowerCase());
      }
    } catch {}
  }, [url]);

  return null;
}

// ─── Pending invite processor ─────────────────────────────────────────────────
// After auth completes, if there is a saved invite code, navigate to the join
// screen to process the friendship.

function PendingInviteProcessor() {
  const router        = useRouter();
  const pendingCode   = usePendingInvite(s => s.pendingCode);
  const clearCode     = usePendingInvite(s => s.clearCode);
  const currentUserId = useUserStore(s => s.currentUserId);
  const hasProfile    = useUserStore(s => !!s.currentUser?.name);

  useEffect(() => {
    if (!pendingCode || !currentUserId || !hasProfile) return;
    clearCode();
    router.push(`/join/${pendingCode}` as never);
  }, [pendingCode, currentUserId, hasProfile]);

  return null;
}

// ─── Push notification setup ──────────────────────────────────────────────────
// Initialises OneSignal once, then logs in/out as auth state changes.

function PushNotificationSetup() {
  const router        = useRouter();
  const currentUserId = useUserStore(s => s.currentUserId);
  const initialized   = useRef(false);

  // One-time init — runs on first mount only
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    initOneSignal();
    _OneSignal?.Notifications.requestPermission(true);

    // Show notification while app is in foreground
    _OneSignal?.Notifications.addEventListener('foregroundWillDisplay', (event: any) => {
      event.getNotification().display();
    });

    // Handle notification tap → navigate to the right screen
    _OneSignal?.Notifications.addEventListener('click', (event: any) => {
      const data = (event.notification.additionalData ?? {}) as Record<string, any>;
      switch (data.ref_type) {
        case 'expense':
          if (data.ref_id) router.push(`/expense/${data.ref_id}` as never);
          break;
        case 'settlement':
          router.push('/(tabs)/settle' as never);
          break;
        case 'comment':
          if (data.ref_id) router.push(`/expense/${data.ref_id}` as never);
          break;
        default:
          router.push('/activity' as never);
      }
    });
  }, []);

  // Login with Supabase user ID as external ID so Edge Function can target by user
  useEffect(() => {
    if (currentUserId) {
      loginOneSignal(currentUserId);
    } else {
      logoutOneSignal();
    }
  }, [currentUserId]);

  return null;
}

// ─── Update gate ──────────────────────────────────────────────────────────────
// Checks app_config on mount and shows a blocking or dismissible update modal.

function UpdateGate() {
  const updateState = useForceUpdate();
  const [dismissed, setDismissed] = useState(false);

  if (updateState.status === 'idle' || dismissed) return null;

  return (
    <UpdateModal
      visible
      force={updateState.status === 'force'}
      message={updateState.message}
      storeUrl={updateState.storeUrl}
      onDismiss={() => setDismissed(true)}
    />
  );
}

// ─── Root layout ──────────────────────────────────────────────────────────────

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  // Bootstrap auth once, at the app root
  useAuthInit();

  const isAuthLoading = useUserStore(s => s.isLoading);

  // Hide native splash as soon as fonts are ready — the branded loading view
  // below takes over for the auth-resolving period.
  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);

  // Fonts still loading — block the route from bleeding through.
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: '#0D0D0D' }} />;

  // Fonts ready but auth session still resolving — show branded loading view.
  if (isAuthLoading) {
    return (
      <View style={loadingStyles.container}>
        <Image
          source={require('@/assets/images/icon.png')}
          style={loadingStyles.icon}
          resizeMode="contain"
        />
        <Text style={loadingStyles.wordmark}>{APP_NAME}</Text>
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="light" backgroundColor="#0D0D0D" />
      <UpdateGate />
      <DeepLinkCapture />
      <AuthGuard />
      <PendingInviteProcessor />
      <PushNotificationSetup />
      <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="(auth)"            options={{ animation: 'none' }} />
        <Stack.Screen name="(tabs)"            options={{ animation: 'none' }} />
        <Stack.Screen name="account"           options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="profile"           options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="expenses"          options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="expense/[id]"      options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="expense/edit/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="join/[code]"       options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="groups/index"      options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="groups/[id]"       options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="groups/create"     options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="groups/edit/[id]"  options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="activity"                options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="notification-settings"   options={{ animation: 'slide_from_right' }} />
      </Stack>
    </QueryClientProvider>
  );
}
