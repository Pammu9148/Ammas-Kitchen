import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useProfile } from '../profileContext';
import { supabase } from '../supabase';
import { colors } from '../theme';
import { useOrdering } from '../useOrdering';

type Area = { id: string; name: string; lat: number | null; lng: number | null; sort_order: number };
type Rating = { cook_id: string; avg_rating: number; review_count: number };
type CookRow = {
  id: string;
  name: string;
  speciality: string | null;
  area: string | null;
  area_id: string | null;
  is_open: boolean;
  area_details: Area | Area[] | null;
};
type Cook = Omit<CookRow, 'area_details'> & {
  areaDetails: Area | null;
  rating: Rating | null;
  distanceKm: number | null;
};
type Coordinates = { latitude: number; longitude: number };

function haversineDistanceKm(from: Coordinates, to: { lat: number; lng: number }) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDifference = radians(to.lat - from.latitude);
  const longitudeDifference = radians(to.lng - from.longitude);
  const a = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.lat))
    * Math.sin(longitudeDifference / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return 6371 * 2 * Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA));
}

export default function Home() {
  const router = useRouter();
  const ordering = useOrdering();
  const { role, roleReady, session } = useProfile();
  const [cooks, setCooks] = useState<Cook[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nearMe, setNearMe] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [studentLocation, setStudentLocation] = useState<Coordinates | null>(null);
  const [nearMeMessage, setNearMeMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cookResult, areaResult, ratingResult] = await Promise.all([
        supabase.from('cooks')
          .select('*, area_details:areas(id, name, lat, lng)')
          .order('created_at', { ascending: false }),
        supabase.from('areas')
          .select('id, name, lat, lng, sort_order')
          .order('sort_order', { ascending: true }),
        supabase.from('cook_ratings').select('cook_id, avg_rating, review_count'),
      ]);

      const errors: string[] = [];
      if (cookResult.error) errors.push('Cooks problem: ' + cookResult.error.message);
      if (areaResult.error) {
        errors.push('Areas problem: ' + areaResult.error.message);
        setAreas([]);
      } else {
        setAreas(areaResult.data ?? []);
      }
      if (ratingResult.error) errors.push('Ratings problem: ' + ratingResult.error.message);

      const ratingsByCook = new Map<string, Rating>();
      for (const rating of ratingResult.data ?? []) {
        ratingsByCook.set(rating.cook_id, rating);
      }
      if (cookResult.error) {
        setCooks([]);
      } else {
        setCooks((cookResult.data ?? []).map((cook): Cook => {
          const areaDetails = Array.isArray(cook.area_details)
            ? cook.area_details[0] ?? null
            : cook.area_details ?? null;
          return {
            ...cook,
            areaDetails,
            rating: ratingsByCook.get(cook.id) ?? null,
            distanceKm: null,
          };
        }));
      }
      setError(errors.join('\n'));
    } catch (error: unknown) {
      setError('Network problem: ' + (error instanceof Error ? error.message : String(error)));
    } finally {
      setLoading(false);
    }
  }, []);

  const toggleNearMe = async () => {
    if (nearMe) {
      setNearMe(false);
      setStudentLocation(null);
      setNearMeMessage('');
      return;
    }

    setLocationBusy(true);
    setNearMeMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setNearMeMessage('Location permission was denied. Showing cooks in the usual order.');
        return;
      }

      const position = await Location.getCurrentPositionAsync({});
      setStudentLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      setNearMe(true);
    } catch (error: unknown) {
      setStudentLocation(null);
      setNearMe(false);
      const details = error instanceof Error ? error.message : String(error);
      setNearMeMessage(`Could not get your location. Showing cooks in the usual order. ${details}`);
    } finally {
      setLocationBusy(false);
    }
  };

  const visibleCooks = useMemo(() => {
    const filtered = cooks.filter((cook) => !selectedAreaId || cook.area_id === selectedAreaId);
    if (!nearMe || !studentLocation) return filtered;

    return filtered
      .map((cook) => {
        const area = cook.areaDetails;
        const distanceKm = area && area.lat != null && area.lng != null
          ? haversineDistanceKm(studentLocation, { lat: area.lat, lng: area.lng })
          : null;
        return {
          ...cook,
          distanceKm,
        };
      })
      .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }, [cooks, nearMe, selectedAreaId, studentLocation]);

  // send each role to its own screen, but only after the role is really loaded
  useEffect(() => {
    if (!roleReady) return;
    if (role === 'cook') router.replace('/cook-home' as any);
    else if (role === 'admin') router.replace('/admin' as any);
    else if (role === 'delivery') router.replace('/delivery' as any);
  }, [role, roleReady]);

  useEffect(() => {
    if (session && roleReady && role === 'customer') load();
  }, [session, roleReady, role, load]);

  if (!roleReady) {
    return (
      <View style={styles.container}>
        <Text style={styles.meta}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Pressable style={{ position: 'absolute', top: 55, right: 20, zIndex: 1 }} onPress={() => router.push('/profile' as any)}>
        <Text style={{ fontSize: 28 }}>👤</Text>
      </Pressable>
      <Pressable style={{ position: 'absolute', top: 55, right: 64, zIndex: 1 }} onPress={() => router.push('/orders' as any)}>
        <Text style={{ fontSize: 28 }}>🧾</Text>
      </Pressable>

      <Text style={styles.small}>Delivering to</Text>
      <Text style={styles.location}>Belgaum, Karnataka</Text>
      <Text style={styles.title}>Home food, made with love</Text>

      {ordering && (
        <View style={[styles.banner, { backgroundColor: ordering.open ? '#E7F6EC' : '#FDECEA' }]}>
          <Text style={{ fontWeight: '700', color: colors.text }}>
            {ordering.open ? '🟢 Orders are open' : '🔴 Orders are closed right now'}
          </Text>
          <Text style={styles.meta}>{ordering.text}</Text>
        </View>
      )}

      <View style={styles.filterHeader}>
        <Text style={styles.filterLabel}>Browse by area</Text>
        <Pressable
          style={[styles.nearMeButton, nearMe && styles.nearMeButtonActive]}
          onPress={toggleNearMe}
          disabled={locationBusy}
        >
          <Text style={[styles.nearMeText, nearMe && styles.nearMeTextActive]}>
            {locationBusy ? 'Finding...' : nearMe ? 'Near me on' : '📍 Near me'}
          </Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.areaScroll}>
        <View style={styles.areaChoices}>
          <Pressable
            style={[styles.areaChip, selectedAreaId === null && styles.areaChipSelected]}
            onPress={() => setSelectedAreaId(null)}
          >
            <Text style={[styles.areaChipText, selectedAreaId === null && styles.areaChipTextSelected]}>All</Text>
          </Pressable>
          {areas.map((area) => (
            <Pressable
              key={area.id}
              style={[styles.areaChip, selectedAreaId === area.id && styles.areaChipSelected]}
              onPress={() => setSelectedAreaId(area.id)}
            >
              <Text style={[styles.areaChipText, selectedAreaId === area.id && styles.areaChipTextSelected]}>
                {area.name}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      {!!nearMeMessage && <Text style={styles.locationMessage}>{nearMeMessage}</Text>}

      {!!error && <Text style={styles.error}>{error}</Text>}

      <FlatList
        data={visibleCooks}
        keyExtractor={(c) => c.id}
        refreshing={loading}
        onRefresh={load}
        ListEmptyComponent={() =>
          loading ? null : (
            <Text style={styles.meta}>
              {selectedAreaId ? 'No cooks found in this area.' : 'No home cooks are available yet. Pull down to refresh.'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => router.push(`/cook/${item.id}` as any)}>
            <Text style={styles.emoji}>👩‍🍳</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.meta}>{item.speciality}</Text>
              <Text style={styles.meta}>📍 {item.areaDetails?.name ?? item.area}</Text>
              {nearMe && item.distanceKm != null && (
                <Text style={styles.meta}>about {item.distanceKm.toFixed(1)} km</Text>
              )}
              <Text style={styles.meta}>
                {item.rating ? `⭐ ${item.rating.avg_rating} (${item.rating.review_count})` : '⭐ New'}
              </Text>
            </View>
            <Text style={{ color: item.is_open ? 'green' : 'red' }}>{item.is_open ? 'Open' : 'Closed'}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 20, paddingTop: 60 },
  small: { color: colors.muted, fontSize: 12 },
  location: { color: colors.text, fontSize: 16, fontWeight: '600' },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', marginVertical: 20 },
  banner: { padding: 12, borderRadius: 12, marginBottom: 12 },
  filterHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  filterLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
  nearMeButton: { backgroundColor: colors.card, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  nearMeButtonActive: { backgroundColor: colors.primary },
  nearMeText: { color: colors.primary, fontWeight: '700' },
  nearMeTextActive: { color: '#fff' },
  areaScroll: { flexGrow: 0, marginBottom: 8 },
  areaChoices: { flexDirection: 'row', gap: 8 },
  areaChip: { backgroundColor: colors.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  areaChipSelected: { backgroundColor: colors.primary },
  areaChipText: { color: colors.text, fontWeight: '700' },
  areaChipTextSelected: { color: '#fff' },
  locationMessage: { color: colors.muted, marginBottom: 8 },
  error: { color: 'red', fontWeight: '700', marginBottom: 6 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, padding: 16, borderRadius: 16, marginBottom: 12 },
  emoji: { fontSize: 36 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted, marginTop: 3 },
});