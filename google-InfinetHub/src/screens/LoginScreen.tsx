import React, { useState, useEffect, useRef, useMemo } from "react";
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
  Modal
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { api } from "@services/api";
import { getColors, radius, spacing } from "@utils/theme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";

type AuthStackNavigation = NativeStackNavigationProp<
  {
    Login: { showVerification?: boolean; email?: string; verificationCode?: string } | undefined;
    Register: undefined;
  },
  "Login"
>;

type RouteParams = {
  showVerification?: boolean;
  email?: string;
  verificationCode?: string;
};

const LoginScreen = () => {
  const navigation = useNavigation<AuthStackNavigation>();
  const route = useRoute();
  const params = (route.params || {}) as RouteParams;
  const { login } = useAuth();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const [email, setEmail] = useState(params.email || "");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState(params.verificationCode || "");
  const [showVerification, setShowVerification] = useState(params.showVerification || false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [showForgotPasswordModal, setShowForgotPasswordModal] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const [forgotPasswordNewPassword, setForgotPasswordNewPassword] = useState("");
  const [forgotPasswordCode, setForgotPasswordCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);
  const verificationInputRef = useRef<TextInput>(null);
  const forgotPasswordCodeRef = useRef<TextInput>(null);
  
  // Check if verification field should be shown (24 hours after registration)
  useEffect(() => {
    if (params.showVerification) {
      setShowVerification(true);
    }
    // Also check if email is in params (from email link)
    if (params.email) {
      setEmail(params.email);
      setShowVerification(true);
    }
    if (params.verificationCode) {
      setVerificationCode(params.verificationCode);
      setShowVerification(true);
    }
  }, [params.showVerification, params.email, params.verificationCode]);

  const handleVerifyCode = async () => {
    if (!verificationCode.trim() || verificationCode.trim().length !== 6) {
      Alert.alert("Invalid Code", "Please enter the 6-digit verification code");
      return;
    }

    setIsVerifying(true);
    try {
      const response = await api.verifyEmail(verificationCode.trim(), email.trim().toLowerCase());
      if (response.ok) {
        // Close modal and clear verification code
        setShowVerificationModal(false);
        setShowVerification(false);
        setVerificationCode("");
        
        Alert.alert(
          "Email Verified! ✨",
          response.data.message || "Your email has been verified. You can now log in.",
          [
            {
              text: "OK",
              onPress: async () => {
                // Try to login automatically after verification
                if (password.trim()) {
                  setIsSubmitting(true);
                  try {
                    const loginSuccess = await login(email.trim(), password);
                    if (!loginSuccess) {
                      setIsSubmitting(false);
                    }
                  } catch (loginError: any) {
                    setIsSubmitting(false);
                  }
                }
              }
            }
          ]
        );
      } else {
        Alert.alert("Verification Failed", response.message || "Invalid verification code. Please try again.");
      }
    } catch (error) {
      Alert.alert("Error", "An error occurred while verifying your email. Please try again.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleLogin = async () => {
    setIsSubmitting(true);
    try {
      const success = await login(email.trim(), password);
      if (!success) {
        setIsSubmitting(false);
      }
    } catch (error: any) {
      setIsSubmitting(false);
      // Check if error is due to unverified email
      if (error.message === "EMAIL_NOT_VERIFIED") {
        // Show Alert with option to resend verification code
        Alert.alert(
          "Login failed",
          "Please verify your email address before logging in. Check your inbox for the verification email.",
          [
            {
              text: "OK",
              style: "cancel"
            },
            {
              text: "Resend Code",
              onPress: async () => {
                try {
                  const response = await api.resendVerificationEmail(email.trim().toLowerCase());
                  if (response.ok) {
                    // Show verification field on login page
                    setShowVerification(true);
                    setVerificationCode("");
                    // Focus on verification input after a short delay
                    setTimeout(() => {
                      verificationInputRef.current?.focus();
                    }, 300);
                    Alert.alert(
                      "Verification Code Sent",
                      "A new verification code has been sent to your email. Please enter it below to verify your account.",
                      [{ text: "OK" }]
                    );
                  } else {
                    Alert.alert("Error", response.message || "Failed to resend verification email. Please try again.");
                  }
                } catch (resendError) {
                  Alert.alert("Error", "An error occurred while resending the verification email. Please try again.");
                }
              }
            }
          ]
        );
      }
    }
  };

  const handleSendResetCode = async () => {
    if (!forgotPasswordEmail.trim()) {
      Alert.alert("Error", "Please enter your email address");
      return;
    }
    if (!forgotPasswordNewPassword.trim() || forgotPasswordNewPassword.length < 8) {
      Alert.alert("Error", "Please enter a new password (at least 8 characters)");
      return;
    }

    setIsSendingCode(true);
    try {
      const response = await api.requestPasswordReset(forgotPasswordEmail.trim().toLowerCase(), forgotPasswordNewPassword);
      if (response.ok) {
        setCodeSent(true);
        Alert.alert("Code Sent", "A 6-digit verification code has been sent to your email. Please check your inbox.");
        // Focus on code input after a short delay
        setTimeout(() => {
          forgotPasswordCodeRef.current?.focus();
        }, 500);
      } else {
        // Show the actual error message from the backend
        const errorMessage = response.message || response.data?.message || "Failed to send reset code. Please try again.";
        Alert.alert("Error", errorMessage);
        console.error("Password reset error:", response);
      }
    } catch (error: any) {
      console.error("Password reset exception:", error);
      const errorMessage = error?.message || "An error occurred while sending the reset code. Please try again.";
      Alert.alert("Error", errorMessage);
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleConfirmPasswordReset = async () => {
    if (!forgotPasswordCode.trim() || forgotPasswordCode.trim().length !== 6) {
      Alert.alert("Invalid Code", "Please enter the 6-digit verification code");
      return;
    }

    setIsConfirmingReset(true);
    try {
      const response = await api.confirmPasswordReset(
        forgotPasswordEmail.trim().toLowerCase(),
        forgotPasswordCode.trim(),
        forgotPasswordNewPassword
      );
      if (response.ok) {
        // Store password in AsyncStorage
        try {
          const passwordKey = `@infinet/password_${forgotPasswordEmail.trim().toLowerCase()}`;
          await AsyncStorage.setItem(passwordKey, forgotPasswordNewPassword);
        } catch (storageError) {
          if (__DEV__) {
            console.warn("Failed to store password in AsyncStorage:", storageError);
          }
        }

        // Close modal and reset state
        setShowForgotPasswordModal(false);
        setCodeSent(false);
        setForgotPasswordEmail("");
        setForgotPasswordNewPassword("");
        setForgotPasswordCode("");
        
        Alert.alert(
          "Password Reset Successful! ✨",
          "Your password has been reset successfully. You can now log in with your new password.",
          [
            {
              text: "OK",
              onPress: () => {
                // Optionally auto-fill email in login form
                setEmail(forgotPasswordEmail.trim().toLowerCase());
              }
            }
          ]
        );
      } else {
        Alert.alert("Reset Failed", response.message || "Invalid verification code. Please try again.");
      }
    } catch (error) {
      Alert.alert("Error", "An error occurred while resetting your password. Please try again.");
    } finally {
      setIsConfirmingReset(false);
    }
  };

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background
    },
    scrollContent: {
      padding: spacing.lg,
      paddingTop: 50,
      flexGrow: 1,
      justifyContent: "center"
    },
    branding: {
      marginBottom: spacing.xl
    },
    title: {
      fontSize: 32,
      fontWeight: "800",
      color: colors.textPrimary
    },
    titleWithShadow: {
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 4 },
      textShadowRadius: 8,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      elevation: 5
    },
    titleWithShadowLight: {
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 1.5,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.02,
      shadowRadius: 1.5,
      elevation: 1
    },
    titleWithShadowLightHub: {
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 1.5,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.02,
      shadowRadius: 1.5,
      elevation: 1
    },
    subtitle: {
      marginTop: spacing.sm,
      fontSize: 14,
      color: colors.textSecondary
    },
    card: {
      backgroundColor: colors.surface,
      padding: spacing.xl,
      borderRadius: radius.lg,
      shadowColor: colors.cardShadow,
      shadowOpacity: 1,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 12 },
      elevation: 8
    },
    label: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: spacing.xs,
      marginTop: spacing.sm
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      backgroundColor: isDark ? colors.surface : "#FDFEFE",
      color: colors.textPrimary,
      overflow: "hidden",
      textAlign: "left",
      writingDirection: "ltr"
    },
    button: {
      backgroundColor: colors.electricBlue,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
      marginTop: spacing.lg,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 8
    },
    buttonDisabled: {
      opacity: 0.6
    },
    buttonLabel: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontWeight: "700",
      fontSize: 16,
      textAlign: "center",
      lineHeight: 20
    },
    switchLabel: {
      marginTop: spacing.lg,
      textAlign: "center",
      color: colors.textSecondary
    },
    switchLabelHighlight: {
      color: colors.textPrimary,
      fontWeight: "700",
      fontSize: 15
    },
    verificationContainer: {
      marginTop: spacing.lg,
      padding: spacing.md,
      backgroundColor: isDark ? `${colors.electricBlue}15` : "#F0F9FF",
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.electricBlue
    },
    verificationLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    verificationHint: {
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: spacing.sm
    },
    verificationInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      backgroundColor: colors.surface,
      color: colors.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      textAlign: "center",
      letterSpacing: 8
    },
    verifyButton: {
      backgroundColor: colors.electricGreen,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
      marginTop: spacing.md,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 8
    },
    verifyButtonLabel: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontWeight: "700",
      fontSize: 14,
      textAlign: "center",
      lineHeight: 18
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.5)",
      justifyContent: "center",
      alignItems: "center",
      padding: spacing.lg
    },
    modalContainer: {
      width: "100%",
      maxWidth: 400,
      marginTop: -8
    },
    modalContent: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.xl,
      shadowColor: colors.cardShadow,
      shadowOpacity: 1,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 12 },
      elevation: 8
    },
    modalTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.md,
      textAlign: "center"
    },
    modalMessage: {
      fontSize: 14,
      color: colors.textSecondary,
      marginBottom: spacing.sm,
      textAlign: "center"
    },
    modalEmail: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.lg,
      textAlign: "center"
    },
    modalVerificationInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      backgroundColor: colors.surface,
      color: colors.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      textAlign: "center",
      letterSpacing: 8,
      marginBottom: spacing.lg
    },
    modalButtons: {
      flexDirection: "row",
      gap: spacing.md,
      marginBottom: spacing.md
    },
    modalButton: {
      flex: 1,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 8
    },
    modalCancelButton: {
      backgroundColor: colors.electricGreen
    },
    modalCancelButtonText: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontWeight: "600",
      fontSize: 16,
      textAlign: "center",
      lineHeight: 20,
      ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {})
    },
    modalVerifyButton: {
      backgroundColor: colors.electricBlue
    },
    modalVerifyButtonText: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontWeight: "700",
      fontSize: 16,
      textAlign: "center",
      lineHeight: 20,
      ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {})
    },
    modalButtonDisabled: {
      opacity: 0.6
    },
    resendButton: {
      paddingVertical: spacing.sm,
      alignItems: "center"
    },
    resendButtonText: {
      color: "#FF6B00",
      fontSize: 14,
      fontWeight: "600"
    },
    forgotPasswordLabel: {
      marginTop: spacing.md,
      textAlign: "center",
      color: colors.textSecondary,
      fontSize: 14,
      fontWeight: "600"
    }
  }), [colors, isDark]);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar hidden={true} translucent={true} />
      <ScrollView 
        ref={scrollViewRef}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.branding}>
          <Text style={styles.title}>
            <Text style={[styles.titleWithShadowLight, { color: "#00FF00" }]}>Infi</Text>
            <Text style={[styles.titleWithShadowLight, { color: colors.electricBlue }]}>Net</Text>
            <Text style={styles.titleWithShadowLightHub}> Hub</Text>
          </Text>
          <Text style={styles.subtitle}>Sign in to access your AI-powered workspace</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="you@company.com"
            placeholderTextColor="#B0B8C4"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete={Platform.OS === "ios" ? "username" : "email"}
            textContentType={Platform.OS === "ios" ? "username" : "emailAddress"}
            value={email}
            onChangeText={setEmail}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            placeholder="••••••••"
            placeholderTextColor="#B0B8C4"
            secureTextEntry
            autoComplete="password"
            textContentType="password"
            value={password}
            onChangeText={setPassword}
          />

          {/* Verification Code Field - Only shown for new registrations */}
          {showVerification && (
            <View style={styles.verificationContainer}>
              <Text style={styles.verificationLabel}>Verification Code</Text>
              <Text style={styles.verificationHint}>
                Enter the 6-digit code sent to your email
              </Text>
              <TextInput
                ref={verificationInputRef}
                style={styles.verificationInput}
                placeholder="000000"
                placeholderTextColor="#B0B8C4"
                keyboardType="number-pad"
                maxLength={6}
                value={verificationCode}
                onChangeText={(text) => setVerificationCode(text.replace(/[^0-9]/g, ""))}
                autoFocus={showVerification}
                onFocus={() => {
                  // Scroll to show the verify button when input is focused
                  setTimeout(() => {
                    scrollViewRef.current?.scrollToEnd({ animated: true });
                  }, 100);
                }}
              />
              <TouchableOpacity
                style={[styles.verifyButton, (isVerifying || verificationCode.length !== 6) && styles.buttonDisabled]}
                onPress={handleVerifyCode}
                disabled={isVerifying || verificationCode.length !== 6}
              >
                <Text style={styles.verifyButtonLabel}>
                  {isVerifying ? "Verifying..." : "Verify Email"}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={[styles.button, isSubmitting && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={isSubmitting}
            importantForAccessibility="yes"
          >
            <Text style={styles.buttonLabel}>{isSubmitting ? "Signing In..." : "Login"}</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate("Register")}>
            <Text style={styles.switchLabel}>
              New to InfiNet Hub? <Text style={styles.switchLabelHighlight}>Join Now</Text>
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setShowForgotPasswordModal(true)}>
            <Text style={styles.forgotPasswordLabel}>
              Forgot Your Password?
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Forgot Password Modal */}
      <Modal
        visible={showForgotPasswordModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => {
          setShowForgotPasswordModal(false);
          setCodeSent(false);
          setForgotPasswordEmail("");
          setForgotPasswordNewPassword("");
          setForgotPasswordCode("");
        }}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.modalContainer}
          >
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Reset Your Password</Text>
              <Text style={styles.modalMessage}>
                {codeSent 
                  ? "Enter the 6-digit verification code sent to your email:"
                  : "Enter your email and new password to receive a verification code:"}
              </Text>
              
              {!codeSent ? (
                <>
                  <Text style={styles.label}>Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="you@company.com"
                    placeholderTextColor="#B0B8C4"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="off"
                    textContentType="none"
                    underlineColorAndroid="transparent"
                    importantForAutofill="no"
                    value={forgotPasswordEmail}
                    onChangeText={setForgotPasswordEmail}
                    editable={!isSendingCode}
                  />

                  <Text style={styles.label}>New Password</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="••••••••"
                    placeholderTextColor="#B0B8C4"
                    secureTextEntry
                    autoComplete="off"
                    textContentType="none"
                    underlineColorAndroid="transparent"
                    importantForAutofill="no"
                    value={forgotPasswordNewPassword}
                    onChangeText={setForgotPasswordNewPassword}
                    editable={!isSendingCode}
                  />

                  <View style={[styles.modalButtons, { marginTop: spacing.lg }]}>
                    <TouchableOpacity
                      style={[styles.modalButton, styles.modalCancelButton]}
                      onPress={() => {
                        setShowForgotPasswordModal(false);
                        setCodeSent(false);
                        setForgotPasswordEmail("");
                        setForgotPasswordNewPassword("");
                        setForgotPasswordCode("");
                      }}
                      disabled={isSendingCode}
                    >
                      <Text style={styles.modalCancelButtonText}>Cancel</Text>
                    </TouchableOpacity>
                    
                    <TouchableOpacity
                      style={[
                        styles.modalButton,
                        styles.modalVerifyButton,
                        isSendingCode && styles.modalButtonDisabled
                      ]}
                      onPress={handleSendResetCode}
                      disabled={isSendingCode}
                    >
                      <Text style={styles.modalVerifyButtonText}>
                        {isSendingCode ? "Sending..." : "Send Code"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.modalEmail}>{forgotPasswordEmail}</Text>
                  
                  <TextInput
                    ref={forgotPasswordCodeRef}
                    style={styles.modalVerificationInput}
                    placeholder="000000"
                    placeholderTextColor="#B0B8C4"
                    keyboardType="number-pad"
                    maxLength={6}
                    value={forgotPasswordCode}
                    onChangeText={(text) => setForgotPasswordCode(text.replace(/[^0-9]/g, ""))}
                    autoFocus={true}
                  />
                  
                  <View style={styles.modalButtons}>
                    <TouchableOpacity
                      style={[styles.modalButton, styles.modalCancelButton]}
                      onPress={() => {
                        setCodeSent(false);
                        setForgotPasswordCode("");
                      }}
                      disabled={isConfirmingReset}
                    >
                      <Text style={styles.modalCancelButtonText}>Back</Text>
                    </TouchableOpacity>
                    
                    <TouchableOpacity
                      style={[
                        styles.modalButton,
                        styles.modalVerifyButton,
                        (isConfirmingReset || forgotPasswordCode.length !== 6) && styles.modalButtonDisabled
                      ]}
                      onPress={handleConfirmPasswordReset}
                      disabled={isConfirmingReset || forgotPasswordCode.length !== 6}
                    >
                      <Text style={styles.modalVerifyButtonText}>
                        {isConfirmingReset ? "Confirming..." : "Confirm"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  
                  <TouchableOpacity
                    style={styles.resendButton}
                    onPress={handleSendResetCode}
                    disabled={isSendingCode}
                  >
                    <Text style={styles.resendButtonText}>Resend Code</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Verification Code Modal */}
      <Modal
        visible={showVerificationModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowVerificationModal(false)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.modalContainer}
          >
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Email Verification Required</Text>
              <Text style={styles.modalMessage}>
                Please enter the 6-digit verification code sent to your email address:
              </Text>
              <Text style={styles.modalEmail}>{email}</Text>
              
              <TextInput
                style={styles.modalVerificationInput}
                placeholder="000000"
                placeholderTextColor="#B0B8C4"
                keyboardType="number-pad"
                maxLength={6}
                value={verificationCode}
                onChangeText={(text) => setVerificationCode(text.replace(/[^0-9]/g, ""))}
                autoFocus={true}
              />
              
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.modalCancelButton]}
                  onPress={() => {
                    setShowVerificationModal(false);
                    setVerificationCode("");
                  }}
                >
                  <Text style={styles.modalCancelButtonText}>Cancel</Text>
                </TouchableOpacity>
                
                <TouchableOpacity
                  style={[
                    styles.modalButton,
                    styles.modalVerifyButton,
                    (isVerifying || verificationCode.length !== 6) && styles.modalButtonDisabled
                  ]}
                  onPress={handleVerifyCode}
                  disabled={isVerifying || verificationCode.length !== 6}
                >
                  <Text style={styles.modalVerifyButtonText}>
                    {isVerifying ? "Verifying..." : "Verify"}
                  </Text>
                </TouchableOpacity>
              </View>
              
              <TouchableOpacity
                style={styles.resendButton}
                onPress={async () => {
                  try {
                    const response = await api.resendVerificationEmail(email.trim().toLowerCase());
                    if (response.ok) {
                      Alert.alert("Email Sent", "A new verification code has been sent to your email.");
                    } else {
                      Alert.alert("Error", response.message || "Failed to resend verification email.");
                    }
                  } catch (error) {
                    Alert.alert("Error", "An error occurred. Please try again.");
                  }
                }}
              >
                <Text style={styles.resendButtonText}>Resend Verification Email</Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

export default LoginScreen;

