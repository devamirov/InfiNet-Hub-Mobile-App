import "react-native-get-random-values";
import React, { useCallback, useMemo, useState, useEffect } from "react";
import { NavigationContainer, DefaultTheme, useNavigationContainerRef } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { View, StyleSheet, Text, Image, TouchableOpacity, ScrollView, Pressable, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AuthProvider } from "@contexts/AuthContext";
import { useAuth } from "@contexts/AuthContext";
import { AppDataProvider, useAppData } from "@contexts/AppDataContext";
import { ThemeProvider, useTheme } from "@contexts/ThemeContext";
import RootNavigator from "@navigation/RootNavigator";
import { getColors, spacing } from "@utils/theme";
import { updateStatusBarColor } from "@utils/StatusBarManager";
import type { Activity } from "@types";

// Prevent the native splash screen from auto-hiding
SplashScreen.preventAutoHideAsync();

// Local avatar images - load instantly from assets
const fallbackAvatars = [
  require("./assets/images/avatar-1-automation-best-practices.png"),
  require("./assets/images/avatar-2-infinet-hub-bot-beta.png"),
  require("./assets/images/avatar-3-infinet-hub-bot-gamma.png"),
  require("./assets/images/avatar-4-infinet-hub-bot-delta.png"),
  require("./assets/images/avatar-5-infinet-hub-bot-epsilon.png")
] as const;

// Legacy URL mapping for backward compatibility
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

const AppContent = () => {
  const navigationRef = useNavigationContainerRef();
  const [activeRouteName, setActiveRouteName] = useState<string>("Home");
  const { isDark } = useTheme();
  const { isLoading } = useAuth();
  const colors = getColors(isDark);

  // Update status bar color when theme changes or on mount
  useEffect(() => {
    // Small delay to ensure native module is ready
    const timer = setTimeout(() => {
      updateStatusBarColor(isDark);
    }, 100);
    return () => clearTimeout(timer);
  }, [isDark]);

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    primary: colors.electricBlue,
    card: colors.surface,
    text: colors.textPrimary,
    border: colors.border
  }
};

  const handleNavigationReady = useCallback(() => {
    const route = navigationRef.getCurrentRoute();
    if (route?.name) {
      setActiveRouteName(route.name);
    }
  }, [navigationRef]);

  const handleStateChange = useCallback(() => {
    const route = navigationRef.getCurrentRoute();
    if (route?.name) {
      setActiveRouteName(route.name);
    }
  }, [navigationRef]);

  return (
            <NavigationContainer
              theme={navigationTheme}
              ref={navigationRef}
              onReady={handleNavigationReady}
              onStateChange={handleStateChange}
            >
      <StatusBar style={isDark ? "light" : "dark"} />
              <AppShell activeRouteName={activeRouteName} navigationRef={navigationRef} />
            </NavigationContainer>
  );
};

