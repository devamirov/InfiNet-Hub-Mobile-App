import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { api } from "@services/api";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";

type AuthStackNavigation = NativeStackNavigationProp<
  {
    Login: undefined;
    Register: undefined;
    VerifyEmail: { email?: string };
  },
  "VerifyEmail"
>;

type RouteParams = {
  email?: string;
};

const VerifyEmailScreen = () => {
  const navigation = useNavigation<AuthStackNavigation>();
  const route = useRoute();
  const params = (route.params || {}) as RouteParams;
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const [email, setEmail] = useState(params.email || "");
  const [token, setToken] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const handleVerify = async () => {
    if (!email.trim()) {
      Alert.alert("Error", "Please enter your email address");
      return;
    }
    if (!token.trim()) {
      Alert.alert("Error", "Please enter the verification token");
      return;
    }

    setIsVerifying(true);
    try {
      const response = await api.verifyEmail(token.trim(), email.trim().toLowerCase());
      if (response.ok) {
        Alert.alert(
          "Email Verified! ✨",
          response.data.message || "Your email has been verified successfully. You can now log in.",
          [
            {
              text: "Go to Login",
              onPress: () => navigation.navigate("Login")
            }
          ]
        );
      } else {
        Alert.alert("Verification Failed", response.message || "Invalid verification token or email. Please try again.");
      }
    } catch (error) {
      Alert.alert("Error", "An error occurred while verifying your email. Please try again.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      Alert.alert("Error", "Please enter your email address");
      return;
    }

    setIsResending(true);
    try {
      const response = await api.resendVerificationEmail(email.trim().toLowerCase());
      if (response.ok) {
        Alert.alert(
          "Email Sent! 📧",
          "A new verification email has been sent to your inbox. Please check your email and click the verification link."
        );
      } else {
        Alert.alert("Error", response.message || "Failed to resend verification email. Please try again.");
      }
    } catch (error) {
      Alert.alert("Error", "An error occurred while sending the verification email. Please try again.");
    } finally {
      setIsResending(false);
    }
  };

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: "center",
      padding: spacing.lg
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.xl,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
      elevation: 4
    },
    title: {
      fontSize: 28,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.sm,
      textAlign: "center"
    },
    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
      marginBottom: spacing.xl,
      textAlign: "center",
      lineHeight: 20
    },
    label: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.xs,
      marginTop: spacing.md
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      fontSize: 16,
      color: colors.textPrimary,
      backgroundColor: colors.surface,
      textAlign: "left",
      writingDirection: "ltr"
    },
    button: {
      backgroundColor: colors.electricBlue,
      borderRadius: radius.md,
      padding: spacing.md,
      alignItems: "center",
      marginTop: spacing.xl
    },
    buttonDisabled: {
      opacity: 0.6
    },
    buttonText: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontSize: 16,
      fontWeight: "600"
    },
    resendButton: {
      backgroundColor: "transparent",
      borderWidth: 1,
      borderColor: colors.electricBlue,
      borderRadius: radius.md,
      padding: spacing.md,
      alignItems: "center",
      marginTop: spacing.md
    },
    resendButtonText: {
      color: colors.electricBlue,
      fontSize: 16,
      fontWeight: "600"
    },
    backButton: {
      marginTop: spacing.md,
      alignItems: "center"
    },
    backButtonText: {
      color: colors.textSecondary,
      fontSize: 14
    }
  }), [colors, isDark]);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.card}>
          <Text style={styles.title}>Verify Your Email ✨</Text>
          <Text style={styles.subtitle}>
            Enter your email address and the verification token from your email to verify your account.
          </Text>

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="you@company.com"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            value={email}
            onChangeText={setEmail}
            editable={!isVerifying && !isResending}
          />

          <Text style={styles.label}>Verification Token</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter token from email"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            autoCapitalize="none"
            value={token}
            onChangeText={setToken}
            editable={!isVerifying && !isResending}
          />

          <TouchableOpacity
            style={[styles.button, (isVerifying || isResending) && styles.buttonDisabled]}
            onPress={handleVerify}
            disabled={isVerifying || isResending}
          >
            {isVerifying ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>Verify Email</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.resendButton, (isVerifying || isResending) && styles.buttonDisabled]}
            onPress={handleResend}
            disabled={isVerifying || isResending}
          >
            {isResending ? (
              <ActivityIndicator color={colors.electricBlue} />
            ) : (
              <Text style={styles.resendButtonText}>Resend Verification Email</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.navigate("Login")}
            disabled={isVerifying || isResending}
          >
            <Text style={styles.backButtonText}>Back to Login</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default VerifyEmailScreen;

