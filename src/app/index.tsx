import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Modal,
  Alert,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { router, useFocusEffect } from "expo-router";
import { useLocationTracking } from "@/hooks/useLocationTracking";
import { useJustInTimePermissions } from "@/hooks/useJustInTimePermissions";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { AppBackground } from "@/components/AppBackground";
import { haversineDistance, formatDistance } from "@/utils/haversine";
import { Report, loadReportsWithCache, formatRelativeTime } from "@/data/reports";
import { supabase } from "@/lib/supabase";
import {
  AnimatedPressableScale,
  AnimatedCardEntrance,
  AnimatedPulseDot,
} from "@/components/AnimatedUI";
import { MapSkeleton, ReportListSkeleton } from "@/components/SkeletonLoader";
import {
  initDefaultCredentialsIfNeeded,
  maskNIK,
  maskToken,
  UserCredentials,
  isSecureStoreSupported,
} from "@/services/secureStorage";
import {
  getOfflineReports,
  getSandboxStats,
  deleteMediaFromSandbox,
  formatBytes,
  LocalReport,
  SandboxStats,
} from "@/services/sandboxStorage";

const logoSource = require("../../assets/LOGO CFD.png");

/**
 * Landing Page - Halaman utama aplikasi pelaporan kerusakan kota.
 *
 * Pertemuan 10: Milestone 2 — Offline-First Architecture & Secure Storage Integration
 * 1. Integrasi expo-secure-store untuk enkripsi data sensitif (Token/NIK/Kredensial) ✓
 * 2. Integrasi expo-file-system (documentDirectory) untuk penanganan dokumen/media sandbox ✓
 * 3. Penanganan Runtime Permissions (Kamera/Lokasi/Storage) berbasis alur Just-In-Time ✓
 */
