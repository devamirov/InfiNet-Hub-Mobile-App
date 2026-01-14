import React, { useEffect, useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Image,
  Keyboard,
  Modal,
  Linking,
  Platform,
  Switch
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NavigationProp } from "@react-navigation/native";
import type { TabParamList } from "@navigation/AppTabs";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { SectionHeader } from "@components/SectionHeader";
import { useAuth } from "@contexts/AuthContext";
import { useAppData } from "@contexts/AppDataContext";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";
import { saveItem, getItem, StorageKeys } from "@store/storage";
import { api } from "@services/api";
import type { Activity } from "@types";

// Helper function to copy avatar image to persistent storage
const copyAvatarToPersistentStorage = async (sourceUri: string): Promise<string> => {
  try {
    const persistentDir = FileSystem.documentDirectory + "avatars/";
    // Ensure directory exists
    const dirInfo = await FileSystem.getInfoAsync(persistentDir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(persistentDir, { intermediates: true });
    }
    // Create unique filename with timestamp
    const timestamp = Date.now();
    const persistentPath = `${persistentDir}avatar_${timestamp}.jpg`;
    // Copy file to persistent location
    await FileSystem.copyAsync({
      from: sourceUri,
      to: persistentPath
    });
    return persistentPath;
  } catch (error) {
    if (__DEV__) {
      console.warn("Failed to copy avatar to persistent storage:", error instanceof Error ? error.message : "Unknown error");
    }
    // Fallback to original URI if copy fails
    return sourceUri;
  }
};

