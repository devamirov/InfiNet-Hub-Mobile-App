import React, { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";

type FormCardProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
};

export const FormCard: React.FC<FormCardProps> = ({ title, description, children }) => {
  const { isDark } = useTheme();
  const colors = getColors(isDark);

  const styles = useMemo(() => StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    shadowColor: colors.cardShadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 6
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.textPrimary
  },
  description: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontSize: 13
  },
  content: {
    marginTop: spacing.sm
  }
  }), [colors, isDark]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
};

