import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

// Skip browser storage during Expo Router web server/manifest rendering (Node.js)
const isWebServer = Platform.OS === 'web' && typeof window === 'undefined';

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
        storage: isWebServer ? undefined : AsyncStorage,
        persistSession: !isWebServer,
        autoRefreshToken: !isWebServer,
        detectSessionInUrl: false,
    },
});