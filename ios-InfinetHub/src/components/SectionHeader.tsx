import React, { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, spacing } from "@utils/theme";

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
};

export const SectionHeader: React.FC<SectionHeaderProps> = ({ title, subtitle, rightElement }) => {
  const { isDark } = useTheme();
  const colors = getColors(isDark);

  const styles = useMemo(() => StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2
  }
  }), [colors, isDark]);

  return (
    <View style={styles.container}>
      <View>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {rightElement ? <View>{rightElement}</View> : null}
    </View>
  );
};

