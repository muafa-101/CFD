import { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
  Modal,
  KeyboardAvoidingView,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { router } from "expo-router";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { useJustInTimePermissions } from "@/hooks/useJustInTimePermissions";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { AppBackground } from "@/components/AppBackground";
import {
  AnimatedPressableScale,
  AnimatedCardEntrance,
} from "@/components/AnimatedUI";
import { MediaProcessingSkeleton } from "@/components/SkeletonLoader";
import {
  getUserCredentials,
  initDefaultCredentialsIfNeeded,
  maskNIK,
  UserCredentials,
} from "@/services/secureStorage";
import {
  saveMediaToSandbox,
  saveReportOffline,
  deleteMediaFromSandbox,
  formatBytes,
} from "@/services/sandboxStorage";
import { createReportInSupabase } from '@/data/reports';
import {distinctUntilChanged, Subject, Subscription} from "rxjs";
import {createStorageUploader} from "@/lib/s3";

const logoSource = require("../../assets/LOGO CFD.png");

interface ReportPayload {
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  imageUri?: string;
}

/**
 * Pertemuan 10: Milestone 2 — Offline-First Architecture & Secure Storage Integration
 *
 * Implementasi:
 * 1. Integrasi expo-secure-store: Mengambil data sensitif NIK & Token kredensial pelapor.
 * 2. Integrasi expo-file-system: Menyalin media foto ke Scoped Storage (documentDirectory) & simpan offline report.
 * 3. Just-In-Time Permissions: Izin Kamera, Galeri, dan Lokasi hanya diminta saat dibutuhkan disertai rationale.
 */

export default function ReportPage() {
  const { requestLocationJIT, requestCameraJIT, requestMediaLibraryJIT } =
    useJustInTimePermissions();
  const {
    useTwoColumns,
    horizontalPadding,
    miniMapHeight,
    previewImageHeight,
  } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitSubject$ = useMemo(() => new Subject<ReportPayload>(), []);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [userCreds, setUserCreds] = useState<UserCredentials | null>(null);

  // State media sandbox
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [mediaFilename, setMediaFilename] = useState<string | null>(null);
  const [mediaSize, setMediaSize] = useState<number>(0);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [showMediaPickerModal, setShowMediaPickerModal] = useState(false);

  // State lokasi
  const [isLocating, setIsLocating] = useState(false);
  const [capturedCoords, setCapturedCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  useEffect(() => {
    const sub: Subscription = submitSubject$
        .pipe(
            distinctUntilChanged((prev, curr) => {
              const prevKey = `${prev.title}|${prev.description}|${prev.latitude}|${prev.longitude}|${prev.imageUri ?? ''}`;
              const currKey = `${curr.title}|${curr.description}|${curr.latitude}|${curr.longitude}|${curr.imageUri ?? ''}`;
              return prevKey === currKey;
            })
        )
        .subscribe(async (payload) => {
          try {
            setIsSubmitting(true);

            await createReportInSupabase(payload);

            setTitle('');
            setDescription('');
            setMediaUri(null);

            Alert.alert('Berhasil', 'Laporan berhasil disimpan secara online.', [
              {
                text: 'OK',
                onPress: () => router.back(),
              },
            ]);
          } catch (err: any) {
            console.error('Submit online error:', err);
            Alert.alert(
                'Gagal Menyimpan',
                err?.message || 'Terjadi kesalahan saat menyimpan laporan ke server.'
            );
          } finally {
            setIsSubmitting(false);
          }
        });

    return () => {
      sub.unsubscribe();
      submitSubject$.complete();
    };
  }, [submitSubject$]);

  // Submit to supabase
  const handleSubmitOnline = async () => {
    if (isSubmitting) return;

    if (!title.trim() || !description.trim()) {
      Alert.alert('Data Belum Lengkap', 'Judul dan deskripsi laporan wajib diisi.');
      return;
    }

    if (!capturedCoords) {
      Alert.alert('Lokasi Kosong', 'Pastikan lokasi laporan sudah diambil.');
      return;
    }

    submitSubject$.next({
      title: title.trim(),
      description: description.trim(),
      latitude: capturedCoords.latitude,
      longitude: capturedCoords.longitude,
      imageUri: mediaUri ?? undefined,
    });
  };

  // Muat kredensial pelapor dari hardware-backed SecureStore
  useEffect(() => {
    async function loadCreds() {
      const creds = await initDefaultCredentialsIfNeeded();
      setUserCreds(creds);
    }
    loadCreds();
  }, []);

  // Alur Just-In-Time untuk pengambilan foto via Kamera
  const handlePickFromCamera = async () => {
    setShowMediaPickerModal(false);
    const hasPermission = await requestCameraJIT(true);
    if (!hasPermission) return;

    try {
      setIsProcessingMedia(true);
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const picked = result.assets[0];
        // Simpan langsung ke sandbox documentDirectory
        const saved = await saveMediaToSandbox(picked.uri);
        setMediaUri(saved.uri);
        setMediaFilename(saved.filename);
        setMediaSize(saved.size);
        Alert.alert(
          "Media Tersimpan di Sandbox 📁",
          `Foto berhasil disalin ke Scoped Storage:\n${saved.filename} (${formatBytes(saved.size)})`
        );
      }
    } catch (error) {
      Alert.alert("Gagal Mengambil Foto", (error as Error).message);
    } finally {
      setIsProcessingMedia(false);
    }
  };

  // Alur Just-In-Time untuk pemilihan foto via Galeri
  const handlePickFromGallery = async () => {
    setShowMediaPickerModal(false);
    const hasPermission = await requestMediaLibraryJIT(true);
    if (!hasPermission) return;

    try {
      setIsProcessingMedia(true);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const picked = result.assets[0];
        // Simpan langsung ke sandbox documentDirectory
        const saved = await saveMediaToSandbox(picked.uri);
        setMediaUri(saved.uri);
        setMediaFilename(saved.filename);
        setMediaSize(saved.size);
        Alert.alert(
          "Media Tersimpan di Sandbox 📁",
          `Foto berhasil disalin ke Scoped Storage:\n${saved.filename} (${formatBytes(saved.size)})`
        );
      }
    } catch (error) {
      Alert.alert("Gagal Memilih Foto", (error as Error).message);
    } finally {
      setIsProcessingMedia(false);
    }
  };

  // Hapus foto dari sandbox
  const handleRemoveMedia = async () => {
    if (mediaUri) {
      await deleteMediaFromSandbox(mediaUri);
      setMediaUri(null);
      setMediaFilename(null);
      setMediaSize(0);
    }
  };

  // Alur Just-In-Time untuk pencatatan lokasi GPS
  const handleCaptureLocation = async () => {
    const hasPermission = await requestLocationJIT(true);
    if (!hasPermission) return;

    try {
      setIsLocating(true);
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      setCapturedCoords({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });

      Alert.alert(
        "Lokasi GPS Tercatat ✅",
        `Lat: ${pos.coords.latitude.toFixed(6)}\nLng: ${pos.coords.longitude.toFixed(6)}\nAkurasi: ${pos.coords.accuracy?.toFixed(0) ?? "-"}m`
      );
    } catch (error) {
      Alert.alert("Gagal Mendapatkan Lokasi", (error as Error).message);
    } finally {
      setIsLocating(false);
    }
  };

  // Kirim & Simpan Laporan secara Offline-First
  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert("Perhatian", "Mohon isi judul laporan kejadian.");
      return;
    }
    if (!description.trim()) {
      Alert.alert("Perhatian", "Mohon isi deskripsi kejadian.");
      return;
    }
    if (!capturedCoords) {
      Alert.alert("Perhatian", "Mohon catat lokasi kejadian terlebih dahulu.");
      return;
    }

    const currentCreds = userCreds ?? (await getUserCredentials());

    const newReport = {
      id: "offline_" + Date.now().toString(),
      title: title.trim(),
      description: description.trim(),
      latitude: capturedCoords.latitude,
      longitude: capturedCoords.longitude,
      createdAt: new Date().toISOString(),
      mediaUri: mediaUri ?? undefined,
      mediaFilename: mediaFilename ?? undefined,
      mediaSize: mediaSize > 0 ? mediaSize : undefined,
      authorNIKMasked: currentCreds ? maskNIK(currentCreds.nik) : undefined,
      isOffline: true,
    };

    // Simpan ke sandbox JSON file (Scoped Storage Offline-First)
    await saveReportOffline(newReport);

    Alert.alert(
      "Laporan Tersimpan Offline ✅",
      `"${title}" berhasil disimpan di Scoped Storage (documentDirectory).\nData pelapor terenkripsi hardware-backed SecureStore.`,
      [{ text: "Selesai", onPress: () => router.back() }]
    );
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
          keyboardShouldPersistTaps="handled"
        >
          {/* Header dengan tombol kembali */}
          <View style={styles.headerTopRow}>
            <AnimatedPressableScale
              style={styles.backButton}
              onPress={() => router.back()}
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

          <Text style={styles.pageTitle}>Buat Laporan Baru</Text>

          {/* Deliverable 1: Identity Badge dari SecureStore */}
          {userCreds && (
            <AnimatedCardEntrance index={0}>
              <View style={styles.secureBadgeContainer}>
                <Text style={styles.secureBadgeIcon}>🔐</Text>
                <View style={styles.secureBadgeTextWrap}>
                  <Text style={styles.secureBadgeTitle}>
                    Identitas Terenkripsi (SecureStore)
                  </Text>
                  <Text style={styles.secureBadgeSubtitle}>
                    Pelapor: {userCreds.name} • NIK: {maskNIK(userCreds.nik)}
                  </Text>
                </View>
              </View>
            </AnimatedCardEntrance>
          )}

          <View style={useTwoColumns ? styles.twoColumnRow : styles.singleColumn}>
            {/* ===== Kolom Kiri (atau Atas di Portrait): Media & Lokasi ===== */}
            <View style={useTwoColumns ? styles.leftColumn : undefined}>
              {/* Deliverable 2 & 3: Upload Bukti Kejadian (Sandbox + JIT Permission) */}
              {isProcessingMedia ? (
                <MediaProcessingSkeleton />
              ) : mediaUri ? (
                <AnimatedCardEntrance index={1}>
                  <View style={styles.previewContainer}>
                    <Image
                      source={{ uri: mediaUri }}
                      style={[
                        styles.previewImage,
                        { height: previewImageHeight },
                      ]}
                      contentFit="cover"
                    />
                    <View style={styles.previewOverlay}>
                      <View style={styles.sandboxTag}>
                        <Text style={styles.sandboxTagText}>
                          📁 Scoped Storage ({formatBytes(mediaSize)})
                        </Text>
                      </View>
                      <View style={styles.previewActions}>
                        <TouchableOpacity
                          style={styles.previewActionBtn}
                          onPress={() => setShowMediaPickerModal(true)}
                        >
                          <Text style={styles.previewActionText}>Ganti</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.previewActionBtn,
                            styles.deleteActionBtn,
                          ]}
                          onPress={handleRemoveMedia}
                        >
                          <Text style={styles.previewActionText}>Hapus</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    {mediaFilename && (
                      <Text style={styles.filenameText} numberOfLines={1}>
                        Sandbox File: {mediaFilename}
                      </Text>
                    )}
                  </View>
                </AnimatedCardEntrance>
              ) : (
                <AnimatedPressableScale
                  style={styles.uploadBox}
                  onPress={() => setShowMediaPickerModal(true)}
                  accessibilityLabel="Upload bukti kejadian"
                >
                  <View style={styles.cameraIcon}>
                    <Text style={styles.cameraEmoji}>📷</Text>
                  </View>
                  <Text style={styles.uploadText}>UPLOAD BUKTI KEJADIAN</Text>
                  <Text style={styles.uploadHint}>
                    Ketuk untuk memilih foto (Kamera / Galeri - JIT)
                  </Text>
                </AnimatedPressableScale>
              )}

              {/* Deliverable 3: Catat Lokasi Anda (JIT Permission Flow) */}
              <AnimatedPressableScale
                style={[
                  styles.locationButton,
                  capturedCoords && styles.locationButtonCaptured,
                ]}
                onPress={handleCaptureLocation}
                disabled={isLocating}
                accessibilityLabel="Catat lokasi GPS"
              >
                <Text style={styles.locationPin}>📍</Text>
                <Text style={styles.locationButtonText}>
                  {isLocating
                    ? "MENGAMBIL KOORDINAT GPS..."
                    : capturedCoords
                    ? "LOKASI TERCATAT ✅"
                    : "CATAT LOKASI ANDA (JIT GPS)"}
                </Text>
                <Text style={styles.locationPin}>📍</Text>
              </AnimatedPressableScale>

              {/* Mini map setelah lokasi tercatat */}
              {capturedCoords && (
                <AnimatedCardEntrance index={2}>
                  <View style={styles.miniMapContainer}>
                    <MapView
                      style={[styles.miniMap, { height: miniMapHeight }]}
                      provider={
                        Platform.OS === "android" ? PROVIDER_GOOGLE : undefined
                      }
                      region={{
                        latitude: capturedCoords.latitude,
                        longitude: capturedCoords.longitude,
                        latitudeDelta: 0.005,
                        longitudeDelta: 0.005,
                      }}
                      scrollEnabled={false}
                      zoomEnabled={false}
                    >
                      <Marker
                        coordinate={capturedCoords}
                        title="Lokasi Kejadian"
                        pinColor="#e74c3c"
                      />
                    </MapView>
                    <Text style={styles.coordsText}>
                      {capturedCoords.latitude.toFixed(6)},{" "}
                      {capturedCoords.longitude.toFixed(6)}
                    </Text>
                  </View>
                </AnimatedCardEntrance>
              )}
            </View>

            {/* ===== Kolom Kanan (atau Bawah di Portrait): Form Input & Submit ===== */}
            <View style={useTwoColumns ? styles.rightColumn : undefined}>
              {/* Input Judul */}
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.titleInput}
                  placeholder="JUDUL KEJADIAN"
                  placeholderTextColor="rgba(255, 255, 255, 0.55)"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={100}
                />
              </View>

              {/* Input Deskripsi */}
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.descriptionInput}
                  placeholder="Deskripsi kerusakan atau kejadian..."
                  placeholderTextColor="rgba(255, 255, 255, 0.55)"
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  numberOfLines={5}
                  textAlignVertical="top"
                  maxLength={1000}
                />
              </View>

              {/* Tombol Simpan Laporan Online */}
              <AnimatedPressableScale
                style={[styles.submitButton, isSubmitting && { opacity: 0.6 }]}
                onPress={handleSubmitOnline}
                disabled={isSubmitting}
                accessibilityLabel="Simpan laporan online"
              >
                <Text style={styles.submitButtonText}>
                  {isSubmitting ? "MENYIMPAN..." : "SIMPAN LAPORAN ONLINE"}
                </Text>
              </AnimatedPressableScale>

              {/* Tombol Simpan Laporan Offline */}
              <AnimatedPressableScale
                style={styles.submitButton}
                onPress={handleSubmit}
                accessibilityLabel="Simpan laporan offline"
              >
                <Text style={styles.submitButtonText}>
                  SIMPAN LAPORAN OFFLINE
                </Text>
              </AnimatedPressableScale>
            </View>
          </View>

          {/* Modal Pemilihan Sumber Media (Just-In-Time) */}
          <Modal
            visible={showMediaPickerModal}
            transparent
            animationType="fade"
            onRequestClose={() => setShowMediaPickerModal(false)}
          >
            <TouchableOpacity
              style={styles.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowMediaPickerModal(false)}
            >
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>Pilih Sumber Bukti Foto</Text>
                <Text style={styles.modalSubtitle}>
                  Izin hanya akan diminta saat aksi dipilih (Just-In-Time) dan
                  foto akan disimpan di Scoped Storage (documentDirectory).
                </Text>

                <TouchableOpacity
                  style={styles.modalOptionBtn}
                  onPress={handlePickFromCamera}
                >
                  <Text style={styles.modalOptionIcon}>📷</Text>
                  <View style={styles.modalOptionTextWrap}>
                    <Text style={styles.modalOptionTitle}>
                      Ambil Foto dari Kamera
                    </Text>
                    <Text style={styles.modalOptionDesc}>
                      Buka kamera untuk memotret kejadian secara langsung
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalOptionBtn}
                  onPress={handlePickFromGallery}
                >
                  <Text style={styles.modalOptionIcon}>🖼️</Text>
                  <View style={styles.modalOptionTextWrap}>
                    <Text style={styles.modalOptionTitle}>
                      Pilih dari Galeri
                    </Text>
                    <Text style={styles.modalOptionDesc}>
                      Pilih foto bukti yang sudah tersimpan di galeri perangkat
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setShowMediaPickerModal(false)}
                >
                  <Text style={styles.modalCancelText}>Batal</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </Modal>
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

  // Header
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
  pageTitle: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "bold",
    marginBottom: 16,
  },

  // Secure Badge
  secureBadgeContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(42, 131, 95, 0.28)",
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.5)",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    gap: 12,
  },
  secureBadgeIcon: {
    fontSize: 22,
  },
  secureBadgeTextWrap: {
    flex: 1,
  },
  secureBadgeTitle: {
    color: "#ACD5C3",
    fontSize: 12,
    fontWeight: "bold",
  },
  secureBadgeSubtitle: {
    color: "rgba(255, 255, 255, 0.8)",
    fontSize: 12,
    marginTop: 2,
  },

  // Upload Box
  uploadBox: {
    backgroundColor: "#12544F",
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#78B89B",
    borderStyle: "dashed",
    paddingVertical: 36,
    alignItems: "center",
    marginBottom: 16,
  },
  cameraIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.15)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  cameraEmoji: {
    fontSize: 30,
  },
  uploadText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "bold",
    letterSpacing: 1,
  },
  uploadHint: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12,
    marginTop: 4,
  },

  // Media Preview
  previewContainer: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#12544F",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#78B89B",
  },
  previewImage: {
    width: "100%",
    height: 200,
  },
  previewOverlay: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 10,
    backgroundColor: "rgba(9, 35, 40, 0.9)",
  },
  sandboxTag: {
    backgroundColor: "#2A835F",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  sandboxTagText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "bold",
  },
  previewActions: {
    flexDirection: "row",
    gap: 8,
  },
  previewActionBtn: {
    backgroundColor: "#2A835F",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  deleteActionBtn: {
    backgroundColor: "#e74c3c",
  },
  previewActionText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "bold",
  },
  filenameText: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
    paddingHorizontal: 10,
    paddingBottom: 8,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },

  // Location Button
  locationButton: {
    flexDirection: "row",
    backgroundColor: "#12544F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  locationButtonCaptured: {
    backgroundColor: "#2A835F",
  },
  locationPin: {
    fontSize: 18,
  },
  locationButtonText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 1,
    flex: 1,
    textAlign: "center",
  },

  // Mini Map
  miniMapContainer: {
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 16,
    backgroundColor: "#12544F",
  },
  miniMap: {
    width: "100%",
    height: 120,
  },
  coordsText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    textAlign: "center",
    paddingVertical: 6,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },

  // Inputs
  inputContainer: {
    marginBottom: 12,
  },
  titleInput: {
    backgroundColor: "#2A835F",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#78B89B",
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: "#fff",
    fontSize: 15,
  },
  descriptionInput: {
    backgroundColor: "#2A835F",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#78B89B",
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: "#fff",
    fontSize: 15,
    minHeight: 120,
  },

  // Submit Button
  submitButton: {
    backgroundColor: "#2A835F",
    borderWidth: 1,
    borderColor: "#78B89B",
    borderRadius: 30,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 12,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#fff",
    letterSpacing: 1.5,
  },

  // Modal JIT Picker
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#0E3B39",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 6,
  },
  modalSubtitle: {
    color: "rgba(255, 255, 255, 0.65)",
    fontSize: 13,
    marginBottom: 20,
    lineHeight: 18,
  },
  modalOptionBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#12544F",
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(120, 184, 155, 0.35)",
  },
  modalOptionIcon: {
    fontSize: 28,
  },
  modalOptionTextWrap: {
    flex: 1,
  },
  modalOptionTitle: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "bold",
  },
  modalOptionDesc: {
    color: "rgba(255, 255, 255, 0.6)",
    fontSize: 12,
    marginTop: 2,
  },
  modalCancelBtn: {
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
  },
  modalCancelText: {
    color: "#e74c3c",
    fontSize: 15,
    fontWeight: "600",
  },
});
