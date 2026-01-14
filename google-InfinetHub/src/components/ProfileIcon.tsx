import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";

interface ProfileIconProps {
  size?: number;
  color?: string;
  isDark?: boolean;
}

const ProfileIcon: React.FC<ProfileIconProps> = ({ size = 24, color = "currentColor", isDark = false }) => {
  // Accent is green when inactive, white (or black in dark mode) when active
  const isActive = color === "#00F0FF" || color === "rgb(0, 240, 255)";
  const accentColor = isActive ? (isDark ? "#000000" : "#FFFFFF") : "#00EB00";
  
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Ionicons name="person" size={size} color={color} />
      {/* Green accent on body - matches person icon style */}
      <Svg width={size} height={size} style={styles.overlay} viewBox="0 0 24 24">
        <Path
          d="M 10 15 L 10 18 L 14 18 L 14 15"
          stroke={accentColor}
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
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

export default ProfileIcon;
