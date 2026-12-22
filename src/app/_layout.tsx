import { useEffect, useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

const logoSource = require("../../assets/LOGO CFD.png");

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);
  const segments = useSegments();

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
