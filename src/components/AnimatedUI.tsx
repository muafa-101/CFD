import React, { useEffect } from "react";
import { Pressable, StyleProp, ViewStyle } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

interface AnimatedPressableScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: "button" | "link" | "none";
  accessibilityLabel?: string;
}

/**
 * Komponen tombol/kartu dengan mikro-interaksi spring scale-down saat ditekan
 * menggunakan react-native-reanimated (berjalan di UI thread).
 */
export function AnimatedPressableScale({
  children,
  onPress,
  disabled = false,
  scaleTo = 0.96,
  style,
  accessibilityRole = "button",
  accessibilityLabel,
}: AnimatedPressableScaleProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (disabled) return;
    scale.value = withSpring(scaleTo, {
      damping: 15,
      stiffness: 350,
      mass: 0.6,
    });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, {
      damping: 14,
      stiffness: 300,
      mass: 0.6,
    });
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}

interface AnimatedCardEntranceProps {
  children: React.ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Animasi masuk bertahap (staggered entrance) untuk kartu laporan dan section UI.
 */
export function AnimatedCardEntrance({
  children,
  index = 0,
  style,
}: AnimatedCardEntranceProps) {
  const delay = Math.min(index * 70, 420);

  return (
    <Animated.View
      entering={FadeInDown.delay(delay)
        .duration(360)
        .easing(Easing.out(Easing.cubic))}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

interface AnimatedPulseDotProps {
  color?: string;
  size?: number;
  active?: boolean;
}

/**
 * Indikator titik berdenyut (pulse) berkinerja tinggi untuk status GPS aktif / live.
 */
export function AnimatedPulseDot({
  color = "#2ecc71",
  size = 10,
  active = true,
}: AnimatedPulseDotProps) {
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!active) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.45, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 750, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [active, pulse]);

  const dotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: active ? 2 - pulse.value * 0.55 : 0.6,
  }));

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        dotStyle,
      ]}
    />
  );
}
