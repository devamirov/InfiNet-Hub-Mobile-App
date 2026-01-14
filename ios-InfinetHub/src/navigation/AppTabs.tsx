import React, { useMemo } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { View, Text, StyleSheet, Platform, TouchableOpacity } from "react-native";
import HomeScreen from "@screens/HomeScreen";
import AIScreen from "@screens/AIScreen";
import ToolsScreen from "@screens/ToolsScreen";
import ProjectsScreen from "@screens/ProjectsScreen";
import ProfileScreen from "@screens/ProfileScreen";
import AdminScreen from "@screens/AdminScreen";
import { useAuth } from "@contexts/AuthContext";
import { useAppData } from "@contexts/AppDataContext";
import { useTheme } from "@contexts/ThemeContext";
import { getColors } from "@utils/theme";
import RobotIcon from "@components/RobotIcon";
import HomeIcon from "@components/HomeIcon";
import ToolsIcon from "@components/ToolsIcon";
import ProjectsIcon from "@components/ProjectsIcon";
import ProfileIcon from "@components/ProfileIcon";

export type TabParamList = {
  Home: undefined;
  AI: { tab?: "chat" | "content" | "automation"; focusId?: number; preset?: { mode?: string } } | undefined;
  Tools: { tool?: "domain" | "file-converter" | "qr-code" | "seo-preview" | "business-name-generator" | "color-palette" | "url-shortener" | "utm-generator" | "speed-test" | "whois-lookup" | "ip-lookup" | "image-resizer" | "favicon-generator"; focusId?: number } | undefined;
  Projects: { autoOpenService?: "Web App" | "Mobile App" | "AI Agent"; projectId?: string; tab?: "overview" | "tickets" | "files" | "invoices"; ticketId?: string; invoiceId?: string } | undefined;
  Admin: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<TabParamList>();

const AppTabs = () => {
  const { user } = useAuth();
  const { notifications, adminNotifications } = useAppData();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  // EXCLUSIVE: Only show Admin tab for the owner/admin user
  // Check both role AND email to ensure it's truly exclusive
  const isAdmin = user?.role === "Administrator" && user?.email === "amirxtet@gmail.com";
  
  // Count unread project-related notifications (only from admin, not user-initiated actions)
  // Exclude user-initiated actions (File Uploaded, Invoice Uploaded, Ticket Submitted)
  // BUT allow admin actions like "Progress Update" and "Project Completed" even if they have source="projects"
  const projectsUnreadCount = useMemo(() => {
    return notifications.filter(
      (n) => {
        if (n.read) return false;
        if (n.type !== "Project" && n.type !== "Invoice" && n.type !== "Ticket") return false;
        
        // Exclude user-initiated actions
        const isUserAction = 
          n.title === "File Uploaded" ||
          n.title === "Invoice/Receipt Uploaded" ||
          n.title === "New Ticket Submitted" ||
          n.title === "Ticket Submitted" ||
          n.title.includes("File Uploaded") ||
          n.title.includes("Invoice Uploaded") ||
          n.title.includes("Ticket Submitted");
        
        // Exclude "Ticket Closed by Admin" and "Ticket Closed by User" - keep only "Ticket Closed" notification
        const isTicketClosedByAdmin = n.title === "Ticket Closed by Admin";
        const isTicketClosedByUser = n.title === "Ticket Closed by User";
        
        if (isUserAction || isTicketClosedByAdmin || isTicketClosedByUser) return false;
        
        // If source is "projects", only allow admin actions (Progress Update, Project Completed)
        if (n.source === "projects") {
          return n.title === "Progress Update" || n.title === "Project Completed";
        }
        
        // All other notifications with different sources are allowed
        return true;
      }
    ).length;
  }, [notifications]);
  
  // Count unread admin notifications (user submissions: files, invoices, tickets)
  const adminUnreadCount = useMemo(() => {
    if (!isAdmin) return 0;
    return adminNotifications.filter((n) => !n.read).length;
  }, [adminNotifications, isAdmin]);

  const styles = useMemo(() => StyleSheet.create({
    iconContainer: {
      position: "relative",
      width: 32,
      height: 32,
      alignItems: "center",
      justifyContent: "center",
      overflow: "visible",
      // Ensure touches pass through to the button
      pointerEvents: "none"
    },
    iconWrapper: {
      zIndex: 1
    },
    badge: {
      position: "absolute",
      top: 2,
      right: -12,
      backgroundColor: "#FF3B30",
      borderRadius: 10,
      minWidth: 20,
      height: 20,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: colors.surface,
      zIndex: 10,
      elevation: 10,
      // Don't block touches - let them pass through to the button
      pointerEvents: "none",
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
    badgeTwoDigits: {
      minWidth: 28,
      paddingHorizontal: 5
    },
    badgeText: {
      color: "#FFFFFF",
      fontSize: 10,
      fontWeight: "700",
      textAlign: "center",
      includeFontPadding: false
    }
  }), [colors, isDark]);
  
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        // Hide Admin icon from icon map if user is not admin
        const getIcon = (routeName: string) => {
          const icons: Record<string, keyof typeof Ionicons.glyphMap> = {
            Home: "home",
            AI: "sparkles",
            Tools: "construct",
            Projects: "briefcase",
            Profile: "person"
          };
          // Only add Admin icon if user is admin
          if (isAdmin && routeName === "Admin") {
            icons.Admin = "shield";
          }
          return icons[routeName] || "help";
        };
        
        // Get badge count for specific routes
        const getBadgeCount = (routeName: string) => {
          if (routeName === "Projects") {
            return projectsUnreadCount > 0 ? projectsUnreadCount : undefined;
          }
          if (routeName === "Admin" && isAdmin) {
            return adminUnreadCount > 0 ? adminUnreadCount : undefined;
          }
          return undefined;
        };
        
        return {
          headerShown: false,
          tabBarShowLabel: false,
          tabBarActiveTintColor: colors.electricBlue,
          tabBarInactiveTintColor: colors.textSecondary,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopWidth: 0,
            borderTopColor: "transparent",
            borderRadius: 20,
            paddingTop: 12,
            paddingBottom: 12,
            height: 60,
            paddingHorizontal: 16,
            marginTop: 8,
            marginBottom: 28,
            marginHorizontal: 16,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.15,
            shadowRadius: 8,
            elevation: 10,
            position: "absolute",
            bottom: Platform.select({
              ios: 6, // Moved up 2mm (6px) for iOS
              android: 0,
              default: 0
            })
          },
          tabBarItemStyle: {
            overflow: "visible"
          },
          tabBarButton: (props) => {
            // Ensure proper touch handling on iOS native builds
            // The props already include onPress and other handlers from React Navigation
            return (
              <TouchableOpacity
                {...props}
                activeOpacity={0.6}
                style={[
                  props.style,
                  {
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center"
                  }
                ]}
                // Increase hit area for better touch responsiveness without changing visual position
                hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
              />
            );
          },
          tabBarIcon: ({ color, size }) => {
            const iconName = getIcon(route.name);
            const badgeCount = getBadgeCount(route.name);
            
            return (
              <View style={styles.iconContainer}>
                <View style={styles.iconWrapper}>
                  {route.name === "AI" ? (
                    <RobotIcon size={41} color={color} isDark={isDark} />
                  ) : route.name === "Home" ? (
                    <HomeIcon size={30} color={color} isDark={isDark} />
                  ) : route.name === "Tools" ? (
                    <ToolsIcon size={30} color={color} isDark={isDark} />
                  ) : route.name === "Projects" ? (
                    <ProjectsIcon size={30} color={color} isDark={isDark} />
                  ) : route.name === "Profile" ? (
                    <ProfileIcon size={30} color={color} isDark={isDark} />
                  ) : (
                    <Ionicons name={iconName} size={30} color={color} />
                  )}
                </View>
                {badgeCount !== undefined && badgeCount > 0 && (
                  <View style={[
                    styles.badge,
                    badgeCount >= 10 && styles.badgeTwoDigits
                  ]}>
                    <Text style={styles.badgeText}>
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </Text>
                  </View>
                )}
              </View>
            );
          }
        };
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="AI" component={AIScreen} />
      <Tab.Screen name="Tools" component={ToolsScreen} />
      <Tab.Screen name="Projects" component={ProjectsScreen} />
      {isAdmin && (
        <Tab.Screen 
          name="Admin" 
          component={AdminScreen}
        />
      )}
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
};

export default AppTabs;