// Helper function to convert image to base64 for cross-device sync
const convertImageToBase64 = async (imageUri: string): Promise<string | null> => {
  try {
    const base64 = await FileSystem.readAsStringAsync(imageUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    // Return with data URI prefix for easy identification
    return `data:image/jpeg;base64,${base64}`;
  } catch (error) {
    if (__DEV__) {
      console.warn('Failed to convert image to base64:', error instanceof Error ? error.message : "Unknown error");
    }
    return null;
  }
};

// Helper function for user-specific Profile UI state key
const getUserProfileUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.PROFILE_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.PROFILE_UI_STATE}:${sanitizedEmail}`;
};

// Type for Profile UI state
type ProfileUIState = {
  name: string;
  company: string;
  selectedPreset: number | null;
  isEditingAvatar: boolean;
  showChangePassword: boolean;
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
  showAllNotifications: boolean;
};

// Local avatar images - load instantly from assets
const fallbackAvatars = [
  require("@assets/images/avatar-1-automation-best-practices.png"),
  require("@assets/images/avatar-2-infinet-hub-bot-beta.png"),
  require("@assets/images/avatar-3-infinet-hub-bot-gamma.png"),
  require("@assets/images/avatar-4-infinet-hub-bot-delta.png"),
  require("@assets/images/avatar-5-infinet-hub-bot-epsilon.png")
] as const;

// Legacy URL mapping for backward compatibility (migrate old users)
const legacyAvatarUrls = [
  "https://robohash.org/Automation%20best%20practices%20for%20creative%20agencies-Confident-1.png?size=512x512&set=set1",
  "https://robohash.org/infinet-hub-bot-beta.png?size=200x200&set=set1",
  "https://robohash.org/infinet-hub-bot-gamma.png?size=200x200&set=set1",
  "https://robohash.org/infinet-hub-bot-delta.png?size=200x200&set=set1",
  "https://robohash.org/infinet-hub-bot-epsilon.png?size=200x200&set=set1"
] as const;

// Helper to get avatar source - handles both local images and URI strings
const getAvatarSource = (avatarUri: string | null): any => {
  if (!avatarUri) {
    return null;
  }
  
  // Check if it's base64 (data URI) - for cross-device sync
  if (avatarUri.startsWith('data:image')) {
    return { uri: avatarUri };
  }
  
  // Check if it's a preset identifier (format: "preset:0", "preset:1", etc.)
  if (avatarUri.startsWith("preset:")) {
    const index = parseInt(avatarUri.split(":")[1], 10);
    if (!isNaN(index) && index >= 0 && index < fallbackAvatars.length) {
      return fallbackAvatars[index];
    }
  }
  
  // Check if it's a legacy URL and map to local image
  const legacyIndex = legacyAvatarUrls.findIndex((url) => url === avatarUri);
  if (legacyIndex >= 0) {
    return fallbackAvatars[legacyIndex];
  }
  
  // Check if it's a URL (http/https) or local file path
  return { uri: avatarUri };
};

// Helper to check if avatarUri matches a preset (handles both legacy URLs and local images)
const getPresetIndex = (avatarUri: string | null): number | null => {
  if (!avatarUri) {
    return null;
  }
  
  // Check legacy URLs
  const legacyIndex = legacyAvatarUrls.findIndex((url) => url === avatarUri);
  if (legacyIndex >= 0) {
    return legacyIndex;
  }
  
  // For local images, we'll use a special identifier format
  // Since we can't compare image sources directly, we'll store preset indices differently
  // This will be handled in handleSelectAvatar
  return null;
};

const ProfileScreen = () => {
  const navigation = useNavigation<NavigationProp<TabParamList>>();
  const { user, updateProfile, logout, changePassword, token } = useAuth();
  const { profileNotifications, aiChatMessages, toolHistory, clearCache, markNotificationAsRead, refreshNotifications, appendToolHistory } = useAppData();
  const { isDark, toggleTheme } = useTheme();
  const colors = getColors(isDark);
  
  // Track last refresh to prevent excessive refreshes
  const lastProfileRefreshRef = React.useRef<number>(0);
  
  // Refresh notifications when Profile screen is focused to ensure latest notifications are shown
  useFocusEffect(
    React.useCallback(() => {
      if (user?.id) {
        // Debounce: Don't refresh if we refreshed less than 3 seconds ago
        const now = Date.now();
        if (now - lastProfileRefreshRef.current < 3000) {
          return;
        }
        lastProfileRefreshRef.current = now;
        refreshNotifications().catch((error) => console.warn("Failed to refresh notifications", error));
      }
    }, [user?.id, refreshNotifications])
  );
  
  // Show profile notifications, sorted by timestamp (newest first)
  const sortedNotifications = useMemo(() => {
    return [...profileNotifications].sort((a, b) => 
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [profileNotifications]);
  
  const unreadCount = useMemo(() => {
    return profileNotifications.filter((n) => !n.read).length;
  }, [profileNotifications]);
  const [showAllNotifications, setShowAllNotifications] = useState(false);
  const [name, setName] = useState(user?.name ?? "");
  const [company, setCompany] = useState(user?.company ?? "");
  const [avatarUri, setAvatarUri] = useState<string | null>(user?.avatar ?? null);
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null);
  const [isEditingAvatar, setIsEditingAvatar] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showContactSupportDropdown, setShowContactSupportDropdown] = useState(false);
  const [showAppPoliciesDropdown, setShowAppPoliciesDropdown] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Update all fields when user changes (e.g., after login or profile refresh)
  useEffect(() => {
    if (user) {
      setName(user.name ?? "");
      setCompany(user.company ?? "");
      setAvatarUri(user.avatar ?? null);
    } else {
      // If user is null (logged out), clear fields
      setName("");
      setCompany("");
      setAvatarUri(null);
    }
  }, [user]);

  useEffect(() => {
    if (!avatarUri) {
      setSelectedPreset(null);
      return;
    }
    // Check if it's a preset identifier (format: "preset:0", "preset:1", etc.)
    if (avatarUri.startsWith("preset:")) {
      const index = parseInt(avatarUri.split(":")[1], 10);
      if (!isNaN(index) && index >= 0 && index < fallbackAvatars.length) {
        setSelectedPreset(index);
        return;
      }
    }
    // Check if it's a legacy URL - migrate to preset format
    const presetIndex = getPresetIndex(avatarUri);
    if (presetIndex !== null && !avatarUri.startsWith("preset:")) {
      // Automatically migrate legacy URL to preset format (only if not already migrated)
      setAvatarUri(`preset:${presetIndex}`);
      setSelectedPreset(presetIndex);
    } else {
      setSelectedPreset(null);
    }
  }, [avatarUri]);

  // Load Profile UI state from storage
  useEffect(() => {
    const loadProfileUIState = async () => {
      try {
        const key = getUserProfileUIStateKey(user?.email);
        const stored = await getItem<ProfileUIState>(key);
        if (stored) {
          // Only restore if user data hasn't changed (to avoid overwriting fresh data)
          if (stored.name && name === (user?.name ?? "")) {
            setName(stored.name);
          }
          if (stored.company && company === (user?.company ?? "")) {
            setCompany(stored.company);
          }
          setSelectedPreset(stored.selectedPreset ?? null);
          setIsEditingAvatar(stored.isEditingAvatar ?? false);
          setShowChangePassword(stored.showChangePassword ?? false);
          setCurrentPassword(stored.currentPassword ?? "");
          setNewPassword(stored.newPassword ?? "");
          setConfirmNewPassword(stored.confirmNewPassword ?? "");
          setShowAllNotifications(stored.showAllNotifications ?? false);
        }
      } catch (error) {
        if (__DEV__) {
          console.warn("Failed to load Profile UI state:", error instanceof Error ? error.message : "Unknown error");
        }
      }
    };
    if (user?.email) {
      loadProfileUIState().catch(() => undefined);
    }
  }, [user?.email]);

  // Persist Profile UI state (debounced)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const state: ProfileUIState = {
        name,
        company,
        selectedPreset,
        isEditingAvatar,
        showChangePassword,
        currentPassword,
        newPassword,
        confirmNewPassword,
        showAllNotifications
      };
      const key = getUserProfileUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [name, company, selectedPreset, isEditingAvatar, showChangePassword, currentPassword, newPassword, confirmNewPassword, showAllNotifications, user?.email]);

  // Check if there are any changes to save
  const hasChanges = useMemo(() => {
    return (
      name !== (user?.name ?? "") ||
      company !== (user?.company ?? "") ||
      avatarUri !== (user?.avatar ?? null)
    );
  }, [name, company, avatarUri, user?.name, user?.company, user?.avatar]);

  const handleSave = async () => {
    setIsSaving(true);
    
    // Track what changed for activity description
    const changes: string[] = [];
    if (name !== (user?.name ?? "")) {
      changes.push("name");
    }
    if (company !== (user?.company ?? "")) {
      changes.push("company");
    }
    if (avatarUri !== (user?.avatar ?? null)) {
      changes.push("profile picture");
    }
    
    const success = await updateProfile({ name, company, avatar: avatarUri });
    if (success && changes.length > 0) {
      // Create activity for profile update (include profile picture changes)
        const changeText = changes.length === 1 
          ? changes[0] 
          : changes.length === 2 
          ? `${changes[0]} and ${changes[1]}`
          : `${changes.slice(0, -1).join(", ")}, and ${changes[changes.length - 1]}`;
        
      // Log to activity feed without showing in Notifications or Tools history UI
      const profileActivity = {
          id: `profile-${Date.now()}`,
        tool: "Profile Updated",
        input: { changes },
        output: {},
        summary: `Updated ${changeText}`,
          timestamp: new Date().toISOString(),
        source: "profile",
        hiddenFromTools: true
      } as const;
      await appendToolHistory(profileActivity as any);
      
      Alert.alert("Profile updated", "Your details are synced across InfiNet Hub.");
    }
    setIsSaving(false);
    setIsEditingAvatar(false);
  };

  const handleClearCache = async () => {
    await clearCache();
    Alert.alert("Cache cleared", "AI chat, tool history, and Projects page history cleared. Project data (tickets, files, invoices) preserved.");
  };

  const handleNotificationPress = async (notification: Activity) => {
    // Mark as read if unread
    if (!notification.read) {
      await markNotificationAsRead(notification.id);
    }

    // Navigate to Projects screen with appropriate params based on notification type
    if (notification.type === "Project") {
      // Progress Update, Project Completed, Project Confirmed, File Uploaded by Admin
      navigation.navigate("Projects", {
        projectId: notification.projectId || undefined,
        tab: notification.title === "Progress Update" || notification.title === "Project Completed" 
          ? "overview" 
          : notification.title.includes("File") 
          ? "files" 
          : "overview"
      } as any);
    } else if (notification.type === "Ticket") {
      // New Reply to Your Ticket, Ticket Closed
      navigation.navigate("Projects", {
        projectId: notification.projectId || undefined,
        tab: "tickets",
        ticketId: notification.ticketId || undefined
      } as any);
    } else if (notification.type === "Invoice") {
      // New Invoice Available, Invoice Uploaded by Admin
      navigation.navigate("Projects", {
        projectId: notification.projectId || undefined,
        tab: "invoices",
        invoiceId: notification.invoiceId || undefined
      } as any);
    }
  };

  const handleSelectAvatar = (index: number) => {
    // Store preset identifier instead of image source
    setAvatarUri(`preset:${index}`);
    setSelectedPreset(index);
    setIsEditingAvatar(false);
  };

  const handleImagePick = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission needed", "Allow photo access to upload an avatar.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9
    });
    if (!result.canceled && result.assets?.length) {
      const tempUri = result.assets[0].uri;
      // Copy image to persistent storage before setting it
      const persistentUri = await copyAvatarToPersistentStorage(tempUri);
      
      // Convert to base64 for cross-device sync
      const base64Avatar = await convertImageToBase64(persistentUri);
      
      // Store base64 in avatarUri (will be synced to user_preferences)
      // Keep local path in AsyncStorage for performance
      if (base64Avatar) {
        setAvatarUri(base64Avatar);
        // Also save local path to AsyncStorage for fast access
        if (user?.id) {
          const avatarsMap = await getItem<Record<string, string | null>>(StorageKeys.USER_AVATARS) ?? {};
          avatarsMap[user.id] = persistentUri;
          await saveItem(StorageKeys.USER_AVATARS, avatarsMap);
        }
        
        // CRITICAL: Sync base64 to user_preferences immediately for cross-device sync
        // Don't wait for user to click Save button
        try {
          if (__DEV__) {
            console.log('🔄 Syncing base64 avatar to server...', {
              base64Length: base64Avatar.length,
              base64Preview: base64Avatar.substring(0, 50) + '...'
            });
          }
          const success = await updateProfile({ avatar: base64Avatar });
          if (__DEV__) {
            console.log(success ? '✅ Avatar synced to server' : '❌ Failed to sync avatar');
          }
        } catch (error) {
          if (__DEV__) {
            console.warn('Failed to sync avatar to server immediately:', error instanceof Error ? error.message : "Unknown error");
          }
          // Continue anyway - user can save later
        }
      } else {
        // Fallback to local path if base64 conversion fails
        setAvatarUri(persistentUri);
      }
      
      setSelectedPreset(null);
      setIsEditingAvatar(false);
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarUri(null);
    setSelectedPreset(null);
    setIsEditingAvatar(false);
  };

  const toggleAvatarActions = () => {
    setIsEditingAvatar((prev) => !prev);
  };

  const validatePassword = (pwd: string): { isValid: boolean; errors: string[] } => {
    const errors: string[] = [];
    
    if (pwd.length < 6) {
      errors.push("Must contain at least 6 characters");
    }
    
    if (!/[A-Z]/.test(pwd)) {
      errors.push("Must contain at least 1 uppercase letter");
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmNewPassword) {
      Alert.alert("Missing Fields", "Please fill in all password fields");
      return;
    }

    // Validate new password
    const validation = validatePassword(newPassword);
    if (!validation.isValid) {
      Alert.alert(
        "Weak Password",
        `Please ensure your new password:\n${validation.errors.map(e => `• ${e}`).join("\n")}`
      );
      return;
    }

    if (newPassword !== confirmNewPassword) {
      Alert.alert("Password Mismatch", "New password and confirm password do not match");
      return;
    }

    setIsChangingPassword(true);
    const success = await changePassword(currentPassword, newPassword);
    setIsChangingPassword(false);

    if (success) {
      Alert.alert("Success", "Password changed successfully");
      setShowChangePassword(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    }
  };

  const handleDeleteAccount = async () => {
    if (!token) {
      Alert.alert("Error", "You must be logged in to delete your account");
      return;
    }

    if (deleteConfirmationText !== "DELETE") {
      Alert.alert("Invalid Confirmation", 'Please type "DELETE" to confirm account deletion');
      return;
    }

    setIsDeletingAccount(true);
    try {
      const response = await api.deleteAccount(token);
      
      if (response.ok) {
        Alert.alert(
          "Account Deleted",
          "Your account and all associated data have been permanently deleted.",
          [
            {
              text: "OK",
              onPress: async () => {
                // Logout and navigate to login
                await logout();
                setShowDeleteAccountModal(false);
                setDeleteConfirmationText("");
              }
            }
          ]
        );
      } else {
        Alert.alert(
          "Deletion Failed",
          response.message || "Failed to delete account. Please try again or contact support."
        );
      }
    } catch (error: any) {
      Alert.alert(
        "Error",
        error.message || "An unexpected error occurred. Please try again or contact support."
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const styles = useMemo(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.lg + 100
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.lg
  },
  headerCopy: {
    flex: 1
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.textPrimary
  },
  subtitle: {
    color: colors.textSecondary,
    marginBottom: spacing.lg
  },
  avatarContainer: {
    alignItems: "center",
    marginRight: spacing.lg,
    position: "relative"
  },
  avatarImage: {
    width: 88,
    height: 88,
    borderRadius: 44
  },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: `${colors.electricBlue}20`,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarPlaceholderText: {
    fontSize: 32,
    fontWeight: "700",
    color: colors.electricBlue
  },
  avatarUploadButton: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.electricBlue,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4
  },
  avatarUploadLabel: {
    fontSize: 12,
    fontWeight: "600",
      color: isDark ? "#000000" : colors.textPrimary,
      ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {})
  },
  avatarActionRow: {
    flexDirection: "row",
    gap: spacing.xs,
    position: "absolute",
    top: 123.78,
    alignSelf: "center"
  },
  avatarActionButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3
  },
  avatarActionLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: "600"
  },
  presetContainer: {
    marginBottom: spacing.lg
  },
  presetTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    marginTop: 7.56
  },
  presetRow: {
    flexDirection: "row",
    justifyContent: "space-between"
  },
  presetOption: {
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent"
  },
  presetOptionSelected: {
    borderColor: colors.electricBlue
  },
  presetImage: {
    width: 56,
    height: 56
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border
  },
  label: {
    marginTop: spacing.sm,
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: "600"
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    marginTop: spacing.xs,
    textAlign: "left",
    writingDirection: "ltr",
    overflow: "hidden"
  },
  value: {
    marginTop: spacing.xs,
    color: colors.textPrimary,
    fontWeight: "600"
  },
    darkModeSection: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: spacing.md,
      marginBottom: spacing.sm
    },
    darkModeLabelContainer: {
      flex: 1
    },
    darkModeDescription: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2
    },
    darkModeTitle: {
      color: isDark ? colors.textPrimary : "#000000",
      fontWeight: "700"
    },
  primaryButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.electricBlue,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  primaryButtonLabel: {
      color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20
  },
  buttonDisabled: {
    opacity: 0.6
  },
  notificationRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingVertical: spacing.md
  },
  notificationRowUnread: {
      backgroundColor: isDark ? `${colors.electricBlue}15` : "#F1FBFF",
    paddingLeft: spacing.sm,
    borderLeftWidth: 3,
    borderLeftColor: colors.electricBlue
  },
  notificationHeader: {
    marginBottom: spacing.sm
  },
  titleWithBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  notificationTitleText: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.textPrimary
  },
  notificationSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    flexShrink: 1
  },
  badge: {
    backgroundColor: "#FF3B30",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    // iOS 3D effects
    ...Platform.select({
      ios: {
        shadowColor: "#FF3B30",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.6,
        shadowRadius: 4,
        transform: [{ scale: 1.05 }],
      },
      default: {}
    })
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700"
  },
  unreadDot: {
    color: "#FF3B30",
    fontWeight: "700"
  },
  notificationTitle: {
    fontWeight: "600",
    color: colors.textPrimary
  },
  notificationBody: {
    color: colors.textSecondary,
    marginTop: spacing.xs
  },
  notificationMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs
  },
  emptyText: {
    textAlign: "center",
    color: colors.textSecondary
  },
  viewAllButton: {
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: `${colors.electricBlue}20`,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3
  },
  viewAllButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "600"
  },
  notificationsScrollView: {
    maxHeight: 400
  },
  notificationsScrollContent: {
    paddingBottom: spacing.sm
  },
  metaText: {
    color: colors.textSecondary,
    marginBottom: spacing.md
  },
  secondaryButton: {
    backgroundColor: colors.electricGreen,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  secondaryLabel: {
      color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20
  },
  logoutButton: {
      backgroundColor: isDark ? "#2A1A1A" : "#FFEFF0",
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FF5A5F",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  logoutLabel: {
    color: "#FF5A5F",
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20
  },
  changePasswordButton: {
    marginTop: spacing.xs + 11,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs + 38,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#FF5A5F",
      backgroundColor: isDark ? "#2A1A1A" : "#FFEFF0",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4
  },
  changePasswordButtonLabel: {
    color: "#FF5A5F",
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 20
  },
    changePasswordLabel: {
      color: isDark ? colors.textPrimary : "#000000",
      fontWeight: "700"
    },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    width: "100%",
    maxWidth: 400
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: spacing.lg
  },
  modalButtonRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.lg
  },
  modalButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  modalButtonCancel: {
    backgroundColor: colors.electricGreen
  },
  modalButtonCancelLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
      ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {})
  },
  modalButtonConfirm: {
    backgroundColor: colors.electricBlue
  },
  modalButtonConfirmLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
      ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {})
  },
  contactSupportSection: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  contactSupportHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm
  },
  contactSupportLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary
  },
  contactSupportDropdown: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    gap: spacing.xs
  },
  contactSupportOption: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: `${colors.electricBlue}10`,
    gap: spacing.sm,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 8
  },
  contactSupportOptionText: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: "500"
  },
  appPoliciesSection: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  appPoliciesHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.sm
  },
  appPoliciesLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary
  },
  appPoliciesDropdown: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    gap: spacing.xs
  },
  appPoliciesOption: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: `${colors.electricBlue}10`,
    gap: spacing.sm,
    ...(Platform.OS === "android" ? {} : {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.2,
      shadowRadius: 6,
    }),
    elevation: 0,
    overflow: "hidden"
  },
  appPoliciesOptionText: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: "500"
  },
  shieldIconContainer: {
    marginTop: -2
  },
  termsIconContainer: {
    width: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center"
  },
  termsIcon: {
    width: 20,
    height: 20
  },
  deleteAccountSection: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  deleteAccountLabel: {
    color: "#FF5A5F",
    fontWeight: "700"
  },
  deleteAccountDescription: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    lineHeight: 18
  },
  deleteAccountButton: {
    backgroundColor: isDark ? "#2A1A1A" : "#FFEFF0",
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#FF5A5F",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  deleteAccountButtonLabel: {
    color: "#FF5A5F",
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20
  },
  deleteAccountWarningText: {
    fontSize: 14,
    color: colors.textPrimary,
    marginTop: spacing.md,
    lineHeight: 20
  },
  deleteAccountWarningItem: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    marginLeft: spacing.sm,
    lineHeight: 18
  },
  modalButtonDelete: {
    backgroundColor: "#FF5A5F"
  },
  modalButtonDeleteLabel: {
    color: "#FFFFFF",
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {})
  }
  }), [colors, isDark]);

  return (
    <ScrollView 
      style={styles.container} 
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={() => Keyboard.dismiss()}
    >
      <View style={styles.header}>
        <View style={styles.avatarContainer}>
          {avatarUri ? (
            <Image source={getAvatarSource(avatarUri) || undefined} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarPlaceholderText}>{name?.charAt(0) ?? "?"}</Text>
            </View>
          )}
          <TouchableOpacity style={styles.avatarUploadButton} onPress={avatarUri ? toggleAvatarActions : handleImagePick}>
            <Text style={styles.avatarUploadLabel}>{avatarUri ? "Edit" : "Upload"}</Text>
          </TouchableOpacity>
          {avatarUri && isEditingAvatar ? (
            <View style={styles.avatarActionRow}>
              <TouchableOpacity style={styles.avatarActionButton} onPress={handleImagePick}>
                <Text style={styles.avatarActionLabel}>Change</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.avatarActionButton} onPress={handleRemoveAvatar}>
                <Text style={styles.avatarActionLabel}>Remove</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Profile Settings</Text>
          <Text style={styles.subtitle}>Manage identity and preferences</Text>
        </View>
      </View>

      <View style={styles.presetContainer}>
        <Text style={styles.presetTitle}>Choose an Avatar:</Text>
        <View style={styles.presetRow}>
          {fallbackAvatars.map((source, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.presetOption,
                selectedPreset === index && styles.presetOptionSelected
              ]}
              onPress={() => handleSelectAvatar(index)}
            >
              <Image 
                source={source} 
                style={styles.presetImage}
              />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <SectionHeader title="Account" />
        <Text style={styles.label}>Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Your Name"
          placeholderTextColor={isDark ? "#666666" : "#CCCCCC"}
        />

        <Text style={styles.label}>Company</Text>
        <TextInput
          style={styles.input}
          value={company}
          onChangeText={setCompany}
          placeholder="Company / Organization"
          placeholderTextColor={isDark ? "#666666" : "#CCCCCC"}
        />

        <Text style={styles.label}>Email</Text>
        <Text style={styles.value}>{user?.email}</Text>

        <View style={styles.darkModeSection}>
          <View style={styles.darkModeLabelContainer}>
            <Text style={[styles.label, styles.darkModeTitle]}>Dark Mode</Text>
            <Text style={styles.darkModeDescription}>Switch to dark theme</Text>
          </View>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: colors.border, true: "#00EB00" }}
            thumbColor={isDark ? "#000000" : colors.surface}
            ios_backgroundColor={colors.border}
          />
        </View>

        <Text style={[styles.label, styles.changePasswordLabel]}>Change Password</Text>
        <TouchableOpacity
          style={styles.changePasswordButton}
          onPress={() => setShowChangePassword(true)}
        >
          <Text style={styles.changePasswordButtonLabel}>Change Password</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.primaryButton, (!hasChanges || isSaving) && styles.buttonDisabled]}
          onPress={handleSave}
          disabled={!hasChanges || isSaving}
        >
          <Text style={styles.primaryButtonLabel}>
            {isSaving ? "Saving..." : "Save Changes"}
          </Text>
        </TouchableOpacity>

        <View style={styles.deleteAccountSection}>
          <Text style={[styles.label, styles.deleteAccountLabel]}>Delete Account</Text>
          <Text style={styles.deleteAccountDescription}>
            Permanently delete your account and all associated data. This action cannot be undone.
          </Text>
          <TouchableOpacity
            style={styles.deleteAccountButton}
            onPress={() => setShowDeleteAccountModal(true)}
          >
            <Text style={styles.deleteAccountButtonLabel}>Delete Account</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.contactSupportSection}>
          <TouchableOpacity 
            style={styles.contactSupportHeader}
            onPress={() => setShowContactSupportDropdown(!showContactSupportDropdown)}
          >
            <Text style={styles.contactSupportLabel}>Contact Support</Text>
            <Ionicons 
              name={showContactSupportDropdown ? "chevron-up" : "chevron-down"} 
              size={20} 
              color={colors.textSecondary} 
            />
          </TouchableOpacity>
          
          {showContactSupportDropdown && (
            <View style={styles.contactSupportDropdown}>
              <TouchableOpacity 
                style={styles.contactSupportOption}
                onPress={() => {
                  const whatsappUrl = `https://wa.me/96181460699`;
                  Linking.openURL(whatsappUrl).catch(() => {
                    Alert.alert("Error", "Unable to open WhatsApp");
                  });
                }}
              >
                <Ionicons name="logo-whatsapp" size={20} color="#25D366" />
                <Text style={styles.contactSupportOptionText}>Chat with us on WhatsApp</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.contactSupportOption}
                onPress={() => {
                  const emailUrl = `mailto:admin@infinet.services`;
                  Linking.openURL(emailUrl).catch(() => {
                    Alert.alert("Error", "Unable to open email client");
                  });
                }}
              >
                <Ionicons name="mail-outline" size={20} color={colors.electricBlue} />
                <Text style={styles.contactSupportOptionText}>Send us an email</Text>
        </TouchableOpacity>
            </View>
          )}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.notificationHeader}>
          <View style={styles.titleWithBadge}>
            <Text style={styles.notificationTitleText}>In-App Notifications</Text>
            {unreadCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.notificationSubtitle} numberOfLines={1}>Project updates and important messages</Text>
        </View>
        {showAllNotifications ? (
          <ScrollView 
            style={styles.notificationsScrollView}
            contentContainerStyle={styles.notificationsScrollContent}
            showsVerticalScrollIndicator={true}
          >
        {sortedNotifications.map((notification) => (
          <TouchableOpacity
            key={notification.id}
            style={[
              styles.notificationRow,
              !notification.read && styles.notificationRowUnread
            ]}
            onPress={() => handleNotificationPress(notification)}
          >
            <Text style={styles.notificationTitle}>
              {notification.title}
              {!notification.read && <Text style={styles.unreadDot}> •</Text>}
            </Text>
            <Text style={styles.notificationBody}>{notification.description}</Text>
            <Text style={styles.notificationMeta}>
              {new Date(notification.timestamp).toLocaleString()} • {notification.type}
            </Text>
          </TouchableOpacity>
        ))}
          </ScrollView>
        ) : (
          <>
            {sortedNotifications.slice(0, 3).map((notification) => (
              <TouchableOpacity
                key={notification.id}
                style={[
                  styles.notificationRow,
                  !notification.read && styles.notificationRowUnread
                ]}
                onPress={() => {
                  if (!notification.read) {
                    markNotificationAsRead(notification.id);
                  }
                }}
              >
                <Text style={styles.notificationTitle}>
                  {notification.title}
                  {!notification.read && <Text style={styles.unreadDot}> •</Text>}
                </Text>
                <Text style={styles.notificationBody}>{notification.description}</Text>
                <Text style={styles.notificationMeta}>
                  {new Date(notification.timestamp).toLocaleString()} • {notification.type}
                </Text>
              </TouchableOpacity>
            ))}
          </>
        )}
        {sortedNotifications.length === 0 ? (
          <Text style={styles.emptyText}>No notifications yet.</Text>
        ) : null}
        {!showAllNotifications && sortedNotifications.length > 3 ? (
          <TouchableOpacity 
            style={styles.viewAllButton}
            onPress={() => setShowAllNotifications(true)}
          >
            <Text style={styles.viewAllButtonText}>View All</Text>
          </TouchableOpacity>
        ) : null}
        {showAllNotifications && sortedNotifications.length > 3 ? (
          <TouchableOpacity 
            style={styles.viewAllButton}
            onPress={() => setShowAllNotifications(false)}
          >
            <Text style={styles.viewAllButtonText}>Show Less</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.card}>
        <SectionHeader title="Storage & Cache" />
        <Text style={styles.metaText}>
          AI chat messages cached: {aiChatMessages.length} • Tool records: {toolHistory.length}
        </Text>
        <TouchableOpacity style={styles.secondaryButton} onPress={handleClearCache}>
          <Text style={styles.secondaryLabel}>Clear Cache</Text>
        </TouchableOpacity>

        <View style={styles.appPoliciesSection}>
          <TouchableOpacity 
            style={styles.appPoliciesHeader}
            onPress={() => setShowAppPoliciesDropdown(!showAppPoliciesDropdown)}
          >
            <Text style={styles.appPoliciesLabel}>App Policies</Text>
            <Ionicons 
              name={showAppPoliciesDropdown ? "chevron-up" : "chevron-down"} 
              size={20} 
              color={colors.textSecondary} 
            />
          </TouchableOpacity>
          
          {showAppPoliciesDropdown && (
            <View style={styles.appPoliciesDropdown}>
              <TouchableOpacity 
                style={styles.appPoliciesOption}
                onPress={() => {
                  Linking.openURL("https://infinet.services/privacy/").catch(() => {
                    Alert.alert("Error", "Unable to open privacy policy");
                  });
                }}
              >
                <View style={styles.shieldIconContainer}>
                  <Ionicons name="shield" size={20} color={colors.electricBlue} />
                </View>
                <Text style={styles.appPoliciesOptionText}>Privacy Policy</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.appPoliciesOption}
                onPress={() => {
                  Linking.openURL("https://infinet.services/terms").catch(() => {
                    Alert.alert("Error", "Unable to open terms & conditions");
                  });
                }}
              >
                <View style={styles.termsIconContainer}>
                  <Ionicons name="document-text" size={20} color="#10B981" />
                </View>
                <Text style={styles.appPoliciesOptionText}>Terms & Conditions</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>

      <TouchableOpacity 
        style={styles.logoutButton} 
        onPress={async () => {
          try {
            await logout();
          } catch (error: any) {
            // Handle native module errors gracefully during logout
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('Unable to find the native shared object') ||
                error?.message?.includes('FunctionCallException')) {
              // Native module was cleaned up during logout, ignore the error
              if (__DEV__) {
              console.warn('Native module error during logout (expected), continuing...');
              }
            } else {
              // Log other errors but don't crash
              if (__DEV__) {
                console.error('Error during logout:', error instanceof Error ? error.message : "Unknown error");
              }
            }
          }
        }}
      >
        <Text style={styles.logoutLabel}>Logout</Text>
      </TouchableOpacity>

      {/* Change Password Modal */}
      <Modal
        visible={showChangePassword}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          Keyboard.dismiss();
          setShowChangePassword(false);
          setCurrentPassword("");
          setNewPassword("");
          setConfirmNewPassword("");
        }}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            setShowChangePassword(false);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmNewPassword("");
          }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
            style={styles.modalContent}
          >
            <Text style={styles.modalTitle}>Change Password</Text>
            
            <ScrollView
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={() => Keyboard.dismiss()}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>Current Password</Text>
              <TextInput
                style={styles.input}
                secureTextEntry
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Enter current password"
                placeholderTextColor={isDark ? "#666666" : "#CCCCCC"}
                autoComplete="off"
                textContentType="none"
                autoCapitalize="none"
                autoCorrect={false}
                importantForAutofill="no"
              />

              <Text style={styles.label}>New Password</Text>
              <TextInput
                style={styles.input}
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter new password"
                placeholderTextColor={isDark ? "#666666" : "#CCCCCC"}
                autoComplete="off"
                textContentType="none"
                autoCapitalize="none"
                autoCorrect={false}
                importantForAutofill="no"
              />

              <Text style={styles.label}>Confirm New Password</Text>
              <TextInput
                style={styles.input}
                secureTextEntry
                value={confirmNewPassword}
                onChangeText={setConfirmNewPassword}
                placeholder="Confirm new password"
                placeholderTextColor={isDark ? "#666666" : "#CCCCCC"}
                autoComplete="off"
                textContentType="none"
                autoCapitalize="none"
                autoCorrect={false}
                importantForAutofill="no"
              />
            </ScrollView>

            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => {
                  Keyboard.dismiss();
                  setShowChangePassword(false);
                  setCurrentPassword("");
                  setNewPassword("");
                  setConfirmNewPassword("");
                }}
              >
                <Text style={styles.modalButtonCancelLabel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonConfirm, isChangingPassword && styles.buttonDisabled]}
                onPress={handleChangePassword}
                disabled={isChangingPassword}
              >
                <Text style={styles.modalButtonConfirmLabel}>
                  {isChangingPassword ? "Changing..." : "Confirm"}
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Delete Account Modal */}
      <Modal
        visible={showDeleteAccountModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          Keyboard.dismiss();
          setShowDeleteAccountModal(false);
          setDeleteConfirmationText("");
        }}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            setShowDeleteAccountModal(false);
            setDeleteConfirmationText("");
          }}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => {
              e.stopPropagation();
              Keyboard.dismiss();
            }}
            style={styles.modalContent}
          >
            <Text style={styles.modalTitle}>Delete Account</Text>
            
            <ScrollView
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={() => Keyboard.dismiss()}
              showsVerticalScrollIndicator={false}
              onTouchStart={() => Keyboard.dismiss()}
            >
              <Text style={styles.deleteAccountWarningText}>
                This action cannot be undone. This will permanently delete your account and remove all of your data from our servers.
              </Text>
              <Text style={styles.deleteAccountWarningText}>
                This includes:
              </Text>
              <Text style={styles.deleteAccountWarningItem}>
                • All your projects and project history
              </Text>
              <Text style={styles.deleteAccountWarningItem}>
                • All your tickets and ticket replies
              </Text>
              <Text style={styles.deleteAccountWarningItem}>
                • All your files and invoices
              </Text>
              <Text style={styles.deleteAccountWarningItem}>
                • All your AI chat messages and tool history
              </Text>
              <Text style={styles.deleteAccountWarningItem}>
                • All your preferences and settings
              </Text>
              
              <Text style={[styles.label, { marginTop: spacing.lg }]}>
                Type "DELETE" to confirm:
              </Text>
              <TextInput
                style={styles.input}
                value={deleteConfirmationText}
                onChangeText={setDeleteConfirmationText}
                placeholder="DELETE"
                placeholderTextColor={isDark ? "#666666" : "#CCCCCC"}
                autoComplete="off"
                textContentType="none"
                autoCapitalize="characters"
                autoCorrect={false}
                importantForAutofill="no"
                onBlur={() => Keyboard.dismiss()}
              />
            </ScrollView>

            <View style={styles.modalButtonRow}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => {
                  Keyboard.dismiss();
                  setShowDeleteAccountModal(false);
                  setDeleteConfirmationText("");
                }}
              >
                <Text style={styles.modalButtonCancelLabel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalButton,
                  styles.modalButtonDelete,
                  (deleteConfirmationText !== "DELETE" || isDeletingAccount) && styles.buttonDisabled
                ]}
                onPress={handleDeleteAccount}
                disabled={deleteConfirmationText !== "DELETE" || isDeletingAccount}
              >
                <Text style={styles.modalButtonDeleteLabel}>
                  {isDeletingAccount ? "Deleting..." : "Delete Account"}
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  );
};

export default ProfileScreen;

