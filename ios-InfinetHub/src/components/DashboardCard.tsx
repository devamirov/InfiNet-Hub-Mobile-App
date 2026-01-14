import React, { useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from "react-native";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";

type DashboardCardProps = {
  title: string;
  value: string;
  subtitle?: string;
  accentColor?: string;
  onPress?: () => void;
};

export const DashboardCard: React.FC<DashboardCardProps> = ({
  title,
  value,
  subtitle,
  accentColor,
  onPress
}) => {
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const defaultAccentColor = accentColor || colors.electricBlue;
  const screenWidth = Dimensions.get('window').width;
  const isIPad = screenWidth >= 768;
  const isIPhoneProMax = screenWidth >= 428 && screenWidth < 768; // iPhone Pro Max screens are typically 428-430 points wide
  const isTicketsCard = title === "Tickets";
  const shouldUseSingleLine = (isIPad || isIPhoneProMax) && isTicketsCard;
  const subtitleNumberOfLines = shouldUseSingleLine ? 1 : 2;
  const displaySubtitle = shouldUseSingleLine && subtitle 
    ? subtitle.replace(/\n/g, ' ') 
    : subtitle;

  const styles = useMemo(() => StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
    marginBottom: spacing.md,
    height: 140,
    flex: 1,
    justifyContent: 'space-between',
    overflow: "visible"
  },
  accent: {
    width: 36,
    height: 4,
    borderRadius: radius.sm,
    marginBottom: spacing.md,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 0.5 },
    shadowOpacity: 0.01,
    shadowRadius: 1,
    elevation: 0
  },
  title: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    flexWrap: "wrap"
  },
  value: {
    fontSize: 28,
    fontWeight: "700",
    color: colors.textPrimary
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 12
  },
  subtitleContainer: {
    height: 32
  }
  }), [colors, isDark]);

  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} disabled={!onPress}>
      <View style={styles.container}>
        <View style={[styles.accent, { backgroundColor: defaultAccentColor }]} />
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        <Text style={styles.value}>{value}</Text>
        {subtitle ? (
          <View style={styles.subtitleContainer}>
            <Text style={styles.subtitle} numberOfLines={subtitleNumberOfLines}>{displaySubtitle}</Text>
          </View>
        ) : <View style={styles.subtitleContainer} />}
      </View>
    </TouchableOpacity>
  );
};

