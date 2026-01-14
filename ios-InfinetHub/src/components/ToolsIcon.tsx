import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";

interface ToolsIconProps {
  size?: number;
  color?: string;
  isDark?: boolean;
}

const ToolsIcon: React.FC<ToolsIconProps> = ({ size = 24, color = "currentColor", isDark = false }) => {
  // Accent is green when inactive, white (or black in dark mode) when active
  const isActive = color === "#00F0FF" || color === "rgb(0, 240, 255)";
  const accentColor = isActive ? (isDark ? "#000000" : "#FFFFFF") : "#00EB00";
  
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Ionicons name="construct" size={size} color={color} />
      {/* Green accent lines on tool edges - matches construct/wrench style */}
      <Svg width={size} height={size} style={styles.overlay} viewBox="0 0 24 24">
        <Path
          d="M 7 7 L 10 10"
          stroke={accentColor}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <Path
          d="M 14 14 L 17 17"
          stroke={accentColor}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <Path
          d="M 12 10 L 10 12"
          stroke={accentColor}
          strokeWidth="2"
          strokeLinecap="round"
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

export default ToolsIcon;
