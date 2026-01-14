import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Rect } from "react-native-svg";

interface ProjectsIconProps {
  size?: number;
  color?: string;
  isDark?: boolean;
}

const ProjectsIcon: React.FC<ProjectsIconProps> = ({ size = 24, color = "currentColor", isDark = false }) => {
  // Accent is green when inactive, white (or black in dark mode) when active
  const isActive = color === "#00F0FF" || color === "rgb(0, 240, 255)";
  const accentColor = isActive ? (isDark ? "#000000" : "#FFFFFF") : "#00EB00";
  
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Ionicons name="briefcase" size={size} color={color} />
      {/* Green accent overlays */}
      <Svg width={size} height={size} style={styles.overlay} viewBox="0 0 24 24">
        {/* Middle horizontal stripe - covers whole white stripe - green when inactive, white when active - extended to match borders */}
        <Rect x="0.5" y="11" width="23" height="2" rx="0.5" fill={accentColor} />
        {/* Lock/latch area - green when inactive, white when active - thicker and extended */}
        <Rect x="8.5" y="9.5" width="7" height="5" rx="1" fill={accentColor} />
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
    zIndex: 10,
  },
});

export default ProjectsIcon;
