import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";

interface HomeIconProps {
  size?: number;
  color?: string;
  isDark?: boolean;
}

const HomeIcon: React.FC<HomeIconProps> = ({ size = 24, color = "currentColor", isDark = false }) => {
  // Roof is green when inactive, white when active
  const isActive = color === "#00F0FF" || color === "rgb(0, 240, 255)";
  const roofColor = isActive ? (isDark ? "#000000" : "#FFFFFF") : "#00EB00";
  
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Ionicons name="home" size={size} color={color} />
      {/* Green roof accent overlay */}
      <Svg width={size} height={size} style={styles.overlay} viewBox="0 0 24 24">
        <Path
          d="M 12 3 L 4 11 L 4 12 L 10 12 L 10 13 L 14 13 L 14 12 L 20 12 L 20 11 Z"
          fill={roofColor}
        />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
  },
});

export default HomeIcon;
