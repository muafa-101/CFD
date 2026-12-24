import { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  Platform,
  KeyboardAvoidingView,
  TouchableOpacity,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { AppBackground } from "@/components/AppBackground";
import {
  AnimatedPressableScale,
  AnimatedCardEntrance,
} from "@/components/AnimatedUI";

const logoSource = require("../../assets/LOGO CFD.png");

export default function SignUpPage() {
  const { horizontalPadding } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSignUp = async () => {
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || !password || !confirmPassword) {
      Alert.alert("Data Belum Lengkap", "Semua kolom wajib diisi.");
      return;
    }

    if (password.length < 6) {
      Alert.alert("Password Terlalu Pendek", "Password minimal 6 karakter.");
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert("Password Tidak Cocok", "Konfirmasi password harus sama.");
      return;
    }

    try {
      setIsLoading(true);
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
          },
        },
      });

      if (error) {
        Alert.alert("Gagal Mendaftar", error.message);
        return;
      }

      if (!data.session) {
        router.replace("/sign-in");
      }
      // When data.session exists, RootLayout's onAuthStateChange redirects to "/"
    } catch (err: any) {
      Alert.alert("Gagal Mendaftar", err?.message ?? "Terjadi kesalahan saat mendaftar.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppBackground>
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
      >
        <ScrollView
          contentContainerStyle={[
            styles.contentContainer,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(insets.bottom + 24, 36),
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <AnimatedCardEntrance index={0} style={styles.inner}>
            <AnimatedPressableScale
              style={styles.backButton}
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/sign-in")
              }
              accessibilityLabel="Kembali ke halaman masuk"
            >
              <Text style={styles.backButtonText}>← Kembali</Text>
            </AnimatedPressableScale>

            <View style={styles.header}>
              <Image
                source={logoSource}
                style={styles.logoImage}
                contentFit="contain"
              />
              <Text style={styles.title}>Daftar Akun</Text>
              <Text style={styles.subtitle}>
                Buat akun baru untuk mulai mengirim dan memantau laporan kota
              </Text>
            </View>

            <View style={styles.form}>
              <Text style={styles.label}>Nama Lengkap</Text>
              <TextInput
                style={styles.input}
                placeholder="Nama lengkap Anda"
                placeholderTextColor="rgba(255, 255, 255, 0.55)"
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
              />

              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                placeholder="nama@email.com"
                placeholderTextColor="rgba(255, 255, 255, 0.55)"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
              />

              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  placeholder="Minimal 6 karakter"
                  placeholderTextColor="rgba(255, 255, 255, 0.55)"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  textContentType="newPassword"
                />
                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowPassword((prev) => !prev)}
                >
                  <Text style={styles.eyeText}>
                    {showPassword ? "Sembunyi" : "Lihat"}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Konfirmasi Password</Text>
              <TextInput
                style={styles.input}
                placeholder="Ulangi password"
                placeholderTextColor="rgba(255, 255, 255, 0.55)"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                textContentType="newPassword"
              />

              <AnimatedPressableScale
                style={[styles.primaryButton, isLoading && styles.buttonDisabled]}
                onPress={handleSignUp}
                disabled={isLoading}
                accessibilityLabel="Daftar akun baru"
              >
                <Text style={styles.primaryButtonText}>
                  {isLoading ? "MEMPROSES..." : "DAFTAR"}
                </Text>
              </AnimatedPressableScale>
            </View>

            <View style={styles.footer}>
              <Text style={styles.footerText}>Sudah punya akun? </Text>
              <TouchableOpacity onPress={() => router.replace("/sign-in")}>
                <Text style={styles.footerLink}>Masuk</Text>
              </TouchableOpacity>
            </View>
          </AnimatedCardEntrance>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
  keyboardAvoiding: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
    justifyContent: "center",
    paddingTop: 16,
  },
  inner: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 8,
  },
  backButtonText: {
    color: "#78B89B",
    fontSize: 16,
    fontWeight: "600",
  },
  header: {
    alignItems: "center",
    marginBottom: 24,
  },
  logoImage: {
    width: 84,
    height: 84,
    marginBottom: 14,
  },
  title: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: 6,
  },
  subtitle: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  form: {
    backgroundColor: "#12544F",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.3)",
    padding: 20,
  },
  label: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: "#2A835F",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#78B89B",
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: "#fff",
    fontSize: 15,
    marginBottom: 8,
  },
  passwordWrap: {
    position: "relative",
    justifyContent: "center",
  },
  passwordInput: {
    paddingRight: 80,
  },
  eyeButton: {
    position: "absolute",
    right: 12,
    top: 14,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  eyeText: {
    color: "#E5FFFF",
    fontSize: 12,
    fontWeight: "bold",
  },
  primaryButton: {
    backgroundColor: "#2A835F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 30,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 18,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#fff",
    letterSpacing: 1.2,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 22,
  },
  footerText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 14,
  },
  footerLink: {
    color: "#78B89B",
    fontSize: 14,
    fontWeight: "bold",
  },
});
