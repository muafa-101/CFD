import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from "@/lib/supabase";

/**
 * Service laporan kejadian terintegrasi dengan Supabase dan cache AsyncStorage.
 */

const REPORTS_CACHE_KEY = '@supabase_reports_cache_v1';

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

export async function fetchReportsFromSupabase(): Promise<Report[]> {
  const { data, error } = await supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false });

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

    const rawCache = await AsyncStorage.getItem(REPORTS_CACHE_KEY);
    if (!rawCache) {
      return { reports: [], usingCache: true };
    }

    const cachedReports: Report[] = JSON.parse(rawCache).map((item: any) => ({
      ...item,
      createdAt: new Date(item.createdAt),
    }));

    return {
      reports: cachedReports,
      usingCache: true,
    };
  }
}

export async function createReportInSupabase(
    report: Omit<Report, 'id' | 'createdAt' | 'userId'>
): Promise<void> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error('Anda harus login terlebih dahulu untuk mengirim laporan.');
  }

  const { error } = await supabase.from('reports').insert({
    title: report.title,
    description: report.description,
    latitude: report.latitude,
    longitude: report.longitude,
    image_uri: report.imageUri ?? null,
    user_id: user.id,
  });

  if (error) {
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