export default function App() {
  useEffect(() => {
    // Keep splash screen visible to show infisplash.jpg image
    // It will be hidden by RootNavigator when video loader is ready
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
        <ThemeProvider>
          <AuthProvider>
            <AppDataProvider>
            <SafeAreaProvider>
              <AppContent />
            </SafeAreaProvider>
          </AppDataProvider>
        </AuthProvider>
        </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const titleMap: Record<string, string> = {
  Home: "Dashboard",
  AI: "AI Studio",
  Tools: "Web Tools",
  Projects: "Projects",
  Profile: "Profile",
  Login: "Gain Access",
  Register: "Join InfiNet"
};

const AppShell = ({ activeRouteName, navigationRef }: { activeRouteName: string; navigationRef: any }) => {
  const insets = useSafeAreaInsets();
  const headerPadding = Math.max(insets.top / 4, spacing.xs);
  const title = titleMap[activeRouteName] ?? activeRouteName ?? "InfiNet Hub";
  const { user, isLoading } = useAuth();
  const avatarUri = useMemo(() => user?.avatar ?? null, [user?.avatar]);
  const { notifications, markNotificationAsRead, refreshNotifications } = useAppData();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const [showNotifications, setShowNotifications] = useState(false);

  // Get unread count
  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.read).length;
  }, [notifications]);

  // Sorted notifications (newest first)
  const sortedNotifications = useMemo(() => {
    return [...notifications].sort((a, b) => 
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [notifications]);

  // Handle notification click - navigate to corresponding section
  const handleNotificationPress = async (notification: Activity) => {
    // Mark as read
    if (!notification.read) {
      await markNotificationAsRead(notification.id);
    }

    // Close dropdown
    setShowNotifications(false);

    // Navigate based on notification type and data
    setTimeout(() => {
      // File notifications - go to Files section
      if (notification.title?.includes("File") || notification.title === "New File Available") {
        if (notification.projectId) {
          navigationRef?.navigate("Tabs" as never, { 
            screen: "Projects", 
            params: { 
              projectId: notification.projectId, 
              tab: "files" 
            } 
          } as never);
        } else {
          navigationRef?.navigate("Tabs" as never, { screen: "Projects" } as never);
        }
      }
      // Ticket notifications - go to Tickets section
      else if (notification.type === "Ticket" || notification.title?.includes("Ticket") || notification.title?.includes("Reply")) {
        if (notification.projectId && notification.ticketId) {
          navigationRef?.navigate("Tabs" as never, { 
            screen: "Projects", 
            params: { 
              projectId: notification.projectId, 
              tab: "tickets",
              ticketId: notification.ticketId
            } 
          } as never);
        } else if (notification.projectId) {
          navigationRef?.navigate("Tabs" as never, { 
            screen: "Projects", 
            params: { 
              projectId: notification.projectId, 
              tab: "tickets" 
            } 
          } as never);
        } else {
          navigationRef?.navigate("Tabs" as never, { screen: "Projects" } as never);
        }
      }
      // Invoice notifications - go to Invoices section
      else if (notification.type === "Invoice" || notification.title?.includes("Invoice")) {
        if (notification.projectId && notification.invoiceId) {
          navigationRef?.navigate("Tabs" as never, { 
            screen: "Projects", 
            params: { 
              projectId: notification.projectId, 
              tab: "invoices",
              invoiceId: notification.invoiceId
            } 
          } as never);
        } else if (notification.projectId) {
          navigationRef?.navigate("Tabs" as never, { 
            screen: "Projects", 
            params: { 
              projectId: notification.projectId, 
              tab: "invoices" 
            } 
          } as never);
        } else {
          navigationRef?.navigate("Tabs" as never, { screen: "Projects" } as never);
        }
      }
      // Project notifications - go to Overview section
      else if (notification.type === "Project") {
        if (notification.projectId) {
          navigationRef?.navigate("Tabs" as never, { 
            screen: "Projects", 
            params: { 
              projectId: notification.projectId, 
              tab: "overview" 
            } 
          } as never);
        } else {
          navigationRef?.navigate("Tabs" as never, { screen: "Projects" } as never);
        }
      }
      // AI notifications
      else if (notification.type === "AI" || notification.source === "ai-studio") {
        navigationRef?.navigate("Tabs" as never, { screen: "AI" } as never);
      }
      // Tool notifications
      else if (notification.type === "Tool" || notification.source === "tools") {
        navigationRef?.navigate("Tabs" as never, { screen: "Tools" } as never);
      }
      // Profile notifications
      else if (notification.type === "Profile" || notification.source === "profile") {
        navigationRef?.navigate("Tabs" as never, { screen: "Profile" } as never);
      }
      // Automation notifications
      else if (notification.type === "Automation") {
        navigationRef?.navigate("Tabs" as never, { screen: "AI", params: { tab: "automation" } } as never);
      }
      // Default to Home
      else {
        navigationRef?.navigate("Tabs" as never, { screen: "Home" } as never);
      }
    }, 100);
  };

  // Refresh notifications when modal opens
  useEffect(() => {
    if (showNotifications && user?.id) {
      refreshNotifications().catch(() => {});
    }
  }, [showNotifications, user?.id, refreshNotifications]);

const styles = StyleSheet.create({
  appShell: {
    flex: 1,
    backgroundColor: colors.background
  },
  headerBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    width: "100%",
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    justifyContent: "flex-end",
    flexDirection: "row",
    alignItems: "flex-end",
    zIndex: 1000,
    elevation: 8
  },
  headerLabel: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
    marginBottom: -6
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  notificationButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginTop: 14,
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
    transform: [{ translateY: 12 }]
  },
  notificationBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    backgroundColor: "#FF3B30",
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: colors.surface,
    // iOS & Android 3D effects
    ...Platform.select({
      ios: {
        shadowColor: "#FF3B30",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.6,
        shadowRadius: 4,
        transform: [{ scale: 1.05 }],
      },
      android: {
        shadowColor: "#FF3B30",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.6,
        shadowRadius: 4,
        elevation: 12,
        transform: [{ scale: 1.05 }],
      },
      default: {}
    })
  },
  notificationBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center"
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginTop: 14
  },
  headerAvatarPlaceholder: {
    width: 40,
    height: 40,
    marginTop: 14
  },
  headerAvatarShift: {
    transform: [{ translateY: 7.65 }]
  },
  dropdownOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000
  },
  dropdownMenu: {
    position: "absolute",
    top: 76,
    right: spacing.lg,
    width: 320,
    maxHeight: 400,
    backgroundColor: colors.surface,
    borderRadius: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 1,
    borderColor: colors.border
  },
  dropdownHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  dropdownTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary
  },
  dropdownBadge: {
    backgroundColor: "#FF3B30",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    justifyContent: "center",
    alignItems: "center"
  },
  dropdownBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700"
  },
  dropdownBody: {
    maxHeight: 400
  },
  dropdownItem: {
    flexDirection: "row",
    padding: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    alignItems: "center"
  },
  dropdownItemUnread: {
    backgroundColor: colors.background
  },
  dropdownItemContent: {
    flex: 1,
    marginRight: spacing.xs
  },
  dropdownItemTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    marginBottom: 2
  },
  dropdownItemDescription: {
    fontSize: 12,
    color: colors.textSecondary
  },
  unreadDotSmall: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#FF3B30"
  },
  emptyState: {
    padding: spacing.xl,
    alignItems: "center",
    justifyContent: "center"
  },
  emptyStateText: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: spacing.sm
  }
});

  // Calculate header height for content padding
  const headerHeight = useMemo(() => {
    if (!user) return 0;
    // Approximate header height: safe area top + padding + content height
    // Content height is roughly: paddingTop (headerPadding) + text height (~28) + paddingBottom (spacing.md)
    return headerPadding + 28 + spacing.md + spacing.md; // Extra spacing.md for paddingBottom
  }, [headerPadding, user]);

  // When loading, let RootNavigator handle the loader (it renders full screen)
  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: "#F5F9FF" }} collapsable={false}>
        <RootNavigator />
      </View>
    );
  }

  return (
    <View style={styles.appShell} collapsable={false}>
      {user && (
        <View 
          style={[styles.headerBar, { paddingTop: headerPadding }]}
        >
          <Text style={styles.headerLabel}>{title}</Text>
          <View style={styles.headerRight}>
            <TouchableOpacity
              style={styles.notificationButton}
              onPress={() => setShowNotifications(true)}
            >
              <Ionicons name="notifications-outline" size={28} color={colors.textPrimary} />
              {unreadCount > 0 && (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            {avatarUri ? (
              <Image source={getAvatarSource(avatarUri) || undefined} style={[styles.headerAvatar, styles.headerAvatarShift]} />
            ) : (
              <View style={[styles.headerAvatarPlaceholder, styles.headerAvatarShift]} />
            )}
          </View>
        </View>
      )}
      <View style={{ flex: 1, paddingTop: headerHeight }} collapsable={false}>
        <RootNavigator />
      </View>
      
      {/* Notifications Dropdown */}
      {showNotifications && (
        <Pressable 
          style={styles.dropdownOverlay}
          onPress={() => setShowNotifications(false)}
        >
          <Pressable style={styles.dropdownMenu} onPress={(e) => e.stopPropagation()}>
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownTitle}>Notifications</Text>
              {unreadCount > 0 && (
                <View style={styles.dropdownBadge}>
                  <Text style={styles.dropdownBadgeText}>{unreadCount}</Text>
                </View>
              )}
            </View>
            <ScrollView 
              style={styles.dropdownBody} 
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
            >
              {sortedNotifications.length === 0 ? (
                <View style={styles.emptyState}>
                  <Ionicons name="notifications-off-outline" size={32} color={colors.textSecondary} />
                  <Text style={styles.emptyStateText}>No notifications</Text>
                </View>
              ) : (
                sortedNotifications.map((notification) => (
                  <TouchableOpacity
                    key={notification.id}
                    style={[
                      styles.dropdownItem,
                      !notification.read && styles.dropdownItemUnread
                    ]}
                    onPress={() => handleNotificationPress(notification)}
                  >
                    <View style={styles.dropdownItemContent}>
                      <Text style={styles.dropdownItemTitle} numberOfLines={1}>
                        {notification.title}
                      </Text>
                      {notification.description && (
                        <Text style={styles.dropdownItemDescription} numberOfLines={1}>
                          {notification.description}
                        </Text>
                      )}
                    </View>
                    {!notification.read && (
                      <View style={styles.unreadDotSmall} />
                    )}
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      )}
    </View>
  );
};

