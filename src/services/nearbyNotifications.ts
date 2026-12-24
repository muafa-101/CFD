import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { supabase } from '@/lib/supabase';
import { haversineDistance, formatDistance } from '@/utils/haversine';

export const NEARBY_RADIUS_METERS = 2000;
const ANDROID_CHANNEL_ID = 'nearby-reports';
const NOTIFIED_IDS_KEY = '@cfd_notified_report_ids_v1';
const MAX_STORED_IDS = 100;

export interface NearbyReportPayload {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  user_id?: string | null;
}

let handlerConfigured = false;

export function configureNotifications(): void {
  if (Platform.OS === 'web' || handlerConfigured) return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  handlerConfigured = true;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Laporan Terdekat',
      description: 'Notifikasi saat ada laporan baru dalam radius 2 km dari lokasi Anda.',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#2A835F',
    });
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;

  if (!current.canAskAgain) return false;

  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

async function getNotifiedIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(NOTIFIED_IDS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

async function markReportNotified(reportId: string, existing: string[]): Promise<void> {
  try {
    const next = [...existing.filter((id) => id !== reportId), reportId].slice(-MAX_STORED_IDS);
    await AsyncStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

async function getCurrentUserCoords(): Promise<{ latitude: number; longitude: number } | null> {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status !== Location.PermissionStatus.GRANTED) {
    return null;
  }

  try {
    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown) {
      return {
        latitude: lastKnown.coords.latitude,
        longitude: lastKnown.coords.longitude,
      };
    }

    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
    };
  } catch {
    return null;
  }
}

export async function checkAndNotifyNearbyReport(
  report: NearbyReportPayload,
  currentUserId?: string
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (report.user_id && currentUserId && report.user_id === currentUserId) {
    return false;
  }

  if (typeof report.latitude !== 'number' || typeof report.longitude !== 'number') {
    return false;
  }

  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return false;

  const notifiedIds = await getNotifiedIds();
  if (notifiedIds.includes(report.id)) return false;

  const coords = await getCurrentUserCoords();
  if (!coords) return false;

  const distance = haversineDistance(
    coords.latitude,
    coords.longitude,
    report.latitude,
    report.longitude
  );

  if (distance > NEARBY_RADIUS_METERS) return false;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: `Laporan Baru di Sekitarmu (${formatDistance(distance)})`,
      body: report.title,
      sound: 'default',
      data: {
        route: '/reports',
        reportId: report.id,
      },
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
    },
    trigger: null,
  });

  await markReportNotified(report.id, notifiedIds);
  return true;
}

export function startNearbyReportWatcher(currentUserId: string): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }

  const channel = supabase
    .channel(`nearby-reports-${currentUserId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'reports',
      },
      (payload) => {
        const row = payload.new as NearbyReportPayload | null;
        if (!row?.id || !row?.title) return;
        checkAndNotifyNearbyReport(row, currentUserId).catch((err) => {
          console.warn('[NearbyNotifications] Gagal memproses notifikasi:', err);
        });
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
