import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useProfile } from '../profileContext';
import { supabase } from '../supabase';
import { colors } from '../theme';

type PickupLocation = {
  cook_name: string;
  address: string | null;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
};

const labels: Record<string, string> = {
  placed: '⏳ Waiting for cook', accepted: '✅ Accepted', preparing: '🍳 Preparing',
  ready: '🍽️ Ready, waiting for pickup', picked_up: '🛵 On the way',
  cancelled: '🚫 Cancelled',
};

const pickupLabels: Record<string, string> = {
  ready: 'Ready for pickup',
  delivered: 'Collected',
};

export default function Orders() {
  const { session } = useProfile();
  const router = useRouter();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickupDetails, setPickupDetails] = useState<Record<string, PickupLocation | null>>({});
  const [pickupLoading, setPickupLoading] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!session) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.from('orders')
        .select('*, order_items(*), cooks(name), reviews(id)')
        .eq('customer_id', session.user.id)
        .order('created_at', { ascending: false });
      if (error) {
        Alert.alert('Could not load orders', error.message);
      } else {
        setOrders(data ?? []);
      }
    } catch (error: unknown) {
      Alert.alert('Could not load orders', error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    load();
    const ch = supabase.channel('student-orders-' + Math.random())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const cancel = async (id: string) => {
    const { error } = await supabase.rpc('cancel_order', { p_order_id: id });
    if (error) Alert.alert('Could not cancel', error.message);
    load();
  };

  const loadPickupDetails = async (orderId: string) => {
    setPickupLoading((current) => ({ ...current, [orderId]: true }));
    try {
      const { data, error } = await supabase.rpc('get_pickup_location', { p_order_id: orderId });
      if (error) {
        Alert.alert('Could not load pickup details', error.message);
        return;
      }
      const location = (data as PickupLocation[] | null)?.[0] ?? null;
      setPickupDetails((current) => ({ ...current, [orderId]: location }));
    } catch (error: unknown) {
      Alert.alert('Could not load pickup details', error instanceof Error ? error.message : String(error));
    } finally {
      setPickupLoading((current) => ({ ...current, [orderId]: false }));
    }
  };

  const openMaps = async (location: PickupLocation) => {
    if (location.lat == null || location.lng == null
      || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) {
      Alert.alert('Map location unavailable', 'The cook has not shared map coordinates.');
      return;
    }
    try {
      await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`);
    } catch (error: unknown) {
      Alert.alert('Could not open Maps', error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <FlatList
      style={styles.container}
      data={orders}
      keyExtractor={(o) => o.id}
      onRefresh={load}
      refreshing={loading}
      ListEmptyComponent={<Text style={styles.muted}>{loading ? 'Loading orders...' : 'No orders yet.'}</Text>}
      renderItem={({ item }) => {
        const reviewed = Array.isArray(item.reviews) ? item.reviews.length > 0 : !!item.reviews;
        const isPickup = item.fulfilment === 'pickup';
        const canShowPickupDetails = isPickup && ['accepted', 'preparing', 'ready'].includes(item.status);
        const hasPickupDetails = Object.prototype.hasOwnProperty.call(pickupDetails, item.id);
        const location = pickupDetails[item.id];
        return (
          <View style={styles.card}>
            <View style={styles.orderHeader}>
              <Text style={styles.cook}>{item.cooks?.name}</Text>
              <View style={styles.fulfilmentBadge}>
                <Text style={styles.fulfilmentText}>{isPickup ? 'Pickup' : 'Delivery'}</Text>
              </View>
            </View>
            <Text style={styles.status}>{isPickup ? pickupLabels[item.status] ?? labels[item.status] : labels[item.status]}</Text>
            {item.order_items.map((i: any) => (
              <Text key={i.id} style={styles.muted}>{i.qty} × {i.name}</Text>
            ))}
            <Text style={styles.total}>₹{item.total} · Cash on delivery</Text>
            {canShowPickupDetails && (
              <>
                <Pressable
                  style={styles.pickupButton}
                  onPress={() => loadPickupDetails(item.id)}
                  disabled={!!pickupLoading[item.id]}
                >
                  <Text style={styles.pickupButtonText}>
                    {pickupLoading[item.id] ? 'Loading pickup details...' : 'Pickup details'}
                  </Text>
                </Pressable>
                {hasPickupDetails && (location ? (
                  <View style={styles.pickupInfo}>
                    <Text style={styles.pickupAddress}>{location.address || 'Address not provided'}</Text>
                    {!!location.landmark && <Text style={styles.muted}>Landmark: {location.landmark}</Text>}
                    <Pressable onPress={() => openMaps(location)}>
                      <Text style={styles.mapLink}>Open in Google Maps</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text style={styles.muted}>Pickup details are not available yet.</Text>
                ))}
              </>
            )}
            {item.status === 'placed' && (
              <Pressable onPress={() => cancel(item.id)}>
                <Text style={{ color: 'red', fontWeight: '700', marginTop: 10 }}>Cancel order</Text>
              </Pressable>
            )}
            {item.status === 'delivered' && !reviewed && (
              <Pressable onPress={() => router.push({ pathname: '/rate', params: { orderId: item.id } } as any)}>
                <Text style={{ color: colors.primary, fontWeight: '800', marginTop: 10 }}>⭐ Rate this meal</Text>
              </Pressable>
            )}
            {item.status === 'delivered' && reviewed && (
              <Text style={[styles.muted, { marginTop: 10 }]}>Thanks for rating!</Text>
            )}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },
  card: { backgroundColor: colors.card, padding: 16, borderRadius: 14, marginBottom: 12 },
  orderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cook: { fontSize: 16, fontWeight: '700', color: colors.text },
  fulfilmentBadge: { backgroundColor: colors.background, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  fulfilmentText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  status: { color: colors.primary, fontWeight: '800', marginVertical: 6 },
  muted: { color: colors.muted, marginTop: 2 },
  total: { fontWeight: '800', marginTop: 8, color: colors.text },
  pickupButton: { backgroundColor: colors.primary, padding: 12, borderRadius: 10, marginTop: 12 },
  pickupButtonText: { color: '#fff', textAlign: 'center', fontWeight: '800' },
  pickupInfo: { backgroundColor: colors.background, padding: 12, borderRadius: 10, marginTop: 10 },
  pickupAddress: { color: colors.text, fontWeight: '700' },
  mapLink: { color: colors.primary, fontWeight: '800', marginTop: 10 },
});