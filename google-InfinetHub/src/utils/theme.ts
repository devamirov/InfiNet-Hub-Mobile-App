// Light theme colors
const lightColors = {
  background: "#F5F9FF",
  surface: "#FFFFFF",
  electricBlue: "#00F0FF",
  electricGreen: "#72FF13",
  textPrimary: "#05233B",
  textSecondary: "#5A6B7B",
  border: "#E1E8F0",
  cardShadow: "rgba(5, 35, 59, 0.08)",
} as const;

// Dark theme colors - invert white/black, keep colored elements unchanged
const darkColors = {
  background: "#000000", // Black (was white-ish)
  surface: "#1A1A1A", // Dark gray (was white)
  electricBlue: "#00F0FF", // Keep blue unchanged
  electricGreen: "#72FF13", // Keep green unchanged
  textPrimary: "#FFFFFF", // White (was black)
  textSecondary: "#A0A0A0", // Light gray (was dark gray)
  border: "#333333", // Dark border (was light border)
  cardShadow: "rgba(0, 0, 0, 0.3)",
} as const;

// Helper function to get colors based on theme
export const getColors = (isDark: boolean) => {
  return isDark ? darkColors : lightColors;
};

// Default export for backward compatibility (light theme)
export const colors = lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 16,
  lg: 24,
} as const;
