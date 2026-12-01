import React, { useEffect } from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

interface SkeletonBlockProps {
  width?: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Primitif Skeleton Loader dengan animasi shimmer/pulse via react-native-reanimated.
 */
export function SkeletonBlock({
  width = "100%",
  height,
  borderRadius = 8,
  style,
}: SkeletonBlockProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.35, 0.78]),
  }));

  return (
    <Animated.View
      style={[
        styles.skeletonBase,
        { width, height, borderRadius },
        style,
        animatedStyle,
      ]}
    />
  );
}

/**
 * Skeleton Loader untuk peta saat lokasi GPS sedang diinisialisasi.
 */
export function MapSkeleton({ height = 220 }: { height?: number }) {
  return (
    <View style={[styles.mapSkeletonContainer, { height }]}>
      <SkeletonBlock width="100%" height={height} borderRadius={16} />
      <View style={styles.mapSkeletonOverlay}>
        <SkeletonBlock width={44} height={44} borderRadius={22} />
        <SkeletonBlock width="52%" height={14} borderRadius={7} />
        <SkeletonBlock width="34%" height={10} borderRadius={5} />
      </View>
    </View>
  );
}

/**
 * Skeleton Loader untuk daftar kartu laporan terbaru saat memuat data.
 */
export function ReportListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.listWrap}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.reportSkeletonCard}>
          <SkeletonBlock width={46} height={46} borderRadius={12} />
          <View style={styles.reportSkeletonTextWrap}>
            <SkeletonBlock width="72%" height={15} borderRadius={6} />
            <SkeletonBlock width="45%" height={11} borderRadius={5} />
          </View>
          <SkeletonBlock width={48} height={24} borderRadius={8} />
        </View>
      ))}
    </View>
  );
}

/**
 * Skeleton Loader untuk kotak upload media saat memproses foto.
 */
export function MediaProcessingSkeleton() {
  return (
    <View style={styles.mediaSkeletonBox}>
      <SkeletonBlock width={64} height={64} borderRadius={32} />
      <SkeletonBlock width="55%" height={14} borderRadius={7} />
      <SkeletonBlock width="40%" height={11} borderRadius={5} />
    </View>
  );
}

const styles = StyleSheet.create({
  skeletonBase: {
    backgroundColor: "rgba(91, 164, 201, 0.28)",
  },
  mapSkeletonContainer: {
    position: "relative",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#223042",
    justifyContent: "center",
    alignItems: "center",
  },
  mapSkeletonOverlay: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    width: "100%",
  },
  listWrap: {
    gap: 10,
  },
  reportSkeletonCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 14,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(91, 164, 201, 0.16)",
  },
  reportSkeletonTextWrap: {
    flex: 1,
    gap: 8,
  },
  mediaSkeletonBox: {
    backgroundColor: "rgba(91, 164, 201, 0.12)",
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "rgba(91, 164, 201, 0.3)",
    borderStyle: "dashed",
    paddingVertical: 32,
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },
});
