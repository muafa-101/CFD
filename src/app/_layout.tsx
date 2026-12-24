import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Platform, View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  configureNotifications,
  ensureNotificationPermission,
  startNearbyReportWatcher,
} from "@/services/nearbyNotifications";

const logoSource = require("../../assets/LOGO CFD.png");

configureNotifications();

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);
  const segments = useSegments();
  const lastHandledResponseIdRef = useRef<string | null>(null);
  const lastNotificationResponse = Notifications.useLastNotificationResponse();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setInitialized(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!initialized) return;

    const inAuthGroup =
      segments[0] === "sign-in" || segments[0] === "sign-up";

    if (!session && !inAuthGroup) {
      router.replace("/sign-in");
    } else if (session && inAuthGroup) {
      router.replace("/");
    }
  }, [initialized, session, segments]);

  // Mulai pemantauan laporan baru terdekat (<= 2 km) saat user sudah login
  useEffect(() => {
    if (!initialized || !session || Platform.OS === "web") return;

    let stopWatcher: (() => void) | undefined;
    let active = true;

    ensureNotificationPermission().catch(() => {});
    stopWatcher = startNearbyReportWatcher(session.user.id);

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        if (!active) return;
        const responseId = response.notification.request.identifier;
        if (lastHandledResponseIdRef.current === responseId) return;
        lastHandledResponseIdRef.current = responseId;

        const route = response.notification.request.content.data?.route;
        if (route === "/reports") {
          router.push("/reports");
        }
      }
    );

    return () => {
      active = false;
      stopWatcher?.();
      responseSub.remove();
    };
  }, [initialized, session]);

  // Tangani tap notifikasi saat aplikasi baru dibuka dari kondisi tertutup (cold start)
  useEffect(() => {
    if (
      !initialized ||
      !session ||
      Platform.OS === "web" ||
      !lastNotificationResponse
    ) {
      return;
    }

    const responseId =
      lastNotificationResponse.notification.request.identifier;
    if (lastHandledResponseIdRef.current === responseId) return;

    const route =
      lastNotificationResponse.notification.request.content.data?.route;
    if (route === "/reports") {
      lastHandledResponseIdRef.current = responseId;
      router.push("/reports");
    }
  }, [initialized, session, lastNotificationResponse]);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {initialized ? (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#092328" },
            animation: "slide_from_right",
          }}
        />
      ) : (
        <View
          style={{
            flex: 1,
            backgroundColor: "#092328",
            justifyContent: "center",
            alignItems: "center",
            gap: 20,
          }}
        >
          <Image
            source={logoSource}
            style={{ width: 96, height: 96 }}
            resizeMode="contain"
          />
          <ActivityIndicator size="large" color="#2A835F" />
        </View>
      )}
    </SafeAreaProvider>
  );
}