export default function LandingPage() {
  const { location, errorMsg, isTracking, distanceInterval, startTracking } =
    useLocationTracking();
  const { requestLocationJIT } = useJustInTimePermissions();
  const { useTwoColumns, horizontalPadding, mapHeight } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const [userCreds, setUserCreds] = useState<UserCredentials | null>(null);
  const [authUserName, setAuthUserName] = useState<string | null>(null);
  const [authUserEmail, setAuthUserEmail] = useState<string | null>(null);
  const [offlineReports, setOfflineReports] = useState<LocalReport[]>([]);
  const [sandboxStats, setSandboxStats] = useState<SandboxStats | null>(null);
  const [isHardwareBacked, setIsHardwareBacked] = useState(false);
  const [supabaseReports, setSupabaseReports] = useState<Report[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(true);

  const loadReports = useCallback(async () => {
    try {
      const result = await loadReportsWithCache();
      setSupabaseReports(result.reports);
    } finally {
      setIsLoadingReports(false);
    }
  }, []);

  useFocusEffect(
      useCallback(() => {
        loadReports();
      }, [loadReports])
  );

  useEffect(() => {
    const channel = supabase
        .channel('public-reports-realtime')
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'reports' },
            () => {
              loadReports();
            }
        )
        .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadReports]);

  // Modal State
  const [showSecureModal, setShowSecureModal] = useState(false);
  const [showFullNIK, setShowFullNIK] = useState(false);
  const [showFullToken, setShowFullToken] = useState(false);

  // Muat kredensial aman & statistik saat mount
  useEffect(() => {
    async function loadSecurityInfo() {
      const creds = await initDefaultCredentialsIfNeeded();
      setUserCreds(creds);
      const supported = await isSecureStoreSupported();
      setIsHardwareBacked(supported);
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setAuthUserEmail(data.user.email ?? null);
        setAuthUserName(
          (data.user.user_metadata?.full_name as string | undefined) ??
            data.user.email?.split("@")[0] ??
            null
        );
      }
    }
    loadSecurityInfo();
  }, []);

  const handleSignOut = () => {
    Alert.alert("Keluar", "Apakah Anda yakin ingin keluar dari akun?", [
      { text: "Batal", style: "cancel" },
      {
        text: "Keluar",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase.auth.signOut();
          if (error) {
            Alert.alert("Gagal Keluar", error.message);
            return;
          }
          router.replace("/sign-in");
        },
      },
    ]);
  };

  // Refresh laporan offline & sandbox stats setiap kali halaman mendapatkan fokus
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      async function refreshOfflineData() {
        const reports = await getOfflineReports();
        const stats = await getSandboxStats();
        if (isMounted) {
          setOfflineReports(reports);
          setSandboxStats(stats);
        }
      }
      refreshOfflineData();
      return () => {
        isMounted = false;
      };
    }, [])
  );

  // Inisialisasi tracking lokasi secara cerdas / JIT
  const handleEnableLocationJIT = async () => {
    const granted = await requestLocationJIT(true);
    if (granted) {
      await startTracking();
    }
  };

  // Otomatis tracking jika izin sudah pernah diberikan sebelumnya
  useEffect(() => {
    startTracking();
  }, [startTracking]);

  // Hapus laporan offline tertentu
  const handleDeleteOfflineReport = async (report: LocalReport) => {
    Alert.alert(
      "Hapus Laporan Offline",
      `Hapus "${report.title}" beserta media dari sandbox?`,
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Hapus",
          style: "destructive",
          onPress: async () => {
            if (report.mediaUri) {
              await deleteMediaFromSandbox(report.mediaUri);
            }
            const updated = await getOfflineReports();
            const filtered = updated.filter((r) => r.id !== report.id);
            // Simpan ulang ke sandbox
            const FileSystem = await import("expo-file-system/legacy");
            if (FileSystem.documentDirectory) {
              await FileSystem.writeAsStringAsync(
                `${FileSystem.documentDirectory}cfd_sandbox/offline_reports.json`,
                JSON.stringify(filtered, null, 2),
                { encoding: FileSystem.EncodingType.UTF8 }
              );
            }
            setOfflineReports(filtered);
            const stats = await getSandboxStats();
            setSandboxStats(stats);
          },
        },
      ]
    );
  };

  // Gabungkan laporan bawaan dan laporan offline dari Scoped Storage
  const allReports = [
    ...offlineReports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      latitude: r.latitude,
      longitude: r.longitude,
      createdAt: new Date(r.createdAt),
      imageUri: r.mediaUri,
      isOffline: true,
      authorNIKMasked: r.authorNIKMasked,
      mediaFilename: r.mediaFilename,
      mediaSize: r.mediaSize,
    })),
    ...supabaseReports.map((r) => ({
      ...r,
      isOffline: false,
      authorNIKMasked: undefined,
      mediaFilename: undefined,
      mediaSize: undefined,
    })),
  ];

  // Hitung jarak dari user ke setiap laporan menggunakan Haversine
  const reportsWithDistance = allReports.map((report) => {
    const distance =
      location
        ? haversineDistance(
            location.latitude,
            location.longitude,
            report.latitude,
            report.longitude
          )
        : null;
    return { ...report, distance };
  });

  return (
    <AppBackground>
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: 16,
            paddingBottom: Math.max(insets.bottom + 24, 36),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandRow}>
          <Image
            source={logoSource}
            style={styles.brandLogo}
            contentFit="contain"
          />
          <Text style={styles.brandTitle}>CFD</Text>
        </View>
        <View style={useTwoColumns ? styles.twoColumnRow : styles.singleColumn}>
          {/* ===== Kolom Kiri (atau Atas di Portrait): User Info, Map, Sandbox ===== */}
          <View style={useTwoColumns ? styles.leftColumn : undefined}>
            {/* ===== Deliverable 1: Informasi User & Status SecureStore ===== */}
            <AnimatedPressableScale
              style={styles.userCard}
              onPress={() => setShowSecureModal(true)}
              accessibilityLabel="Informasi pengguna dan status SecureStore"
            >
              <View style={styles.userAvatar}>
                <Text style={styles.userAvatarText}>👤</Text>
              </View>
              <View style={styles.userInfo}>
                <View style={styles.userNameRow}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {authUserName ?? (userCreds ? userCreds.name : "Pengguna")}
                  </Text>
                  <TouchableOpacity
                    style={styles.logoutPill}
                    onPress={handleSignOut}
                    accessibilityLabel="Keluar dari akun"
                  >
                    <Text style={styles.logoutPillText}>Keluar</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.userNikText} numberOfLines={1}>
                  {authUserEmail ??
                    `NIK: ${userCreds ? maskNIK(userCreds.nik) : "317101******0001"}`}
                </Text>
                {isTracking ? (
                  <View style={styles.trackingBadgeRow}>
                    <AnimatedPulseDot color="#2ecc71" size={8} active />
                    <Text style={styles.trackingBadge}>
                      GPS Aktif • Interval: {distanceInterval}m
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.trackingInactiveBadge}>
                    ⚠️ GPS belum aktif (Ketuk untuk izin JIT)
                  </Text>
                )}
              </View>
            </AnimatedPressableScale>

            {/* Banner JIT jika lokasi belum aktif */}
            {!location && !isTracking && (
              <AnimatedPressableScale
                style={styles.jitLocationBanner}
                onPress={handleEnableLocationJIT}
              >
                <Text style={styles.jitBannerIcon}>📍</Text>
                <View style={styles.jitBannerTextWrap}>
                  <Text style={styles.jitBannerTitle}>
                    Aktifkan Lokasi (Just-In-Time)
                  </Text>
                  <Text style={styles.jitBannerDesc}>
                    Ketuk untuk memberikan izin lokasi dan menampilkan peta real-time
                  </Text>
                </View>
              </AnimatedPressableScale>
            )}

            {/* ===== Peta Lokasi User (react-native-maps) ===== */}
            <View style={[styles.mapContainer, { height: mapHeight }]}>
              {location ? (
                <MapView
                  style={styles.map}
                  provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
                  initialRegion={{
                    latitude: location.latitude,
                    longitude: location.longitude,
                    latitudeDelta: 0.015,
                    longitudeDelta: 0.015,
                  }}
                  region={{
                    latitude: location.latitude,
                    longitude: location.longitude,
                    latitudeDelta: 0.015,
                    longitudeDelta: 0.015,
                  }}
                  showsUserLocation
                  showsMyLocationButton
                >
                  {/* Custom Markers untuk semua laporan (bawaan & offline sandbox) */}
                  {allReports.map((report) => (
                    <Marker
                      key={report.id}
                      coordinate={{
                        latitude: report.latitude,
                        longitude: report.longitude,
                      }}
                      title={report.title}
                      description={
                        report.isOffline
                          ? `[Offline Sandbox] ${report.description}`
                          : report.description
                      }
                      pinColor={report.isOffline ? "#2ecc71" : "#e74c3c"}
                    />
                  ))}
                </MapView>
              ) : errorMsg ? (
                <View style={styles.mapPlaceholder}>
                  <TouchableOpacity
                    onPress={handleEnableLocationJIT}
                    style={styles.errorContainer}
                  >
                    <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
                    <Text style={styles.retryText}>Ketuk untuk Izinkan Lokasi</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <MapSkeleton height={mapHeight} />
              )}
            </View>

            {/* ===== Informasi Tracking (Debug & Info) ===== */}
            {location && (
              <View style={styles.locationDebug}>
                <Text style={styles.debugText}>
                  📍 {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                </Text>
                <Text style={styles.debugText}>
                  🎯 Akurasi: {location.accuracy?.toFixed(0) ?? "-"}m | ⚡ Speed:{" "}
                  {location.speed?.toFixed(1) ?? "0"} m/s
                </Text>
                <Text style={styles.debugText}>
                  📏 Distance Interval: {distanceInterval}m (adaptif)
                </Text>
              </View>
            )}

          </View>

          {/* ===== Kolom Kanan (atau Bawah di Portrait): Daftar Laporan & Aksi ===== */}
          <View style={useTwoColumns ? styles.rightColumn : undefined}>
            {/* ===== Section Laporan Terbaru (Gabungan Bawaan + Offline Sandbox) ===== */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Laporan Terbaru</Text>
              <Text style={styles.sectionBadge}>
                {allReports.length} Laporan ({offlineReports.length} Offline)
              </Text>
            </View>

            {isLoadingReports && allReports.length === 0 ? (
              <ReportListSkeleton count={3} />
            ) : (
              reportsWithDistance
                .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
                .slice(0, 3)
                .map((report, idx) => (
                <AnimatedCardEntrance key={report.id} index={idx}>
                  <View style={styles.reportCard}>
                    {report.imageUri ? (
                      <Image
                        source={{ uri: report.imageUri }}
                        style={styles.reportThumbnail}
                        contentFit="cover"
                      />
                    ) : (
                      <View
                        style={[
                          styles.reportIcon,
                          report.isOffline && styles.reportIconOffline,
                        ]}
                      >
                        <Text style={styles.reportIconText}>
                          {report.isOffline ? "📁" : "⚠️"}
                        </Text>
                      </View>
                    )}

                    <View style={styles.reportInfo}>
                      <View style={styles.reportHeaderRow}>
                        <Text style={styles.reportTitle} numberOfLines={1}>
                          {report.title}
                        </Text>
                        {report.isOffline && (
                          <View style={styles.offlineBadge}>
                            <Text style={styles.offlineBadgeText}>OFFLINE</Text>
                          </View>
                        )}
                      </View>

                      <Text style={styles.reportTime}>
                        {formatRelativeTime(report.createdAt)}
                        {report.authorNIKMasked
                          ? ` • NIK: ${report.authorNIKMasked}`
                          : ""}
                      </Text>

                      {report.mediaFilename && (
                        <Text style={styles.mediaFilenameTag} numberOfLines={1}>
                          Sandbox: {report.mediaFilename}
                        </Text>
                      )}
                    </View>

                    <View style={styles.reportRightCol}>
                      <View style={styles.reportDistance}>
                        <Text style={styles.reportDistanceText}>
                          {report.distance !== null
                            ? formatDistance(report.distance)
                            : "..."}
                        </Text>
                      </View>

                      {report.isOffline && (
                        <TouchableOpacity
                          style={styles.deleteOfflineBtn}
                          onPress={() =>
                            handleDeleteOfflineReport(report as unknown as LocalReport)
                          }
                        >
                          <Text style={styles.deleteOfflineBtnText}>Hapus</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </AnimatedCardEntrance>
              ))
            )}

            {/* ===== Tombol Aksi ===== */}
            <View style={styles.buttonContainer}>
              <AnimatedPressableScale
                style={styles.primaryButton}
                onPress={() => router.push("/report")}
                accessibilityLabel="Buat laporan baru"
              >
                <Text style={styles.buttonText}>BUAT LAPORAN</Text>
              </AnimatedPressableScale>

              <AnimatedPressableScale
                style={styles.secondaryButton}
                onPress={() => router.push("/reports")}
                accessibilityLabel="Lihat rincian laporan"
              >
                <Text style={styles.buttonText}>LIHAT LAPORAN</Text>
              </AnimatedPressableScale>
            </View>
          </View>
        </View>

      {/* ===== Modal Secure Storage & Scoped Storage Manager ===== */}
      <Modal
        visible={showSecureModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSecureModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                🔐 Milestone 2: Security & Storage
              </Text>
              <TouchableOpacity
                onPress={() => setShowSecureModal(false)}
                style={styles.modalCloseBtn}
              >
                <Text style={styles.modalCloseText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Deliverable 1: SecureStore Inspector */}
              <Text style={styles.modalSectionTitle}>
                1. Hardware-Backed SecureStore (expo-secure-store)
              </Text>
              <View style={styles.infoCard}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Status Keystore/Keychain:</Text>
                  <Text style={styles.infoValueSuccess}>
                    {isHardwareBacked ? "✅ Hardware-Backed Aktif" : "✅ Enkripsi Siap"}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Nama Pengguna:</Text>
                  <Text style={styles.infoValue}>
                    {userCreds?.name ?? "Iwan Kusnandar"}
                  </Text>
                </View>

                {/* NIK with Show/Hide toggle */}
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>NIK (Terkunci Keystore):</Text>
                  <View style={styles.valueWithToggle}>
                    <Text style={styles.infoValueHighlight}>
                      {showFullNIK
                        ? userCreds?.nik ?? "-"
                        : maskNIK(userCreds?.nik ?? "")}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setShowFullNIK(!showFullNIK)}
                      style={styles.toggleBtn}
                    >
                      <Text style={styles.toggleBtnText}>
                        {showFullNIK ? "Sembunyikan" : "Tampilkan"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Token with Show/Hide toggle */}
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Session JWT Token:</Text>
                  <View style={styles.valueWithToggle}>
                    <Text style={styles.infoValueToken} numberOfLines={1}>
                      {showFullToken
                        ? userCreds?.token ?? "-"
                        : maskToken(userCreds?.token ?? "")}
                    </Text>
                    <TouchableOpacity
                      onPress={() => setShowFullToken(!showFullToken)}
                      style={styles.toggleBtn}
                    >
                      <Text style={styles.toggleBtnText}>
                        {showFullToken ? "Sembunyikan" : "Tampilkan"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {/* Deliverable 2: Scoped Storage Inspector */}
              <Text style={styles.modalSectionTitle}>
                2. Scoped Storage Sandbox (expo-file-system)
              </Text>
              <View style={styles.infoCard}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Root Direktori Sandbox:</Text>
                  <Text style={styles.infoValueMono} numberOfLines={2}>
                    FileSystem.documentDirectory
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Jumlah Berkas Media:</Text>
                  <Text style={styles.infoValue}>
                    {sandboxStats?.mediaCount ?? 0} file media
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Total Penggunaan Storage:</Text>
                  <Text style={styles.infoValue}>
                    {formatBytes(sandboxStats?.totalSizeBytes ?? 0)}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Laporan Tersimpan Offline:</Text>
                  <Text style={styles.infoValueHighlight}>
                    {offlineReports.length} laporan
                  </Text>
                </View>
              </View>

              {/* Deliverable 3: Just-In-Time Permissions Summary */}
              <Text style={styles.modalSectionTitle}>
                3. Alur Izin Runtime Just-In-Time (JIT)
              </Text>
              <View style={styles.infoCard}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>📍 Izin Lokasi:</Text>
                  <Text style={styles.infoValue}>
                    {isTracking ? "✅ Granted (Aktif)" : "⏳ Diminta Saat Aksi"}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>📷 Izin Kamera:</Text>
                  <Text style={styles.infoValue}>
                    ⏳ Diminta Saat Ambil Foto
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>🖼️ Izin Media Storage:</Text>
                  <Text style={styles.infoValue}>
                    ⏳ Diminta Saat Buka Galeri
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.modalPrimaryBtn}
                onPress={() => setShowSecureModal(false)}
              >
                <Text style={styles.modalPrimaryBtnText}>Tutup</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
      </ScrollView>
    </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  brandLogo: {
    width: 30,
    height: 30,
  },
  brandTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
    letterSpacing: 1.5,
  },
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
  },
  singleColumn: {
    flexDirection: "column",
  },
  twoColumnRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 20,
  },
  leftColumn: {
    flex: 1,
  },
  rightColumn: {
    flex: 1,
  },

  // User Card
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#12544F",
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.25)",
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  userAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  userAvatarText: {
    fontSize: 22,
  },
  userInfo: {
    flex: 1,
  },
  userNameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  userName: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#fff",
    flex: 1,
    marginRight: 8,
  },
  logoutPill: {
    backgroundColor: "rgba(9, 35, 40, 0.55)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  logoutPillText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "bold",
  },
  userNikText: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 12,
    marginTop: 2,
    fontWeight: "500",
  },
  trackingBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  trackingBadge: {
    fontSize: 11,
    color: "#fff",
  },
  trackingInactiveBadge: {
    fontSize: 11,
    color: "rgba(255, 230, 150, 1)",
    marginTop: 4,
  },

  // JIT Banner
  jitLocationBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(243, 156, 18, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(243, 156, 18, 0.4)",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  jitBannerIcon: {
    fontSize: 20,
  },
  jitBannerTextWrap: {
    flex: 1,
  },
  jitBannerTitle: {
    color: "#f39c12",
    fontSize: 13,
    fontWeight: "bold",
  },
  jitBannerDesc: {
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: 11,
    marginTop: 2,
  },

  // Map
  mapContainer: {
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 14,
    height: 220,
    backgroundColor: "#12544F",
  },
  map: {
    width: "100%",
    height: "100%",
  },
  mapPlaceholder: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    color: "#aaa",
    marginTop: 10,
    fontSize: 14,
  },
  errorContainer: {
    alignItems: "center",
    paddingHorizontal: 20,
  },
  errorText: {
    color: "#e74c3c",
    fontSize: 13,
    textAlign: "center",
  },
  retryText: {
    color: "#78B89B",
    fontSize: 13,
    fontWeight: "bold",
    marginTop: 6,
    textDecorationLine: "underline",
  },

  // Location Debug Info
  locationDebug: {
    backgroundColor: "#12544F",
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.25)",
  },
  debugText: {
    color: "#E5FFFF",
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    lineHeight: 18,
  },

  // Section Header
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
  sectionBadge: {
    color: "#78B89B",
    fontSize: 12,
    fontWeight: "600",
  },

  // Report Cards
  reportCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2A835F",
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  reportThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 10,
    marginRight: 12,
  },
  reportIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#12544F",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    borderWidth: 2,
    borderColor: "#78B89B",
  },
  reportIconOffline: {
    borderColor: "#2ecc71",
  },
  reportIconText: {
    fontSize: 20,
  },
  reportInfo: {
    flex: 1,
  },
  reportHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reportTitle: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#fff",
    flex: 1,
  },
  offlineBadge: {
    backgroundColor: "#12544F",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  offlineBadgeText: {
    color: "#E5FFFF",
    fontSize: 9,
    fontWeight: "bold",
  },
  reportTime: {
    fontSize: 11,
    color: "rgba(255, 255, 255, 0.8)",
    marginTop: 2,
  },
  mediaFilenameTag: {
    fontSize: 10,
    color: "#E5FFFF",
    marginTop: 2,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  reportRightCol: {
    alignItems: "flex-end",
    gap: 6,
    marginLeft: 8,
  },
  reportDistance: {
    backgroundColor: "#12544F",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#78B89B",
  },
  reportDistanceText: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#fff",
  },
  deleteOfflineBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  deleteOfflineBtnText: {
    color: "#FFD2CA",
    fontSize: 10,
    fontWeight: "bold",
  },

  // Buttons
  buttonContainer: {
    marginTop: 20,
    gap: 12,
  },
  primaryButton: {
    backgroundColor: "#2A835F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 30,
    paddingVertical: 16,
    alignItems: "center",
  },
  secondaryButton: {
    backgroundColor: "#2A835F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 30,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#fff",
    letterSpacing: 1,
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#0E3B39",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "bold",
  },
  modalCloseBtn: {
    padding: 6,
  },
  modalCloseText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
  modalSectionTitle: {
    color: "#78B89B",
    fontSize: 13,
    fontWeight: "bold",
    marginTop: 12,
    marginBottom: 8,
  },
  infoCard: {
    backgroundColor: "rgba(18, 84, 79, 0.7)",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.25)",
    marginBottom: 10,
  },
  infoRow: {
    marginBottom: 8,
  },
  infoLabel: {
    color: "rgba(255, 255, 255, 0.65)",
    fontSize: 11,
    marginBottom: 2,
  },
  infoValue: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "500",
  },
  infoValueSuccess: {
    color: "#2ecc71",
    fontSize: 13,
    fontWeight: "bold",
  },
  infoValueHighlight: {
    color: "#f39c12",
    fontSize: 13,
    fontWeight: "bold",
  },
  infoValueToken: {
    color: "rgba(255, 255, 255, 0.85)",
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    flex: 1,
  },
  infoValueMono: {
    color: "#ACD5C3",
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  valueWithToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
  },
  toggleBtn: {
    backgroundColor: "rgba(42, 131, 95, 0.6)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  toggleBtnText: {
    color: "#E5FFFF",
    fontSize: 10,
    fontWeight: "bold",
  },
  modalPrimaryBtn: {
    backgroundColor: "#2A835F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 20,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 16,
    marginBottom: 10,
  },
  modalPrimaryBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "bold",
  },
});
