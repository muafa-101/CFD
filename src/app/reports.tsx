import { useState, useCallback, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Alert,
  RefreshControl,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useLocationTracking } from "@/hooks/useLocationTracking";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { AppBackground } from "@/components/AppBackground";
import { haversineDistance, formatDistance } from "@/utils/haversine";
import {
  Report,
  getCachedReports,
  loadReportsWithCache,
  formatRelativeTime,
} from "@/data/reports";
import { resolveReportImageUri } from "@/lib/s3";
import {
  getOfflineReports,
  deleteMediaFromSandbox,
  LocalReport,
} from "@/services/sandboxStorage";
import {
  AnimatedPressableScale,
  AnimatedCardEntrance,
} from "@/components/AnimatedUI";
import { ReportListSkeleton } from "@/components/SkeletonLoader";

const logoSource = require("../../assets/LOGO CFD.png");

interface DetailedReportItem extends Report {
  isOffline: boolean;
  authorNIKMasked?: string;
  mediaUri?: string;
}

export default function ReportsDetailPage() {
  const { location, startTracking } = useLocationTracking();
  const { horizontalPadding } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const [onlineReports, setOnlineReports] = useState<Report[]>([]);
  const [offlineReports, setOfflineReports] = useState<LocalReport[]>([]);
  const [usingCache, setUsingCache] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadAllReports = useCallback(async (isRefresh = false) => {
    try {
      // Render local offline & cached reports immediately so UI never stalls
      if (!isRefresh) {
        const [localList, cachedOnline] = await Promise.all([
          getOfflineReports(),
          getCachedReports(),
        ]);
        if (!isMountedRef.current) return;
        setOfflineReports(localList);
        if (cachedOnline.length > 0) {
          setOnlineReports(cachedOnline);
          setIsLoading(false);
        } else if (localList.length > 0) {
          setIsLoading(false);
        }
      }

      const [onlineResult, freshLocalList] = await Promise.all([
        loadReportsWithCache(),
        getOfflineReports(),
      ]);
      if (!isMountedRef.current) return;
      setOnlineReports(onlineResult.reports);
      setUsingCache(onlineResult.usingCache);
      setOfflineReports(freshLocalList);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAllReports();
    }, [loadAllReports])
  );

  useEffect(() => {
    startTracking();
  }, [startTracking]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadAllReports(true);
  };

  const handleDeleteOfflineReport = (report: DetailedReportItem) => {
    Alert.alert(
      "Hapus Laporan Offline",
      `Hapus "${report.title}" dari penyimpanan lokal?`,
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
            const FileSystem = await import("expo-file-system/legacy");
            if (FileSystem.documentDirectory) {
              await FileSystem.writeAsStringAsync(
                `${FileSystem.documentDirectory}cfd_sandbox/offline_reports.json`,
                JSON.stringify(filtered, null, 2),
                { encoding: FileSystem.EncodingType.UTF8 }
              );
            }
            setOfflineReports(filtered);
          },
        },
      ]
    );
  };

  const allReports: DetailedReportItem[] = [
    ...offlineReports.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      latitude: r.latitude,
      longitude: r.longitude,
      createdAt: new Date(r.createdAt),
      imageUri: r.mediaUri,
      mediaUri: r.mediaUri,
      authorNIKMasked: r.authorNIKMasked,
      isOffline: true,
    })),
    ...onlineReports.map((r) => ({
      ...r,
      isOffline: false,
    })),
  ];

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
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#78B89B"
          />
        }
      >
        <View style={styles.headerTopRow}>
          <AnimatedPressableScale
            style={styles.backButton}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            accessibilityLabel="Kembali ke beranda"
          >
            <Text style={styles.backButtonText}>← Kembali</Text>
          </AnimatedPressableScale>
          <Image
            source={logoSource}
            style={styles.headerLogo}
            contentFit="contain"
          />
        </View>

        <View style={styles.headerRow}>
          <Text style={styles.pageTitle}>Daftar Laporan</Text>
          <Text style={styles.countBadge}>{allReports.length} Total</Text>
        </View>

        {usingCache && (
          <View style={styles.cacheBanner}>
            <Text style={styles.cacheBannerText}>
              Menampilkan data cache offline karena tidak dapat terhubung ke server.
            </Text>
          </View>
        )}

        {isLoading ? (
          <ReportListSkeleton count={4} />
        ) : allReports.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>📭</Text>
            <Text style={styles.emptyTitle}>Belum Ada Laporan</Text>
            <Text style={styles.emptyDesc}>
              Laporan yang dikirim akan muncul lengkap beserta rinciannya di sini.
            </Text>
            <AnimatedPressableScale
              style={styles.emptyButton}
              onPress={() => router.push("/report")}
            >
              <Text style={styles.emptyButtonText}>BUAT LAPORAN</Text>
            </AnimatedPressableScale>
          </View>
        ) : (
          allReports.map((report, idx) => {
            const distance = location
              ? haversineDistance(
                  location.latitude,
                  location.longitude,
                  report.latitude,
                  report.longitude
                )
              : null;

            const resolvedImageUri = resolveReportImageUri(
              report.imageUri,
              report.isOffline
            );

            return (
              <AnimatedCardEntrance key={report.id} index={idx}>
                <View style={styles.card}>
                  {resolvedImageUri && (
                    <Image
                      source={{ uri: resolvedImageUri }}
                      style={styles.image}
                      contentFit="cover"
                    />
                  )}

                  <View style={styles.cardBody}>
                    <View style={styles.cardHeaderRow}>
                      <Text style={styles.cardTitle}>{report.title}</Text>
                      <View
                        style={[
                          styles.statusBadge,
                          report.isOffline
                            ? styles.statusOffline
                            : styles.statusOnline,
                        ]}
                      >
                        <Text style={styles.statusBadgeText}>
                          {report.isOffline ? "OFFLINE" : "ONLINE"}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.description}>{report.description}</Text>

                    <View style={styles.metaBox}>
                      <Text style={styles.metaText}>
                        🕒 {formatRelativeTime(report.createdAt)} (
                        {report.createdAt.toLocaleString("id-ID")})
                      </Text>
                      <Text style={styles.metaMono}>
                        📍 {report.latitude.toFixed(6)},{" "}
                        {report.longitude.toFixed(6)}
                        {distance !== null
                          ? ` • ${formatDistance(distance)}`
                          : ""}
                      </Text>
                      {report.authorNIKMasked && (
                        <Text style={styles.metaText}>
                          👤 NIK Pelapor: {report.authorNIKMasked}
                        </Text>
                      )}
                    </View>

                    {report.isOffline && (
                      <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => handleDeleteOfflineReport(report)}
                      >
                        <Text style={styles.deleteBtnText}>Hapus Laporan Offline</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </AnimatedCardEntrance>
            );
          })
        )}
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
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  headerLogo: {
    width: 28,
    height: 28,
  },
  backButton: {
    alignSelf: "flex-start",
  },
  backButtonText: {
    color: "#78B89B",
    fontSize: 16,
    fontWeight: "600",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  pageTitle: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "bold",
  },
  countBadge: {
    color: "#78B89B",
    fontSize: 13,
    fontWeight: "600",
  },
  cacheBanner: {
    backgroundColor: "rgba(243, 156, 18, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(243, 156, 18, 0.4)",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  cacheBannerText: {
    color: "#f39c12",
    fontSize: 12,
  },
  card: {
    backgroundColor: "#12544F",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.35)",
    overflow: "hidden",
    marginBottom: 14,
  },
  image: {
    width: "100%",
    height: 180,
    backgroundColor: "#0E3B39",
  },
  cardBody: {
    padding: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  cardTitle: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusOnline: {
    backgroundColor: "#2A835F",
  },
  statusOffline: {
    backgroundColor: "#2ecc71",
  },
  statusBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "bold",
  },
  description: {
    color: "rgba(255, 255, 255, 0.85)",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  metaBox: {
    backgroundColor: "rgba(9, 35, 40, 0.45)",
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  metaText: {
    color: "rgba(255, 255, 255, 0.78)",
    fontSize: 12,
  },
  metaMono: {
    color: "#ACD5C3",
    fontSize: 11,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  deleteBtn: {
    marginTop: 10,
    alignSelf: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(231, 76, 60, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(231, 76, 60, 0.4)",
  },
  deleteBtnText: {
    color: "#FFB4A8",
    fontSize: 12,
    fontWeight: "bold",
  },
  emptyCard: {
    backgroundColor: "#12544F",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.35)",
    padding: 28,
    alignItems: "center",
    marginTop: 20,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 10,
  },
  emptyTitle: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "bold",
    marginBottom: 6,
  },
  emptyDesc: {
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: 13,
    textAlign: "center",
    marginBottom: 18,
    lineHeight: 19,
  },
  emptyButton: {
    backgroundColor: "#2A835F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 30,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  emptyButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "bold",
    letterSpacing: 1,
  },
});
