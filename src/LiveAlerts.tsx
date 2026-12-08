import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, Vibration } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProfile } from './profileContext';
import { supabase } from './supabase';
import { colors } from './theme';

const studentMessages: Record<string, string> = {
  accepted: '✅ Your order was accepted by the cook',
  preparing: '🍳 Your food is being prepared',
  ready: '🍽️ Your food is ready!',
  picked_up: '🛵 Your food is on the way',
  delivered: '🎉 Delivered! Enjoy your meal. Please rate the cook',
  rejected: '❌ Sorry, the cook could not accept your order',
};

export default function LiveAlerts() {
  const { session, role, roleReady } = useProfile();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState<{ text: string; to: string } | null>(null);
  const slide = useRef(new Animated.Value(-160)).current;
  const hideTimer = useRef<any>(null);
  const lastStatus = useRef<Record<string, string>>({});
  const uid = session?.user.id;

  const hide = () => {
    Animated.timing(slide, { toValue: -160, duration: 250, useNativeDriver: true }).start(() => setMsg(null));
  };

  const show = (text: string, to: string, strong = false) => {
    Vibration.vibrate(strong ? [0, 500, 200, 500, 200, 500] : [0, 300, 150, 300]);
    setMsg({ text, to });
    Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start();
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(hide, 7000);
  };

  useEffect(() => {
    if (!uid || !roleReady) return;
    lastStatus.current = {};
    const ch = supabase.channel('live-alerts-' + uid + '-' + Math.random());

    if (role === 'cook') {
      ch.on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders', filter: `cook_id=eq.${uid}` },
        (p: any) => show(`🔔 New order from ${p.new.customer_name ?? 'a student'}!`, '/cook-orders', true)
      );
      ch.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `cook_id=eq.${uid}` },
        (p: any) => {
          if (p.new.status === 'cancelled' && lastStatus.current[p.new.id] !== 'cancelled') {
            lastStatus.current[p.new.id] = 'cancelled';
            show('🚫 A student cancelled an order', '/cook-orders');
          }
        }
      );
    } else if (role === 'customer') {
      ch.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `customer_id=eq.${uid}` },
        (p: any) => {
          const s: string = p.new.status;
          const text = studentMessages[s];
          if (!text || lastStatus.current[p.new.id] === s) return;
          lastStatus.current[p.new.id] = s;
          show(text, '/orders', s === 'ready' || s === 'delivered');
        }
      );
    } else {
      // admin or delivery partner
      ch.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (p: any) => {
          if (p.new.fulfilment === 'delivery' && p.new.status === 'ready' && lastStatus.current[p.new.id] !== 'ready') {
            lastStatus.current[p.new.id] = 'ready';
            show('🛵 Food is ready for pickup', '/delivery', true);
          }
        }
      );
      if (role === 'admin') {
        ch.on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'orders' },
          () => show('🔔 New order placed', '/admin')
        );
      }
    }

    ch.subscribe();
    return () => {
      clearTimeout(hideTimer.current);
      supabase.removeChannel(ch);
    };
  }, [uid, role, roleReady]);

  if (!msg) return null;

  return (
    <Animated.View style={[styles.wrap, { top: insets.top + 8, transform: [{ translateY: slide }] }]}>
      <Pressable
        style={styles.banner}
        onPress={() => { hide(); router.push(msg.to as any); }}
      >
        <Text style={styles.text}>{msg.text}</Text>
        <Text style={styles.sub}>Tap to open</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 999, elevation: 12 },
  banner: { backgroundColor: colors.primary, padding: 16, borderRadius: 14 },
  text: { color: '#fff', fontWeight: '800', fontSize: 15 },
  sub: { color: '#fff', opacity: 0.85, marginTop: 4, fontSize: 12 },
});