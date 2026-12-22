import type { ReactNode } from "react";
import { ImageBackground, StyleSheet } from "react-native";

const backgroundSource = require("../../assets/BACKGROUND CFD.png");

export function AppBackground({ children }: { children: ReactNode }) {
  return (
    <ImageBackground
      source={backgroundSource}
      style={styles.background}
      resizeMode="cover"
    >
      {children}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: "#092328",
  },
});
