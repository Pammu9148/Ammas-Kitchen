import { decode } from 'base64-arraybuffer';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Image, Keyboard, KeyboardAvoidingView, LayoutChangeEvent, Pressable, ScrollView,
  ScrollViewInstance, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProfile } from '../profileContext';
import { supabase } from '../supabase';
import { colors } from '../theme';

type Item = { id: string; name: string; price: number; veg: boolean; photo_url?: string | null };
type Area = { id: string; name: string; lat: number | null; lng: number | null; sort_order: number };

export default function CookHome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, signOut } = useProfile();
  const uid = session?.user.id;
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const ys = useRef<Record<string, number>>({});
  const [kitchen, setKitchen] = useState({ name: '', area: '', speciality: '' });
  const [areas, setAreas] = useState<Area[]>([]);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [areasLoading, setAreasLoading] = useState(true);
  const [pickup, setPickup] = useState({ address: '', landmark: '' });
  const [pickupCoordinates, setPickupCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  const [pickupLocationLoaded, setPickupLocationLoaded] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [isOpen, setIsOpen] = useState(true);
  const [saved, setSaved] = useState(false);
  const [approved, setApproved] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [iName, setIName] = useState('');
  const [iPrice, setIPrice] = useState('');
  const [iVeg, setIVeg] = useState(true);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoB64, setPhotoB64] = useState<string | null>(null);

  // keeps a tapped input visible above the keyboard
  const reg = (key: string) => ({
    onLayout: (e: LayoutChangeEvent) => { ys.current[key] = e.nativeEvent.layout.y; },
    onFocus: () => {
      setTimeout(() => {
        scrollRef.current?.scrollTo({ y: Math.max((ys.current[key] ?? 0) - 140, 0), animated: true });
      }, 250);
    },
  });

  const load = useCallback(async () => {
    if (!uid) return;
    setAreasLoading(true);
    try {
      const { data: areaData, error: areaError } = await supabase
        .from('areas')
        .select('id, name, lat, lng, sort_order')
        .order('sort_order', { ascending: true });
      if (areaError) {
        setAreas([]);
        Alert.alert('Could not load areas', areaError.message);
      } else {
        setAreas(areaData ?? []);
      }

      const { data: c, error: cookError } = await supabase.from('cooks').select('*').eq('id', uid).maybeSingle();
      if (cookError) {
        Alert.alert('Could not load kitchen details', cookError.message);
      } else if (c) {
        const existingArea = areaData?.find((area) => area.id === c.area_id)
          ?? areaData?.find((area) => area.name === c.area);
        setKitchen({ name: c.name, area: existingArea?.name ?? c.area ?? '', speciality: c.speciality ?? '' });
        setAreaId(c.area_id ?? existingArea?.id ?? null);
        setIsOpen(c.is_open);
        setSaved(true);
        setApproved(!!c.approved);
      }

      const { data: location, error: locationError } = await supabase
        .from('cook_locations')
        .select('address, landmark, lat, lng')
        .eq('cook_id', uid)
        .maybeSingle();
      if (locationError) {
        setPickupLocationLoaded(false);
        Alert.alert('Could not load pickup details', locationError.message);
      } else {
        setPickupLocationLoaded(true);
        setPickup({ address: location?.address ?? '', landmark: location?.landmark ?? '' });
        setPickupCoordinates(
          location?.lat != null && location?.lng != null
            ? { lat: location.lat, lng: location.lng }
            : null
        );
      }

      const { data: menuItems, error: menuError } = await supabase
        .from('menu_items').select('*').eq('cook_id', uid).order('created_at');
      if (menuError) Alert.alert('Could not load menu', menuError.message);
      else setItems(menuItems ?? []);
    } catch (error: unknown) {
      Alert.alert('Could not load kitchen details', error instanceof Error ? error.message : String(error));
    } finally {
      setAreasLoading(false);
    }
  }, [uid]);

  useEffect(() => { load(); }, [load]);

  const saveKitchen = async () => {
    Keyboard.dismiss();
    if (!uid) return Alert.alert('Could not save', 'Please sign in again and retry.');
    if (!kitchen.name.trim()) return Alert.alert('Enter your kitchen name');
    const selectedArea = areas.find((area) => area.id === areaId);
    const areaName = selectedArea?.name ?? kitchen.area.trim();
    const { error } = await supabase.from('cooks').upsert({
      id: uid,
      ...kitchen,
      area: areaName,
      area_id: selectedArea?.id ?? areaId,
      is_open: isOpen,
    });
    if (error) return Alert.alert('Could not save', error.message);
    setSaved(true);
    setKitchen((current) => ({ ...current, area: areaName }));
    if (!pickupLocationLoaded) {
      return Alert.alert('Kitchen saved', 'Pickup details could not be loaded. Reload and try saving them again.');
    }

    const { error: pickupError } = await supabase.from('cook_locations').upsert({
      cook_id: uid,
      address: pickup.address.trim(),
      landmark: pickup.landmark.trim(),
      lat: pickupCoordinates?.lat ?? null,
      lng: pickupCoordinates?.lng ?? null,
    });
    if (pickupError) return Alert.alert('Kitchen saved, but pickup details could not be saved', pickupError.message);
    await load();
    Alert.alert('Saved');
  };

  const useCurrentLocation = async () => {
    if (!uid) return Alert.alert('Could not save location', 'Please sign in again and retry.');
    setLocationBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Location permission needed', 'Allow location access while using the app to save your pickup location.');
        return;
      }

      const position = await Location.getCurrentPositionAsync({});
      const coordinates = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      };
      const { error } = await supabase.from('cook_locations').upsert({
        cook_id: uid,
        address: pickup.address.trim(),
        landmark: pickup.landmark.trim(),
        ...coordinates,
      });
      if (error) return Alert.alert('Could not save location', error.message);
      setPickupCoordinates(coordinates);
      setPickupLocationLoaded(true);
      Alert.alert('Location saved');
    } catch (error: unknown) {
      Alert.alert('Could not get your location', error instanceof Error ? error.message : String(error));
    } finally {
      setLocationBusy(false);
    }
  };

  const toggleOpen = async (v: boolean) => {
    setIsOpen(v);
    if (saved) await supabase.from('cooks').update({ is_open: v }).eq('id', uid);
  };

  const pickPhoto = async () => {
    Keyboard.dismiss();
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], quality: 0.5, allowsEditing: true, aspect: [4, 3], base64: true,
    });
    if (!res.canceled) {
      setPhoto(res.assets[0].uri);
      setPhotoB64(res.assets[0].base64 ?? null);
    }
  };

  const addItem = async () => {
    Keyboard.dismiss();
    const price = parseInt(iPrice, 10);
    if (!saved) return Alert.alert('Save your kitchen details first');
    if (!iName.trim() || !price) return Alert.alert('Enter item name and price');

    let photo_url: string | null = null;
    if (photo) {
      if (!photoB64) return Alert.alert('Photo problem', 'Please choose the photo again.');
      const path = `${uid}/${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('dish-photos')
        .upload(path, decode(photoB64), { contentType: 'image/jpeg' });
      if (upErr) return Alert.alert('Photo upload failed', upErr.message);
      photo_url = supabase.storage.from('dish-photos').getPublicUrl(path).data.publicUrl;
    }

    const { error } = await supabase.from('menu_items').insert({ cook_id: uid, name: iName.trim(), price, veg: iVeg, photo_url });
    if (error) return Alert.alert('Could not add', error.message);
    setIName(''); setIPrice(''); setPhoto(null); setPhotoB64(null); load();
  };

  const del = async (id: string) => {
    await supabase.from('menu_items').delete().eq('id', id);
    load();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding">
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={styles.title}>My Kitchen 👩‍🍳</Text>

        {saved && !approved && (
          <Text style={styles.waiting}>
            ⏳ Waiting for admin approval. Students can't see your kitchen yet.
          </Text>
        )}

        <Pressable style={styles.btn} onPress={() => router.push('/cook-orders' as any)}>
          <Text style={styles.btnText}>📋 View Orders</Text>
        </Pressable>

        <Text style={styles.label}>Kitchen name</Text>
        <TextInput {...reg('kname')} style={styles.input} value={kitchen.name} onChangeText={(v) => setKitchen({ ...kitchen, name: v })} placeholder="e.g. Lakshmi Aunty's Kitchen" />
        <Text style={styles.label}>Area</Text>
        {areasLoading ? (
          <Text style={styles.help}>Loading areas...</Text>
        ) : areas.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.areaChoices}>
              {areas.map((area) => (
                <Pressable
                  key={area.id}
                  style={[styles.areaChip, areaId === area.id && styles.areaChipSelected]}
                  onPress={() => {
                    setAreaId(area.id);
                    setKitchen((current) => ({ ...current, area: area.name }));
                  }}
                >
                  <Text style={[styles.areaChipText, areaId === area.id && styles.areaChipTextSelected]}>{area.name}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        ) : (
          <Text style={styles.help}>No areas are available. You can still enter your area name below.</Text>
        )}
        <TextInput
          {...reg('karea')}
          style={styles.input}
          value={kitchen.area}
          onChangeText={(v) => {
            setKitchen((current) => ({ ...current, area: v }));
            if (v !== (areas.find((area) => area.id === areaId)?.name ?? kitchen.area)) setAreaId(null);
          }}
          placeholder="Your area name"
        />
        <Text style={styles.label}>Speciality</Text>
        <TextInput {...reg('kspec')} style={styles.input} value={kitchen.speciality} onChangeText={(v) => setKitchen({ ...kitchen, speciality: v })} placeholder="e.g. North Karnataka meals" />

        <View style={styles.pickupCard}>
          <Text style={styles.section}>Pickup details</Text>
          <Text style={styles.help}>Students see only your area. Your exact address is shared only after you accept their order.</Text>
          <Text style={styles.label}>Address</Text>
          <TextInput
            {...reg('pickup-address')}
            style={styles.input}
            value={pickup.address}
            onChangeText={(address) => setPickup((current) => ({ ...current, address }))}
            placeholder="Your pickup address"
          />
          <Text style={styles.label}>Landmark</Text>
          <TextInput
            {...reg('pickup-landmark')}
            style={styles.input}
            value={pickup.landmark}
            onChangeText={(landmark) => setPickup((current) => ({ ...current, landmark }))}
            placeholder="Nearby landmark"
          />
          <Pressable
            style={[styles.locationBtn, locationBusy && { opacity: 0.6 }]}
            onPress={useCurrentLocation}
            disabled={locationBusy}
          >
            <Text style={styles.locationBtnText}>
              {locationBusy ? 'Getting location...' : pickupCoordinates ? 'Update my current location' : 'Use my current location'}
            </Text>
          </Pressable>
          {pickupCoordinates && <Text style={styles.help}>Current location saved.</Text>}
        </View>

        <View style={styles.rowBetween}>
          <Text style={styles.label}>Accepting orders today</Text>
          <Switch value={isOpen} onValueChange={toggleOpen} trackColor={{ true: colors.primary }} />
        </View>

        <Pressable style={styles.btn} onPress={saveKitchen}><Text style={styles.btnText}>Save Kitchen Details</Text></Pressable>

        <Text style={styles.section}>My Menu</Text>
        {items.length === 0 && <Text style={{ color: colors.muted }}>No items yet. Add your first dish below.</Text>}
        {items.map((m) => (
          <View key={m.id} style={styles.item}>
            {m.photo_url ? <Image source={{ uri: m.photo_url }} style={styles.thumb} /> : null}
            <Text style={{ flex: 1, color: colors.text }}>{m.veg ? '🟢' : '🔴'} {m.name}</Text>
            <Text style={styles.price}>₹{m.price}</Text>
            <Pressable onPress={() => del(m.id)}><Text style={{ fontSize: 18, marginLeft: 14 }}>🗑️</Text></Pressable>
          </View>
        ))}

        <Text style={styles.label}>Add a dish</Text>
        <TextInput {...reg('dish')} style={styles.input} value={iName} onChangeText={setIName} placeholder="Dish name" returnKeyType="next" />
        <TextInput {...reg('price')} style={styles.input} value={iPrice} onChangeText={setIPrice} keyboardType="number-pad" placeholder="Price in ₹" />

        <Pressable onPress={pickPhoto} style={{ marginTop: 8 }}>
          <Text style={{ color: colors.primary, fontWeight: '800' }}>{photo ? '📷 Change photo' : '📷 Add dish photo'}</Text>
        </Pressable>
        {photo && <Image source={{ uri: photo }} style={{ width: 120, height: 90, borderRadius: 10, marginTop: 8 }} />}

        <View style={styles.rowBetween}>
          <Text style={styles.label}>{iVeg ? '🟢 Veg' : '🔴 Non-veg'}</Text>
          <Switch value={iVeg} onValueChange={setIVeg} trackColor={{ true: 'green' }} />
        </View>
        <Pressable style={styles.btn} onPress={addItem}><Text style={styles.btnText}>Add to Menu</Text></Pressable>

        <Pressable onPress={signOut}><Text style={styles.logout}>Log Out</Text></Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 60 },
  title: { fontSize: 26, fontWeight: '800', color: colors.text, marginBottom: 10 },
  waiting: { color: 'orange', fontWeight: '700', marginBottom: 8 },
  label: { color: colors.muted, marginTop: 14, marginBottom: 6, fontSize: 13 },
  input: { backgroundColor: colors.card, borderRadius: 12, padding: 14, fontSize: 16, color: colors.text, marginBottom: 4 },
  help: { color: colors.muted, marginTop: 4, lineHeight: 19 },
  areaChoices: { flexDirection: 'row', gap: 8, paddingVertical: 6 },
  areaChip: { backgroundColor: colors.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  areaChipSelected: { backgroundColor: colors.primary },
  areaChipText: { color: colors.text, fontWeight: '700' },
  areaChipTextSelected: { color: '#fff' },
  pickupCard: { backgroundColor: colors.card, borderRadius: 14, padding: 14, marginTop: 18 },
  locationBtn: { backgroundColor: colors.primary, borderRadius: 12, padding: 13, marginTop: 12 },
  locationBtnText: { color: '#fff', textAlign: 'center', fontWeight: '800' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { backgroundColor: colors.primary, padding: 16, borderRadius: 14, marginTop: 16 },
  btnText: { color: '#fff', textAlign: 'center', fontWeight: '800', fontSize: 16 },
  section: { fontSize: 18, fontWeight: '700', marginTop: 30, marginBottom: 10, color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, padding: 14, borderRadius: 12, marginBottom: 8 },
  thumb: { width: 48, height: 48, borderRadius: 8, marginRight: 10 },
  price: { fontWeight: '700', color: colors.primary },
  logout: { color: 'red', textAlign: 'center', fontWeight: '700', marginTop: 30, marginBottom: 20, padding: 12 },
});