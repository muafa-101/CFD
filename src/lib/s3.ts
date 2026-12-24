import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from './supabase';


export const BUCKET_NAME = "cfd"

export interface UploadResult {
    key: string; // relative path saved to Postgres
    publicUrl: string;
}

export interface UploadOptions {
    bucket: string;
    folder: string; // e.g. userId or 'dashboard'
    contentType?: string;
    upsert?: boolean;
}

export async function removeStorageObject(bucket: string, key: string): Promise<void> {
    const cleanKey = key.replace(/^\/+|\/+$/g, '');
    const { error } = await supabase.storage.from(bucket).remove([cleanKey]);
    if (error) throw error;
}

// Higher-order function: binds bucket/folder once for a feature or screen
export function createStorageUploader(defaults: UploadOptions) {
    return async function uploadLocalFile(
        localUri: string,
        override?: Partial<UploadOptions>
    ): Promise<UploadResult> {
        const opts = { ...defaults, ...override };
        const ext = inferExtension(localUri, opts.contentType);
        const contentType = opts.contentType ?? inferMimeType(ext);
        const key = `${trimSlashes(opts.folder)}/${Date.now()}-${randomId()}.${ext}`;

        const base64 = await FileSystem.readAsStringAsync(localUri, {
            encoding: FileSystem.EncodingType.Base64,
        });

        const { error } = await supabase.storage
            .from(opts.bucket)
            .upload(key, decode(base64), {
                contentType,
                upsert: opts.upsert ?? false,
            });

        if (error) throw error;

        const { data } = supabase.storage.from(opts.bucket).getPublicUrl(key);

        return { key, publicUrl: data.publicUrl };
    };
}

export function resolveReportImageUri(
    imageUriOrKey: string | null | undefined,
    isOffline?: boolean
): string | undefined {
    if (!imageUriOrKey) return undefined;

    if (
        isOffline ||
        imageUriOrKey.startsWith('file://') ||
        imageUriOrKey.startsWith('content://') ||
        imageUriOrKey.startsWith('http://') ||
        imageUriOrKey.startsWith('https://')
    ) {
        return imageUriOrKey;
    }

    return resolveStoragePublicUrl(BUCKET_NAME, imageUriOrKey) ?? undefined;
}

export function resolveStoragePublicUrl(bucket: string, key: string | null | undefined): string | null {
    if (!key) return null;
    return supabase.storage.from(bucket).getPublicUrl(trimSlashes(key)).data.publicUrl;
}

function inferExtension(uri: string, mime?: string): string {
    if (mime?.includes('png')) return 'png';
    if (mime?.includes('webp')) return 'webp';
    const match = uri.split('?')[0].match(/\.([a-zA-Z0-9]+)$/);
    return match ? match[1].toLowerCase() : 'jpg';
}

function inferMimeType(ext: string): string {
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return 'image/jpeg';
}

function trimSlashes(value: string): string {
    return value.replace(/^\/+|\/+$/g, '');
}

function randomId(): string {
    return Math.random().toString(36).slice(2, 10);
}