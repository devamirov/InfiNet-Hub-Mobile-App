import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Rect, Circle, Path } from "react-native-svg";

interface RobotIconProps {
  size?: number;
  color?: string;
  isDark?: boolean;
}

const RobotIcon: React.FC<RobotIconProps> = ({ size = 24, color = "currentColor", isDark = false }) => {
  // Eyes and smile are green by default, white/black when tab is active (electricBlue)
  const isActive = color === "#00F0FF" || color === "rgb(0, 240, 255)";
  const eyeColor = isActive ? (isDark ? "#000000" : "#FFFFFF") : "#00EB00";
  
  return (
    <View style={[styles.container, { marginTop: 9 }]}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Robot head - matches website robot icon - scaled larger */}
      <Rect
        x="5"
        y="4"
        width="14"
        height="12"
        rx="2"
        fill={color}
      />
      
      {/* Left eye - white circle (green/white based on active state) - scaled larger */}
      <Circle
        cx="9.5"
        cy="9"
        r="1.8"
        fill={eyeColor}
      />
      
      {/* Right eye - white circle (green/white based on active state) - scaled larger */}
      <Circle
        cx="14.5"
        cy="9"
        r="1.8"
        fill={eyeColor}
      />
      
      {/* Smile - horizontal rectangle (green/white based on active state) - scaled larger */}
      <Rect
        x="8"
        y="12"
        width="8"
        height="1.5"
        rx="0.75"
        fill={eyeColor}
      />
      
      {/* Left side antenna/sensor - scaled larger */}
      <Rect
        x="3"
        y="6"
        width="3"
        height="7"
        rx="1.5"
        fill={color}
      />
      
      {/* Right side antenna/sensor - scaled larger */}
      <Rect
        x="18"
        y="6"
        width="3"
        height="7"
        rx="1.5"
        fill={color}
      />
      
      {/* Top antenna/light - scaled larger */}
      <Rect
        x="10"
        y="1"
        width="4"
        height="3"
        rx="1.5"
        fill={color}
      />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
});

export default RobotIcon;
