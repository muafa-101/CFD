import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from "@/lib/supabase";
import {BUCKET_NAME, createStorageUploader, removeStorageObject} from "@/lib/s3";

/**
 * Service laporan kejadian terintegrasi dengan Supabase dan cache AsyncStorage.
 */

const REPORTS_CACHE_KEY = '@supabase_reports_cache_v1';
const REQUEST_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: PromiseLike<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Koneksi ke server melebihi batas waktu.'));
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface Report {
  id: string;
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  createdAt: Date;
  imageUri?: string;
  userId?: string;
}

const uploadReportMedia = createStorageUploader({
  bucket: BUCKET_NAME,
  folder: 'images',
  upsert: false,
});

export async function getCachedReports(): Promise<Report[]> {
  try {
    const rawCache = await AsyncStorage.getItem(REPORTS_CACHE_KEY);
    if (!rawCache) return [];
    return JSON.parse(rawCache).map((item: any) => ({
      ...item,
      createdAt: new Date(item.createdAt),
    }));
  } catch {
    return [];
  }
}

export async function fetchReportsFromSupabase(): Promise<Report[]> {
  const { data, error } = await withTimeout(
    supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false })
  );

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    latitude: row.latitude,
    longitude: row.longitude,
    createdAt: new Date(row.created_at),
    imageUri: row.image_uri ?? undefined,
    userId: row.user_id ?? undefined,
  }));
}

export async function loadReportsWithCache(): Promise<{
  reports: Report[];
  usingCache: boolean;
}> {
  try {
    // 1. Online: fetch fresh rows and save to cache
    const freshReports = await fetchReportsFromSupabase();
    await AsyncStorage.setItem(REPORTS_CACHE_KEY, JSON.stringify(freshReports));

    return {
      reports: freshReports,
      usingCache: false,
    };
  } catch (err) {
    // 2. Offline / error: read directly from AsyncStorage cache
    console.warn('Offline or fetch failed, reading from cache:', err);
    return {
      reports: await getCachedReports(),
      usingCache: true,
    };
  }
}

export async function createReportInSupabase(
    report: Omit<Report, 'id' | 'createdAt' | 'userId'> & { imageMimeType?: string }
): Promise<void> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Anda harus login terlebih dahulu untuk mengirim laporan.');
  }

  let uploadedKey: string | null = null;

  try {
    if (report.imageUri) {
      const { key } = await uploadReportMedia(report.imageUri, {
        folder: `${user.id}/reports`, // matches RLS (storage.foldername(name))[1] = auth.uid()
        contentType: report.imageMimeType ?? 'image/jpeg',
      });
      uploadedKey = key;
    }

    const { error } = await supabase.from('reports').insert({
      title: report.title,
      description: report.description,
      latitude: report.latitude,
      longitude: report.longitude,
      image_uri: uploadedKey,
      user_id: user.id,
    });

    if (error) {
      throw error;
    }
  } catch (error) {
    if (uploadedKey) {
      await removeStorageObject(BUCKET_NAME, uploadedKey).catch(() => {});
    }
    throw error;
  }
}

/**
 * Memformat waktu relatif dari tanggal pembuatan laporan.
 */
export function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMinutes < 1) return 'Baru saja';
  if (diffMinutes < 60) return `${diffMinutes} menit yang lalu`;
  if (diffHours < 24) return `${diffHours} jam yang lalu`;
  if (diffDays === 1) return 'Kemarin';
  if (diffDays < 7) return `${diffDays} hari yang lalu`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} minggu yang lalu`;
  return `${Math.floor(diffDays / 30)} bulan yang lalu`;
}
