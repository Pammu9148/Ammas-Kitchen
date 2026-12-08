import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCart } from '../cartContext';
import { useProfile } from '../profileContext';
import { supabase } from '../supabase';
import { colors } from '../theme';
import { useOrdering } from '../useOrdering';

export default function Cart() {
  const { items, cookId, add, remove, clear, total } = useCart();
  const { profile, complete, session } = useProfile();
  const router = useRouter();
  const ordering = useOrdering();
  const closed = ordering ? !ordering.open : false;
  const [busy, setBusy] = useState(false);
  const [fulfilment, setFulfilment] = useState<'pickup' | 'delivery'>('pickup');
  const hasContactDetails = !!(profile.name.trim() && profile.phone.trim());
  const canPlace = fulfilment === 'pickup' ? hasContactDetails : complete;

  const place = async () => {
    if (!cookId || !session) {
      Alert.alert('Cart problem', 'Please remove the items and add them again from the cook\'s page.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('place_order_v2', {
        p_cook_id: cookId,
        p_items: items.map((i) => ({ name: i.name, qty: i.qty })),
        p_fulfilment: fulfilment,
      });
      if (error) return Alert.alert('Could not place order', error.message);
      clear();
      router.replace('/orders' as any);
    } catch (error: unknown) {
      Alert.alert('Could not place order', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      {items.length === 0 && <Text style={styles.empty}>Your cart is empty</Text>}
      {items.map((i) => (
        <View key={i.name} style={styles.row}>
          <Text style={styles.name}>{i.name}</Text>
          <View style={styles.qtyBox}>
            <Pressable onPress={() => remove(i.name)}><Text style={styles.btn}>−</Text></Pressable>
            <Text style={styles.qty}>{i.qty}</Text>
            <Pressable onPress={() => add(i.name, i.price)}><Text style={styles.btn}>+</Text></Pressable>
          </View>
          <Text style={styles.price}>₹{i.qty * i.price}</Text>
        </View>
      ))}

      {items.length > 0 && (
        <>
          <Text style={styles.label}>Choose how to receive your order</Text>
          <View style={styles.fulfilmentRow}>
            {(['pickup', 'delivery'] as const).map((option) => (
              <Pressable
                key={option}
                style={[styles.fulfilmentOption, fulfilment === option && styles.fulfilmentOptionSelected]}
                onPress={() => setFulfilment(option)}
              >
                <Text style={[styles.fulfilmentOptionText, fulfilment === option && styles.fulfilmentOptionTextSelected]}>
                  {option === 'pickup' ? 'Pickup' : 'Delivery'}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.total}>
            Total: ₹{total} (Cash on {fulfilment === 'pickup' ? 'pickup' : 'delivery'})
          </Text>
          <View style={styles.addressBox}>
            {fulfilment === 'pickup' ? (
              <>
                <Text style={styles.label}>Pickup contact</Text>
                {hasContactDetails
                  ? <Text style={styles.addr}>{profile.name} · {profile.phone}</Text>
                  : <Text style={styles.addr}>Add your name and phone number to continue</Text>}
                <Text style={styles.pickupNote}>
                  You will collect this from the cook's home. The exact location is shared after the cook accepts.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.label}>Deliver to</Text>
                {complete ? (
                  <Text style={styles.addr}>
                    {profile.name} · {profile.phone}{'\n'}{profile.pg}{profile.room ? `, Room ${profile.room}` : ''}
                  </Text>
                ) : (
                  <Text style={styles.addr}>No delivery details yet</Text>
                )}
              </>
            )}
            <Pressable onPress={() => router.push('/profile' as any)}>
              <Text style={styles.link}>
                {(fulfilment === 'pickup' ? hasContactDetails : complete) ? 'Change' : 'Add details'}
              </Text>
            </Pressable>
          </View>

          {closed && (
            <Text style={styles.closedText}>
              Orders are closed right now. {ordering?.text}
            </Text>
          )}

          <Pressable
            style={[styles.order, (!canPlace || busy || closed) && { opacity: 0.4 }]}
            disabled={!canPlace || busy || closed}
            onPress={place}
          >
            <Text style={styles.orderText}>
              {busy ? 'Placing...' : closed ? 'Orders closed' : 'Place Order'}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  empty: { textAlign: 'center', marginTop: 60, color: colors.muted, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, padding: 16, borderRadius: 14, marginBottom: 10 },
  name: { flex: 1, color: colors.text, fontWeight: '600' },
  qtyBox: { flexDirection: 'row', alignItems: 'center', marginRight: 12 },
  btn: { color: colors.primary, fontSize: 22, fontWeight: '800', paddingHorizontal: 10 },
  qty: { fontWeight: '700', minWidth: 20, textAlign: 'center' },
  price: { fontWeight: '800', color: colors.text },
  total: { fontSize: 18, fontWeight: '800', marginTop: 16, color: colors.text },
  fulfilmentRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  fulfilmentOption: { flex: 1, backgroundColor: colors.card, borderRadius: 12, padding: 14, alignItems: 'center' },
  fulfilmentOptionSelected: { backgroundColor: colors.primary },
  fulfilmentOptionText: { color: colors.text, fontWeight: '800' },
  fulfilmentOptionTextSelected: { color: '#fff' },
  addressBox: { backgroundColor: colors.card, padding: 16, borderRadius: 14, marginTop: 16 },
  label: { color: colors.muted, fontSize: 12 },
  addr: { color: colors.text, marginTop: 6, fontSize: 15 },
  pickupNote: { color: colors.muted, marginTop: 10, lineHeight: 19 },
  link: { color: colors.primary, fontWeight: '800', marginTop: 8 },
  closedText: { color: 'red', marginTop: 14, fontWeight: '700' },
  order: { backgroundColor: colors.primary, padding: 18, borderRadius: 16, marginTop: 20 },
  orderText: { color: '#fff', textAlign: 'center', fontWeight: '800', fontSize: 16 },
});