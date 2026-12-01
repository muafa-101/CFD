import { useWindowDimensions } from "react-native";

export interface ResponsiveLayout {
  width: number;
  height: number;
  isLandscape: boolean;
  isTablet: boolean;
  useTwoColumns: boolean;
  horizontalPadding: number;
  mapHeight: number;
  miniMapHeight: number;
  previewImageHeight: number;
}

/**
 * Custom hook untuk tata letak Flexbox responsif menggunakan useWindowDimensions.
 * Mendukung rotasi layar (portrait <-> landscape) dan ukuran tablet/layar lebar.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const isTablet = Math.min(width, height) >= 600;
  const useTwoColumns = isLandscape || isTablet;

  const horizontalPadding = useTwoColumns ? 24 : 20;
  const mapHeight = isLandscape ? Math.max(180, Math.min(260, height * 0.48)) : 220;
  const miniMapHeight = isLandscape ? 110 : 120;
  const previewImageHeight = isLandscape ? 160 : 200;

  return {
    width,
    height,
    isLandscape,
    isTablet,
    useTwoColumns,
    horizontalPadding,
    mapHeight,
    miniMapHeight,
    previewImageHeight,
  };
}
