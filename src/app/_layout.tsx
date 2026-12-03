import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { CartProvider } from '../cartContext';
import LiveAlerts from '../LiveAlerts';
import { ProfileProvider, useProfile } from '../profileContext';

function Gate() {
  const { session, loading } = useProfile();
  const segments = useSegments();
  const router = useRouter();
  const handledLast = useRef(false);

  const go = (r: Notifications.NotificationResponse | null) => {
    const screen = r?.notification.request.content.data?.screen;
    if (typeof screen === 'string') router.push(screen as any);
  };

  useEffect(() => {
    if (loading) return;
    const onLogin = segments[0] === 'login';
    if (!session && !onLogin) router.replace('/login' as any);
    if (session && onLogin) router.replace('/' as any);
  }, [session, loading, segments]);

  // tapping a notification while the app is running or in the background
  useEffect(() => {
    try {
      const sub = Notifications.addNotificationResponseReceivedListener(go);
      return () => sub.remove();
    } catch {}
  }, []);

  // tapping a notification that opened the app from closed
  useEffect(() => {
    if (!session || handledLast.current) return;
    handledLast.current = true;
    Notifications.getLastNotificationResponseAsync().then(go).catch(() => {});
  }, [session]);

  return (
    <>
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="cook/[id]" options={{ title: 'Cook' }} />
        <Stack.Screen name="cart" options={{ title: 'Your Cart' }} />
        <Stack.Screen name="profile" options={{ title: 'My Profile' }} />
        <Stack.Screen name="cook-home" options={{ headerShown: false }} />
        <Stack.Screen name="cook-orders" options={{ title: 'Orders' }} />
        <Stack.Screen name="orders" options={{ title: 'My Orders' }} />
        <Stack.Screen name="rate" options={{ title: 'Rate your meal' }} />
        <Stack.Screen name="admin" options={{ headerShown: false }} />
        <Stack.Screen name="delivery" options={{ title: 'Deliveries' }} />
      </Stack>
      <LiveAlerts />
    </>
  );
}

export default function RootLayout() {
  return (
    <ProfileProvider>
      <CartProvider>
        <Gate />
      </CartProvider>
    </ProfileProvider>
  );
}