import React, { useState, useRef, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";
import { StatusBar } from "expo-status-bar";

type AuthStackNavigation = NativeStackNavigationProp<
  {
    Login: { showVerification?: boolean; email?: string; verificationCode?: string } | undefined;
    Register: undefined;
  },
  "Register"
>;

const RegisterScreen = () => {
  const navigation = useNavigation<AuthStackNavigation>();
  const { register } = useAuth();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [isConfirmPasswordFocused, setIsConfirmPasswordFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const confirmPasswordInputRef = useRef<TextInput>(null);

  // Password validation function
  const validatePassword = (pwd: string): { isValid: boolean; errors: string[] } => {
    const errors: string[] = [];
    
    if (pwd.length < 8) {
      errors.push("Must contain at least 8 characters");
    }
    
    if (!/[A-Z]/.test(pwd)) {
      errors.push("Must contain at least 1 uppercase letter");
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  };

  // Check password requirements in real-time
  const passwordValidation = useMemo(() => validatePassword(password), [password]);
  const isPasswordEmpty = !password || password.trim().length === 0;
  // Only check validation if password is NOT empty
  const hasMinLength = isPasswordEmpty ? false : password.length >= 8;
  const hasUppercase = isPasswordEmpty ? false : /[A-Z]/.test(password);
  
  // Check confirm password requirements in real-time
  const confirmPasswordValidation = useMemo(() => validatePassword(confirmPassword), [confirmPassword]);
  const isConfirmPasswordEmpty = !confirmPassword || confirmPassword.trim().length === 0;
  // Only check validation if confirm password is NOT empty
  const confirmHasMinLength = isConfirmPasswordEmpty ? false : confirmPassword.length >= 8;
  const confirmHasUppercase = isConfirmPasswordEmpty ? false : /[A-Z]/.test(confirmPassword);

  const handleRegister = async () => {
    // Validate password strength
    const validation = validatePassword(password);
    if (!validation.isValid) {
      Alert.alert(
        "Weak Password",
        `Please ensure your password:\n${validation.errors.map(e => `• ${e}`).join("\n")}`
      );
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert("Password Mismatch", "Passwords do not match");
      return;
    }
    
    setIsSubmitting(true);
    const result = await register({ name, email, password, company });
    if (result) {
      // Registration successful - navigate to login with verification field shown
      // The Alert is already shown in AuthContext and will auto-dismiss after 5 seconds
      // or when user clicks OK - both will trigger navigation
      navigation.navigate("Login", { showVerification: true, email: email.trim() });
    }
    setIsSubmitting(false);
  };

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background
    },
    scrollContent: {
      padding: spacing.lg,
      paddingTop: 80
    },
    title: {
      fontSize: 32,
      fontWeight: "800",
      color: colors.textPrimary
    },
    titleWithShadow: {
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 0 },
      textShadowRadius: 4,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3,
      top: -1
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
    subtitle: {
      marginTop: spacing.sm,
      color: colors.textSecondary,
      marginBottom: spacing.lg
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
      marginTop: spacing.sm,
      marginBottom: spacing.xs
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
      backgroundColor: colors.electricGreen,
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
    inputError: {
      borderColor: "#EF4444",
      borderWidth: 2
    },
    passwordRequirements: {
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
      padding: spacing.sm,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F8F9FA",
      borderRadius: radius.sm
    },
    requirementsTitle: {
      fontSize: 11,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    requirementItem: {
      marginVertical: 2
    },
    requirementDefault: {
      fontSize: 11,
      color: colors.textSecondary,
      fontWeight: "600"
    },
    requirementText: {
      fontSize: 11,
      color: "#EF4444",
      fontWeight: "600"
    },
    requirementMet: {
      color: "#00EB00",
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
      >
        <Text style={styles.title}>
          <Text style={styles.titleWithShadowLight}>Join </Text>
          <Text style={[styles.titleWithShadowLight, { color: "#00FF00" }]}>Infi</Text>
          <Text style={[styles.titleWithShadowLight, { color: colors.electricBlue }]}>Net</Text>
        </Text>
        <Text style={styles.subtitle}>
          Connect → Automate → Dominate with InfiNet
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>Full Name</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Amir Hteit"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            autoComplete="name"
            textContentType="name"
            autoCapitalize="words"
            underlineColorAndroid="transparent"
            value={name}
            onChangeText={setName}
          />

          <Text style={styles.label}>Company</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. InfiNet"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            autoComplete="organization"
            textContentType="organizationName"
            autoCapitalize="words"
            underlineColorAndroid="transparent"
            value={company}
            onChangeText={setCompany}
          />

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. you@mail.com"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            underlineColorAndroid="transparent"
            value={email}
            onChangeText={setEmail}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            ref={passwordInputRef}
            style={[
              styles.input,
              password.length > 0 && !passwordValidation.isValid && styles.inputError
            ]}
            placeholder="••••••••"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            secureTextEntry
            autoComplete="password-new"
            textContentType="newPassword"
            passwordRules="minlength: 8; required: upper;"
            underlineColorAndroid="transparent"
            value={password}
            onChangeText={setPassword}
            onFocus={() => {
              setIsPasswordFocused(true);
              setTimeout(() => {
                passwordInputRef.current?.measureInWindow((x, y, width, height) => {
                  scrollViewRef.current?.scrollTo({ y: y - 200, animated: true });
                });
              }, 200);
            }}
            onBlur={() => {
              setIsPasswordFocused(false);
            }}
          />
          {(isPasswordFocused || password.length > 0) && (
            <View style={styles.passwordRequirements}>
              <Text style={styles.requirementsTitle}>Password must:</Text>
              <View style={styles.requirementItem}>
                {password === "" || (password && password.trim().length === 0) ? (
                  <Text style={styles.requirementDefault}>
                    • At least 8 characters
                  </Text>
                ) : (password && password.length >= 8) ? (
                  <Text style={styles.requirementMet}>
                    ✓ At least 8 characters
                  </Text>
                ) : (
                  <Text style={styles.requirementText}>
                    ✗ At least 8 characters
                  </Text>
                )}
              </View>
              <View style={styles.requirementItem}>
                {password === "" || (password && password.trim().length === 0) ? (
                  <Text style={styles.requirementDefault}>
                    • At least 1 uppercase letter
                  </Text>
                ) : (password && /[A-Z]/.test(password)) ? (
                  <Text style={styles.requirementMet}>
                    ✓ At least 1 uppercase letter
                  </Text>
                ) : (
                  <Text style={styles.requirementText}>
                    ✗ At least 1 uppercase letter
                  </Text>
                )}
              </View>
            </View>
          )}

          <Text style={styles.label}>Confirm Password</Text>
          <TextInput
            ref={confirmPasswordInputRef}
            style={[
              styles.input,
              confirmPassword.length > 0 && !confirmPasswordValidation.isValid && styles.inputError
            ]}
            placeholder="••••••••"
            placeholderTextColor={isDark ? "#666666" : "#B0B8C4"}
            secureTextEntry
            autoComplete="password-new"
            textContentType="newPassword"
            passwordRules="minlength: 8; required: upper;"
            underlineColorAndroid="transparent"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            onFocus={() => {
              setIsConfirmPasswordFocused(true);
              setTimeout(() => {
                confirmPasswordInputRef.current?.measureInWindow((x, y, width, height) => {
                  scrollViewRef.current?.scrollTo({ y: y - 200, animated: true });
                });
              }, 200);
            }}
            onBlur={() => {
              setIsConfirmPasswordFocused(false);
            }}
          />
          {(isConfirmPasswordFocused || confirmPassword.length > 0) && (
            <View style={styles.passwordRequirements}>
              <Text style={styles.requirementsTitle}>Confirm password must:</Text>
              <View style={styles.requirementItem}>
                {confirmPassword === "" || (confirmPassword && confirmPassword.trim().length === 0) ? (
                  <Text style={styles.requirementDefault}>
                    • At least 8 characters
                  </Text>
                ) : (confirmPassword && confirmPassword.length >= 8) ? (
                  <Text style={styles.requirementMet}>
                    ✓ At least 8 characters
                  </Text>
                ) : (
                  <Text style={styles.requirementText}>
                    ✗ At least 8 characters
                  </Text>
                )}
              </View>
              <View style={styles.requirementItem}>
                {confirmPassword === "" || (confirmPassword && confirmPassword.trim().length === 0) ? (
                  <Text style={styles.requirementDefault}>
                    • At least 1 uppercase letter
                  </Text>
                ) : (confirmPassword && /[A-Z]/.test(confirmPassword)) ? (
                  <Text style={styles.requirementMet}>
                    ✓ At least 1 uppercase letter
                  </Text>
                ) : (
                  <Text style={styles.requirementText}>
                    ✗ At least 1 uppercase letter
                  </Text>
                )}
              </View>
            </View>
          )}

          <TouchableOpacity
            style={[styles.button, isSubmitting && styles.buttonDisabled]}
            onPress={handleRegister}
            disabled={isSubmitting}
          >
            <Text style={styles.buttonLabel}>
              {isSubmitting ? "Creating Account..." : "Register"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate("Login")}>
            <Text style={styles.switchLabel}>
              Already Have Access? <Text style={styles.switchLabelHighlight}>Login</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default RegisterScreen;

