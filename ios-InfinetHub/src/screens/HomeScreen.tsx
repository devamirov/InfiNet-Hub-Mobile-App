import React, { useMemo, useState, useEffect, useRef, startTransition } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Image,
  Modal,
  FlatList,
  Animated,
  InteractionManager,
  Platform,
  Dimensions
} from "react-native";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import type { NavigationProp } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { DashboardCard } from "@components/DashboardCard";
import { SectionHeader } from "@components/SectionHeader";
import { useAppData, getCachedHomeUIState } from "@contexts/AppDataContext";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { getItem, saveItem, StorageKeys } from "@store/storage";
import { api } from "@services/api";
import { getColors, radius, spacing } from "@utils/theme";
import type { TabParamList } from "@navigation/AppTabs";
import type { UserServiceAssignment, ProjectHistoryItem, Ticket, Invoice } from "@types";

// Helper function for user-specific Home UI state key
const getUserHomeUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.HOME_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.HOME_UI_STATE}:${sanitizedEmail}`;
};

// Helper function for user-specific shortcuts key
const getUserShortcutsKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.HOME_SHORTCUTS;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.HOME_SHORTCUTS}:${sanitizedEmail}`;
};

// Type for shortcut
type Shortcut = {
  id: string;
  title: string;
  description: string;
  navigation: {
    screen: keyof TabParamList;
    params?: any;
  };
};

// All available shortcuts in the app
const ALL_AVAILABLE_SHORTCUTS: Shortcut[] = [
  // Projects
  {
    id: "project-web-app",
    title: "Start Your Project",
    description: "Begin a new Web App project",
    navigation: {
      screen: "Projects",
      params: { autoOpenService: "Web App" }
    }
  },
  {
    id: "project-mobile-app",
    title: "Mobile App Project",
    description: "Begin a new Mobile App project",
    navigation: {
      screen: "Projects",
      params: { autoOpenService: "Mobile App" }
    }
  },
  {
    id: "project-ai-agent",
    title: "AI Agent Project",
    description: "Begin a new AI Agent project",
    navigation: {
      screen: "Projects",
      params: { autoOpenService: "AI Agent" }
    }
  },
  // AI
  {
    id: "ai-chat",
    title: "AI In Your Fingertips",
    description: "Ask anything and get instant AI insights",
    navigation: {
      screen: "AI",
      params: { tab: "chat", focusId: Date.now() }
    }
  },
  {
    id: "ai-content-blog",
    title: "Create Branded Content",
    description: "Produce ready-to-publish blogs",
    navigation: {
      screen: "AI",
      params: { tab: "content", focusId: Date.now(), preset: { mode: "blog" } }
    }
  },
  {
    id: "ai-content-social",
    title: "Create Social Media Content",
    description: "Create social media posts and content",
    navigation: {
      screen: "AI",
      params: { tab: "content", focusId: Date.now(), preset: { mode: "social", autoFocus: true } }
    }
  },
  {
    id: "ai-content-prompt",
    title: "Generate AI Prompts",
    description: "Create optimized prompts for AI models",
    navigation: {
      screen: "AI",
      params: { tab: "content", focusId: Date.now(), preset: { mode: "prompt" } }
    }
  },
  {
    id: "ai-content-image",
    title: "Generate Images",
    description: "Create images with AI",
    navigation: {
      screen: "AI",
      params: { tab: "content", focusId: Date.now(), preset: { mode: "image" } }
    }
  },
  {
    id: "ai-automation",
    title: "Automation Insights",
    description: "Discover automation opportunities",
    navigation: {
      screen: "AI",
      params: { tab: "automation", focusId: Date.now() }
    }
  },
  // Tools
  {
    id: "tool-domain",
    title: "Check Domain Availability",
    description: "See if your next brand domain is ready",
    navigation: {
      screen: "Tools",
      params: { tool: "domain", focusId: Date.now() }
    }
  },
  {
    id: "tool-file-converter",
    title: "Convert Files Instantly",
    description: "Transform your files into various formats",
    navigation: {
      screen: "Tools",
      params: { tool: "file-converter", focusId: Date.now() }
    }
  },
  {
    id: "tool-qr-code",
    title: "Generate QR Codes",
    description: "Create QR codes for websites & profiles",
    navigation: {
      screen: "Tools",
      params: { tool: "qr-code", focusId: Date.now() }
    }
  },
  {
    id: "tool-seo-preview",
    title: "SEO Preview",
    description: "Preview your content in search",
    navigation: {
      screen: "Tools",
      params: { tool: "seo-preview", focusId: Date.now() }
    }
  },
  {
    id: "tool-business-name",
    title: "Business Name Generator",
    description: "Generate creative business names",
    navigation: {
      screen: "Tools",
      params: { tool: "business-name-generator", focusId: Date.now() }
    }
  },
  {
    id: "tool-color-palette",
    title: "Color Palette Generator",
    description: "Create beautiful color palettes",
    navigation: {
      screen: "Tools",
      params: { tool: "color-palette", focusId: Date.now() }
    }
  },
  {
    id: "tool-url-shortener",
    title: "URL Shortener",
    description: "Shorten long URLs easily",
    navigation: {
      screen: "Tools",
      params: { tool: "url-shortener", focusId: Date.now() }
    }
  },
  {
    id: "tool-utm-generator",
    title: "UTM Generator",
    description: "Generate UTM tracking URLs",
    navigation: {
      screen: "Tools",
      params: { tool: "utm-generator", focusId: Date.now() }
    }
  },
  {
    id: "tool-speed-test",
    title: "Website Speed Test",
    description: "Test your website's loading speed",
    navigation: {
      screen: "Tools",
      params: { tool: "speed-test", focusId: Date.now() }
    }
  },
  {
    id: "tool-whois",
    title: "WHOIS Lookup",
    description: "Look up domain registration information",
    navigation: {
      screen: "Tools",
      params: { tool: "whois-lookup", focusId: Date.now() }
    }
  },
  {
    id: "tool-ip-lookup",
    title: "IP Address Lookup",
    description: "Get information about any IP address",
    navigation: {
      screen: "Tools",
      params: { tool: "ip-lookup", focusId: Date.now() }
    }
  },
  {
    id: "tool-image-resizer",
    title: "Image Resizer",
    description: "Resize images to any dimensions",
    navigation: {
      screen: "Tools",
      params: { tool: "image-resizer", focusId: Date.now() }
    }
  },
  {
    id: "tool-favicon",
    title: "Favicon Generator",
    description: "Generate favicons for your website",
    navigation: {
      screen: "Tools",
      params: { tool: "favicon-generator", focusId: Date.now() }
    }
  }
];

// Type for Home UI state
type HomeUIState = {
  showAllActivities: boolean;
  userServiceProjects: number;
  projectTicketsCount: number;
  projectInvoicesCount: number;
  projectFilesCount: number;
  dashboardMetrics: Array<{
    title: string;
    value: string;
    subtitle: string;
    accentColor: string;
  }>;
};

const HomeScreen = () => {
  const navigation = useNavigation<NavigationProp<TabParamList>>();
  const { dashboard, isRefreshing, refreshAll, allActivities, activityCount, projects, invoices, projectHistory, cacheVersion } = useAppData();
  const { user, token } = useAuth();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  
  // Force refresh when cache is cleared
  useEffect(() => {
    if (cacheVersion > 0) {
      // Defer refresh to prevent UI blocking (especially on iPad)
      const task = InteractionManager.runAfterInteractions(() => {
        refreshAll().catch(() => undefined);
      });
      return () => task.cancel();
    }
  }, [cacheVersion, refreshAll]);
  // Initialize state from cached values (synchronous) - instant display!
  const cachedState = getCachedHomeUIState(user?.email);
  const [showAllActivities, setShowAllActivities] = useState(cachedState?.showAllActivities ?? false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [selectedShortcutIds, setSelectedShortcutIds] = useState<string[]>([]);
  const [isLoadingShortcuts, setIsLoadingShortcuts] = useState(true);
  const [userServiceProjects, setUserServiceProjects] = useState(cachedState?.userServiceProjects ?? 0);
  const [projectTicketsCount, setProjectTicketsCount] = useState(cachedState?.projectTicketsCount ?? 0);
  const [projectInvoicesCount, setProjectInvoicesCount] = useState(cachedState?.projectInvoicesCount ?? 0);
  const [projectFilesCount, setProjectFilesCount] = useState(cachedState?.projectFilesCount ?? 0);
  const [isLoadingSavedState, setIsLoadingSavedState] = useState(!cachedState); // If cached, not loading
  const hasLoadedSavedStateRef = useRef(false);
  const isInitialMountRef = useRef(true);
  const savedStateRef = useRef<HomeUIState | null>(null);

  // Load Home UI state IMMEDIATELY - start loading as soon as component initializes
  useEffect(() => {
    let isMounted = true;
    
    const loadHomeUIState = async () => {
      if (!user?.email) {
        setIsLoadingSavedState(false);
        hasLoadedSavedStateRef.current = true;
        return;
      }

      try {
        const key = getUserHomeUIStateKey(user.email);
        const state = await getItem<HomeUIState>(key);
        
        if (!isMounted) return;
        
        if (state) {
          // Store saved state for reference
          savedStateRef.current = state;
          
          // Restore all saved values IMMEDIATELY - batch updates for performance
          if (state.showAllActivities !== undefined) {
            setShowAllActivities(state.showAllActivities);
          }
          if (state.userServiceProjects !== undefined) {
            setUserServiceProjects(state.userServiceProjects);
          }
          if (state.projectTicketsCount !== undefined) {
            setProjectTicketsCount(state.projectTicketsCount);
          }
          if (state.projectInvoicesCount !== undefined) {
            setProjectInvoicesCount(state.projectInvoicesCount);
          }
          if (state.projectFilesCount !== undefined) {
            setProjectFilesCount(state.projectFilesCount);
          }
          
          // Mark that saved state has been loaded
          hasLoadedSavedStateRef.current = true;
        } else {
          // No saved state - mark as loaded so recalculation can proceed
          hasLoadedSavedStateRef.current = true;
          savedStateRef.current = null;
        }
      } catch (error) {
        console.warn("Failed to load Home UI state", error);
        if (isMounted) {
          // On error, mark as loaded so recalculation can proceed
          hasLoadedSavedStateRef.current = true;
          savedStateRef.current = null;
        }
      } finally {
        if (isMounted) {
          // Always mark loading as complete
          setIsLoadingSavedState(false);
        }
      }
    };
    
    // Start loading immediately
    loadHomeUIState();
    
    return () => {
      isMounted = false;
    };
  }, [user?.email]);

  // Function to calculate counts - extracted so it can be called from both useEffect and useFocusEffect
  const calculateCounts = React.useCallback(async () => {
      if (!user?.email) {
        setUserServiceProjects(0);
        setProjectTicketsCount(0);
        setProjectInvoicesCount(0);
        setProjectFilesCount(0);
        return;
      }

      // Load service assignments - try backend first, then local storage
      let userAssignments: UserServiceAssignment[] = [];
      try {
        const backendResponse = await api.getUserServiceAssignments(token);
        if (backendResponse.ok && backendResponse.data?.assignments) {
          const backendAssignments = backendResponse.data.assignments.map((a: any) => ({
            email: a.email,
            serviceType: a.serviceType,
            projectId: a.projectId,
            progress: a.progress,
            dueDate: a.dueDate,
            assignedAt: a.assignedAt
          }));
          userAssignments = backendAssignments.filter((a) => a.email.toLowerCase() === user.email.toLowerCase());
          // Sync to local storage
          await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, backendAssignments);
        } else {
          // Fallback to local storage
      const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
          userAssignments = assignments.filter((a) => a.email.toLowerCase() === user.email.toLowerCase());
        }
      } catch (error) {
        // Fallback to local storage on error
        const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
        userAssignments = assignments.filter((a) => a.email.toLowerCase() === user.email.toLowerCase());
      }
      setUserServiceProjects(userAssignments.length);

      // Load project history to count tickets, invoices, and files
      // Use projectHistory from context (which updates automatically) instead of reading from storage
      // Ensure userId comparison handles both string and number types
      const userIdStr = user?.id ? String(user.id) : undefined;
      const userHistory = projectHistory.filter((item) => {
        if (!item.userId) return true; // Include entries without userId
        // Compare as strings to handle both number and string userIds
        return String(item.userId) === userIdStr;
      });
      const visibleHistory = userHistory.filter((item) => !item.hiddenFromHistory);

      // Count ticket submissions that are still visible (hidden ones were cleared via cache clear)
      const ticketSubmissions = visibleHistory.filter(
        (entry) => entry.action === "Ticket Submitted"
      );
      const uniqueTicketIds = new Set(ticketSubmissions.map((t) => t.id));
    const uniqueTicketCount = uniqueTicketIds.size;
    setProjectTicketsCount(uniqueTicketCount);

      // CRITICAL: Also read from storage as fallback to ensure received files are always counted
      // This handles cases where projectHistory state hasn't updated yet after clearCache
      const storedHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
      const storedUserHistory = storedHistory.filter((item) => {
        if (!item.userId) return true;
        return String(item.userId) === userIdStr;
      });

      // Count invoices: received ones always count (ignore hiddenFromHistory), sent ones only if not hidden
      // IMPORTANT: Received files/invoices should NEVER be hidden, so count them from userHistory directly
      // Use storage as fallback to ensure we catch all received items even if state hasn't updated
      const receivedInvoicesFromState = userHistory.filter(
        (entry) => entry.action === "Invoice Uploaded by Admin"
      );
      const receivedInvoicesFromStorage = storedUserHistory.filter(
        (entry) => entry.action === "Invoice Uploaded by Admin"
      );
      // Use the larger count to ensure we don't miss any received invoices
      const receivedInvoicesCount = Math.max(receivedInvoicesFromState.length, receivedInvoicesFromStorage.length);
      const sentInvoices = visibleHistory.filter(
        (entry) => entry.action === "Invoice/Receipt Uploaded"
      );
      setProjectInvoicesCount(receivedInvoicesCount + sentInvoices.length);

      // Count files: received ones always count (ignore hiddenFromHistory), sent ones only if not hidden
      // IMPORTANT: Received files/invoices should NEVER be hidden, so count them from userHistory directly
      // Use storage as fallback to ensure we catch all received items even if state hasn't updated
      const receivedFilesFromState = userHistory.filter(
        (entry) => entry.action === "File Uploaded by Admin"
      );
      const receivedFilesFromStorage = storedUserHistory.filter(
        (entry) => entry.action === "File Uploaded by Admin"
      );
      // Use the larger count to ensure we don't miss any received files
      const receivedFilesCount = Math.max(receivedFilesFromState.length, receivedFilesFromStorage.length);
      const sentFiles = visibleHistory.filter(
        (entry) => entry.action === "File Uploaded"
      );
      setProjectFilesCount(receivedFilesCount + sentFiles.length);
  }, [user?.email, user?.id, projectHistory]);

  // Calculate counts when dependencies change, but skip on initial mount if we have saved values
  useEffect(() => {
    // Skip entirely on initial mount if we have saved values
    // This prevents any recalculation from overwriting saved values
    if (isInitialMountRef.current && savedStateRef.current) {
      return; // Skip recalculation on initial mount if we have saved values
    }
    
    // Only recalculate if saved state has been loaded (to avoid race conditions)
    if (hasLoadedSavedStateRef.current) {
      // Defer heavy async operations to prevent UI blocking (especially on iPad)
      const task = InteractionManager.runAfterInteractions(() => {
        startTransition(() => {
          calculateCounts();
        });
      });
      return () => task.cancel();
    }
  }, [calculateCounts, projects, invoices, cacheVersion]);
  
  // Mark initial mount as complete after component fully mounts and saved values are displayed
  useEffect(() => {
    const timer = setTimeout(() => {
      isInitialMountRef.current = false;
    }, 2000); // Mark as not initial mount after 2 seconds (enough time for saved values to render)
    return () => clearTimeout(timer);
  }, []);

  // Recalculate counts when Home screen is focused (when navigating back to it)
  // This ensures counts are fresh when user returns to the screen
  useFocusEffect(
    React.useCallback(() => {
      // Defer heavy async operations to prevent UI blocking (especially on iPad)
      const task = InteractionManager.runAfterInteractions(() => {
        startTransition(() => {
          calculateCounts();
        });
      });
      return () => task.cancel();
    }, [calculateCounts])
  );

  const dashboardMetrics = useMemo(() => {
    // Don't calculate metrics until saved state is loaded (prevents showing 0 values)
    if (isLoadingSavedState) {
      return [];
    }
    
    // Calculate total projects (dashboard projects + assigned services)
    const totalProjects = (dashboard?.projects.length || 0) + userServiceProjects;
    
    // Calculate total tickets (dashboard tickets + project tickets)
    const totalTickets = (dashboard?.tickets.length || 0) + projectTicketsCount;
    
    // Calculate total invoices (dashboard invoices + project invoices)
    const totalInvoices = (dashboard?.invoices.length || 0) + projectInvoicesCount;
    
    // Calculate total files (from project history)
    const totalFiles = projectFilesCount;
    
    // Combine invoices and files
    const totalInvoicesAndFiles = totalInvoices + totalFiles;

    // Find first active project for Projects card navigation
    const activeProject = projects.find(p => p.status !== "Completed" && p.status !== "Declined") || 
                         dashboard?.projects?.find(p => p.status !== "Completed" && p.status !== "Declined") || 
                         null;

    // Always return metrics, even if dashboard is null or empty
    // This ensures the count boxes are always visible
    return [
      {
        title: "Projects",
        value: totalProjects.toString(),
        subtitle: "Active | planned initiatives",
        accentColor: colors.electricGreen,
        action: () => {
          if (activeProject) {
            // Navigate to Projects screen with active project's overview
            navigation.navigate("Projects", {
              projectId: activeProject.id,
              tab: "overview"
            } as never);
          } else {
            // Navigate to Projects screen (general view)
            navigation.navigate("Projects" as never);
          }
        }
      },
      {
        title: "Inv. | Files",
        value: totalInvoicesAndFiles.toString(),
        subtitle: "Sent | received invoices • files",
        accentColor: colors.electricBlue,
        action: () => {
          // Navigate to Projects screen with Files tab
          navigation.navigate("Projects", {
            tab: "files"
          } as never);
        }
      },
      {
        title: "Tickets",
        value: totalTickets.toString(),
        subtitle: "Customer\nfollow-ups",
        accentColor: "#FF8C00",
        action: () => {
          // Navigate to Projects screen with Tickets tab
          navigation.navigate("Projects", {
            tab: "tickets"
          } as never);
        }
      },
      {
        title: "Activity",
        value: activityCount.toString(),
        subtitle: "Latest activity highlights",
        accentColor: "#3B8FFF",
        action: () => {
          // Scroll to activity section (no navigation needed)
          // This will be handled by the scroll view ref if needed
        }
      }
    ];
  }, [dashboard, navigation, userServiceProjects, projectTicketsCount, projectInvoicesCount, projectFilesCount, allActivities, activityCount, isLoadingSavedState]);

  // Load shortcuts on mount
  useEffect(() => {
    // Defer heavy async operations to prevent UI blocking (especially on iPad)
    const task = InteractionManager.runAfterInteractions(() => {
      const loadShortcuts = async () => {
        if (!user?.email) {
          // Default shortcuts for non-logged in users
          const defaultIds = ["project-web-app", "ai-chat", "ai-content-prompt", "tool-domain", "tool-file-converter", "tool-qr-code"];
          startTransition(() => {
            setSelectedShortcutIds(defaultIds);
            setIsLoadingShortcuts(false);
          });
          return;
        }

        try {
          // Try to fetch from server first
          const serverResponse = await api.getUserPreferences(token ?? null);
          if (serverResponse.ok && serverResponse.data?.shortcuts) {
            const serverShortcuts = serverResponse.data.shortcuts;
            // Migrate old "ai-content-blog" to "ai-content-prompt" if present
            const migratedIds = serverShortcuts.map((id: string) => id === "ai-content-blog" ? "ai-content-prompt" : id);
            if (JSON.stringify(migratedIds) !== JSON.stringify(serverShortcuts)) {
              // Migration needed, update server
              await api.updateUserPreferences({ shortcuts: migratedIds }, token ?? null);
              startTransition(() => {
                setSelectedShortcutIds(migratedIds);
              });
            } else {
              startTransition(() => {
                setSelectedShortcutIds(serverShortcuts);
              });
            }
            // Save to local storage as backup
            const key = getUserShortcutsKey(user.email);
            await saveItem(key, migratedIds.length > 0 ? migratedIds : serverShortcuts);
          } else {
            // Fallback to local storage
          const key = getUserShortcutsKey(user.email);
          const savedIds = await getItem<string[]>(key);
          
          if (savedIds && savedIds.length > 0) {
              // Migrate old "ai-content-blog" to "ai-content-prompt" if present
              const migratedIds = savedIds.map(id => id === "ai-content-blog" ? "ai-content-prompt" : id);
              if (JSON.stringify(migratedIds) !== JSON.stringify(savedIds)) {
                // Migration happened, save the updated shortcuts
                await saveItem(key, migratedIds);
                startTransition(() => {
                  setSelectedShortcutIds(migratedIds);
                });
              } else {
            startTransition(() => {
                setSelectedShortcutIds(savedIds);
            });
              }
          } else {
            // Default shortcuts
              const defaultIds = ["project-web-app", "ai-chat", "ai-content-prompt", "tool-domain", "tool-file-converter", "tool-qr-code"];
            startTransition(() => {
              setSelectedShortcutIds(defaultIds);
            });
            await saveItem(key, defaultIds);
            }
          }
        } catch (error) {
          console.warn("Failed to load shortcuts", error);
          // Fallback to default shortcuts
          const defaultIds = ["project-web-app", "ai-chat", "ai-content-prompt", "tool-domain", "tool-file-converter", "tool-qr-code"];
          startTransition(() => {
            setSelectedShortcutIds(defaultIds);
          });
        } finally {
          startTransition(() => {
            setIsLoadingShortcuts(false);
          });
        }
      };

      loadShortcuts();
    });
    
    return () => task.cancel();
  }, [user?.email, token]);

  // Save shortcuts when they change
  useEffect(() => {
    if (!user?.email || isLoadingShortcuts) return;

    const saveShortcuts = async () => {
      try {
        // Save to server first
        const serverResponse = await api.updateUserPreferences({ shortcuts: selectedShortcutIds }, token ?? null);
        if (!serverResponse.ok) {
          console.warn("Failed to save shortcuts to server, using local storage");
        }
        // Always save to local storage as backup
        const key = getUserShortcutsKey(user.email);
        await saveItem(key, selectedShortcutIds);
      } catch (error) {
        console.warn("Failed to save shortcuts", error);
      }
    };

    const timeoutId = setTimeout(saveShortcuts, 300);
    return () => clearTimeout(timeoutId);
  }, [selectedShortcutIds, user?.email, isLoadingShortcuts]);

  // Get selected shortcuts
  const selectedShortcuts = useMemo(() => {
    return ALL_AVAILABLE_SHORTCUTS.filter(s => selectedShortcutIds.includes(s.id));
  }, [selectedShortcutIds]);

  // Toggle shortcut selection
  const toggleShortcut = (shortcutId: string) => {
    setSelectedShortcutIds(prev => {
      if (prev.includes(shortcutId)) {
        return prev.filter(id => id !== shortcutId);
      } else {
        return [...prev, shortcutId];
      }
    });
  };

  // Persist Home UI state (debounced) whenever it changes
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      // Create serializable version of dashboardMetrics (without action functions)
      const serializableMetrics = dashboardMetrics.map(({ action, ...rest }) => rest);
      
      const state: HomeUIState = {
        showAllActivities,
        userServiceProjects,
        projectTicketsCount,
        projectInvoicesCount,
        projectFilesCount,
        dashboardMetrics: serializableMetrics
      };
      const key = getUserHomeUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [showAllActivities, userServiceProjects, projectTicketsCount, projectInvoicesCount, projectFilesCount, dashboardMetrics, user?.email]);

  // Detect iPad for optimizations (check screen width as fallback if Platform.isPad not available)
  const screenWidth = Dimensions.get('window').width;
  const isIPad = Platform.OS === 'ios' && (Platform.isPad || screenWidth >= 768);
  
  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background
    },
    content: {
      padding: spacing.lg,
      paddingTop: spacing.xl,
      paddingBottom: spacing.lg + 100,
      // iPad-specific: Add max width for better layout on larger screens
      ...(isIPad ? { maxWidth: 1200, alignSelf: 'center', width: '100%' } : {})
    },
    hero: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.xl,
      shadowColor: colors.cardShadow,
      shadowOpacity: 1,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
      elevation: 6
    },
    heroBadge: {
      width: 64,
      height: 64,
      borderRadius: 18,
      overflow: "hidden",
      marginRight: spacing.md
    },
    heroLogo: {
      width: "120%",
      height: "120%",
      transform: [{ scale: 1.2 }, { translateX: -5.85 }, { translateY: -4 }]
    },
    heroCopy: {
      flex: 1
    },
    heroHighlightGreen: {
      color: "#00FF00",
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 0.5 },
      textShadowRadius: 1,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 0.5 },
      shadowOpacity: 0.01,
      shadowRadius: 1,
      elevation: 0,
      top: -1
    },
    heroHighlightBlue: {
      color: colors.electricBlue,
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 0.5 },
      textShadowRadius: 1,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 0.5 },
      shadowOpacity: 0.01,
      shadowRadius: 1,
      elevation: 0,
      top: -1
    },
    heroHighlightBlack: {
      color: colors.textPrimary,
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 0.5 },
      textShadowRadius: 1,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 0.5 },
      shadowOpacity: 0.01,
      shadowRadius: 1,
      elevation: 0
    },
    heroTagline: {
      marginTop: spacing.xs,
      fontSize: 18,
      fontWeight: "600",
      color: colors.textPrimary,
      lineHeight: 24
    },
    title: {
      fontSize: 24,
      fontWeight: "700",
      color: colors.textPrimary,
      marginTop: spacing.sm
    },
    titleWithShadow: {
      textShadowColor: "#000",
      textShadowOffset: { width: 0, height: 0.5 },
      textShadowRadius: 1,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 0.5 },
      shadowOpacity: 0.01,
      shadowRadius: 1,
      elevation: 0
    },
    subtitle: {
      marginTop: spacing.sm,
      marginBottom: spacing.lg,
      color: colors.textSecondary
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      // iPad-specific: Better spacing for larger screens
      ...(isIPad ? { gap: spacing.md } : {})
    },
    gridItem: {
      width: isIPad ? "48%" : "48%",
      minHeight: 140,
      // iPad-specific: Better touch target size
      ...(isIPad ? { marginBottom: spacing.sm } : {})
    },
    activityList: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: spacing.lg,
      marginBottom: spacing.lg,
      shadowColor: colors.cardShadow,
      shadowOpacity: 1,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6
    },
    activityScrollView: {
      maxHeight: 400,
      overflow: 'hidden',
      marginBottom: spacing.sm,
      // iPad-specific: Better scroll handling
      ...(isIPad ? { 
        scrollEnabled: true,
        bounces: true,
        alwaysBounceVertical: false
      } : {})
    },
    activityItem: {
      flexDirection: "row",
      marginBottom: spacing.md
    },
    activityType: {
      backgroundColor: `${colors.electricBlue}20`,
      borderRadius: radius.md,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.xs,
      alignItems: "center",
      justifyContent: "center",
      width: 88,
      marginRight: spacing.md
    },
    activityTypeLabel: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: "700"
    },
    activityBody: {
      flex: 1
    },
    activityTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary
    },
    activityDescription: {
      color: colors.textSecondary,
      marginVertical: spacing.xs
    },
    activityTimestamp: {
      fontSize: 12,
      color: colors.textSecondary
    },
    emptyText: {
      textAlign: "center",
      color: colors.textSecondary
    },
    quickActions: {
      gap: spacing.md,
      marginBottom: spacing.xl
    },
    actionCard: {
      backgroundColor: colors.surface,
      padding: 0,
      borderRadius: radius.md,
      shadowColor: "#000",
      shadowOpacity: 0.4,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
      overflow: "visible"
    },
    actionCardInner: {
      width: "100%",
      padding: spacing.lg,
      borderRadius: radius.md
    },
    actionTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    actionDescription: {
      color: colors.textSecondary,
      fontSize: 13
    },
    viewAllButton: {
      marginTop: spacing.md,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      backgroundColor: `${colors.electricBlue}30`,
      borderRadius: radius.sm,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.2,
      shadowRadius: 6,
      elevation: 8,
      opacity: 1,
      zIndex: 1
    },
    viewAllButtonText: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: "600",
      textAlign: "center",
      lineHeight: 20
    },
    plusButton: {
      padding: spacing.xs,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3
    },
    modalContainer: {
      flex: 1,
      backgroundColor: colors.background
    },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      padding: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.border
    },
    modalTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary
    },
    closeButton: {
      padding: spacing.xs,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3
    },
    modalContent: {
      padding: spacing.lg
    },
    shortcutItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.surface,
      padding: spacing.md,
      borderRadius: radius.md,
      marginBottom: spacing.md,
      shadowColor: colors.cardShadow,
      shadowOpacity: 1,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3
    },
    shortcutItemContent: {
      flex: 1,
      marginRight: spacing.md
    },
    shortcutItemTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    shortcutItemDescription: {
      fontSize: 13,
      color: colors.textSecondary
    },
    toggleButton: {
      padding: spacing.xs,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3
    },
    toggleButtonSelected: {
      // Additional styling if needed
    }
  }), [colors, isDark, isIPad]);

  const QuickAction = ({
    title,
    description,
    onPress
  }: {
    title: string;
    description: string;
    onPress: () => void;
  }) => (
    <View style={styles.actionCard}>
      <RippleButton style={styles.actionCardInner} onPress={onPress}>
      <Text style={styles.actionTitle}>{title}</Text>
      <Text style={styles.actionDescription}>{description}</Text>
    </RippleButton>
    </View>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refreshAll} />}
    >
      <View style={styles.hero}>
        <View style={styles.heroBadge}>
          <Image
            source={isDark ? require("@assets/images/infidark.jpg") : require("@assets/images/infi.jpg")}
            style={styles.heroLogo}
            resizeMode="cover"
          />
        </View>
        <View style={styles.heroCopy}>
          <Text style={styles.heroTagline}>
            <Text style={styles.heroHighlightBlack}>Where </Text>
            <Text style={styles.heroHighlightBlack}>Execution </Text>
            <Text style={styles.heroHighlightBlack}>Drives </Text>
            <Text style={styles.heroHighlightBlack}>Excellence!</Text>
          </Text>
        </View>
      </View>

      <Text style={styles.title}>
        <Text style={styles.titleWithShadow}>Welcome Back to </Text>
        <Text style={styles.heroHighlightGreen}>Infi</Text><Text style={styles.heroHighlightBlue}>Net</Text>
        <Text style={styles.titleWithShadow}> Hub</Text>
      </Text>
      <Text style={styles.subtitle}>
        Your Unified Command Gateway — Web Tools • AI Studio • Client Portal
      </Text>
     
      {!isLoadingSavedState && dashboardMetrics.length > 0 && (
        <View style={styles.grid}>
          {dashboardMetrics.map((metric) => (
            <View style={styles.gridItem} key={metric.title}>
              <DashboardCard
                title={metric.title}
                value={metric.value}
                subtitle={metric.subtitle}
                accentColor={metric.accentColor}
                onPress={metric.action}
              />
            </View>
          ))}
        </View>
      )}

      <SectionHeader title="Recent Activity" subtitle="Activity highlights from across the hub" />
      <View style={styles.activityList}>
        {showAllActivities ? (
          <>
            <View style={styles.activityScrollView}>
              {allActivities.map((item) => (
                <View key={item.id} style={styles.activityItem}>
                  <View style={styles.activityType}>
                    <Text style={styles.activityTypeLabel}>{activityLabel(item.type, item.title)}</Text>
                  </View>
                  <View style={styles.activityBody}>
                    <Text style={styles.activityTitle}>{item.title}</Text>
                    <Text style={styles.activityDescription}>{item.description}</Text>
                    <Text style={styles.activityTimestamp}>
                      {new Date(item.timestamp).toLocaleString()}
                    </Text>
                  </View>
                </View>
              ))}
              {allActivities.length === 0 ? (
                <Text style={styles.emptyText}>
                  Activity will appear here after your team collaborates and automates.
                </Text>
              ) : null}
            </View>
            {allActivities.length > 3 ? (
              <TouchableOpacity 
                style={styles.viewAllButton}
                onPress={() => setShowAllActivities(false)}
              >
                <Text style={styles.viewAllButtonText}>Show Less</Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : (
          <>
            {allActivities.slice(0, 3).map((item) => (
              <View key={item.id} style={styles.activityItem}>
                <View style={styles.activityType}>
                  <Text style={styles.activityTypeLabel}>{activityLabel(item.type, item.title)}</Text>
                </View>
                <View style={styles.activityBody}>
                  <Text style={styles.activityTitle}>{item.title}</Text>
                  <Text style={styles.activityDescription}>{item.description}</Text>
                  <Text style={styles.activityTimestamp}>
                    {new Date(item.timestamp).toLocaleString()}
                  </Text>
                </View>
              </View>
            ))}
            {allActivities.length === 0 ? (
              <Text style={styles.emptyText}>
                Activity will appear here after your team collaborates and automates.
              </Text>
            ) : null}
            {allActivities.length > 3 ? (
              <TouchableOpacity 
                style={styles.viewAllButton}
                onPress={() => setShowAllActivities(true)}
              >
                <Text style={styles.viewAllButtonText}>View All</Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </View>

      <SectionHeader 
        title="Shortcuts" 
        subtitle="Jump straight into InfiNet intelligence"
        rightElement={
          <TouchableOpacity
            onPress={() => setShowShortcutsModal(true)}
            style={styles.plusButton}
          >
            <Ionicons name="add-circle" size={28} color="#3B8FFF" />
          </TouchableOpacity>
        }
      />

      {!isLoadingShortcuts && (
        <View style={styles.quickActions}>
          {selectedShortcuts.map((shortcut) => (
            <QuickAction
              key={shortcut.id}
              title={shortcut.title}
              description={shortcut.description}
              onPress={() => {
                navigation.navigate(shortcut.navigation.screen as any, shortcut.navigation.params);
              }}
            />
          ))}
        </View>
      )}

      {/* Manage Shortcuts Modal */}
      <Modal
        visible={showShortcutsModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowShortcutsModal(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Manage Shortcuts</Text>
            <TouchableOpacity
              onPress={() => setShowShortcutsModal(false)}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={24} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <FlatList
            data={ALL_AVAILABLE_SHORTCUTS}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.modalContent}
            renderItem={({ item }) => {
              const isSelected = selectedShortcutIds.includes(item.id);
              return (
                <TouchableOpacity
                  style={styles.shortcutItem}
                  onPress={() => toggleShortcut(item.id)}
                >
                  <View style={styles.shortcutItemContent}>
                    <Text style={styles.shortcutItemTitle}>{item.title}</Text>
                    <Text style={styles.shortcutItemDescription}>{item.description}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => toggleShortcut(item.id)}
                    style={[
                      styles.toggleButton,
                      isSelected && styles.toggleButtonSelected
                    ]}
                  >
                    <Ionicons
                      name={isSelected ? "remove-circle" : "add-circle"}
                      size={24}
                      color={isSelected ? "#FF8C00" : colors.textSecondary}
                    />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </Modal>
    </ScrollView>
  );
};

// RippleButton Component with animated left-to-right sweep effect
interface RippleButtonProps {
  onPress: () => void;
  style?: any;
  children: React.ReactNode;
}

const RippleButton: React.FC<RippleButtonProps> = ({ onPress, style, children }) => {
  const translateX = React.useRef(new Animated.Value(-200)).current;
  const opacity = React.useRef(new Animated.Value(0.6)).current;
  const [sweepVisible, setSweepVisible] = React.useState(false);

  const handlePress = () => {
    // Execute navigation immediately for responsive UI (especially on iPad)
    onPress();
    
    // Start animation in background (non-blocking)
    translateX.setValue(-200);
    opacity.setValue(0.6);
    setSweepVisible(true);

    Animated.parallel([
      Animated.timing(translateX, {
        toValue: 200,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setSweepVisible(false);
    });
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      style={[style, { overflow: 'hidden' }]}
      activeOpacity={0.9}
    >
      {children}
      {sweepVisible && (
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: 100,
            backgroundColor: '#87CEEB',
            transform: [
              { translateX: translateX },
            ],
            opacity: opacity,
          }}
        />
      )}
    </TouchableOpacity>
  );
};


const activityLabel = (type: string, title?: string) => {
  // Special handling for Projects page actions - show shorter labels
  if (title) {
    if (title === "File Uploaded") return "File";
    if (title === "Invoice/Receipt Uploaded") return "Invoice";
    if (title === "Ticket Submitted") return "Ticket";
  }
  
  const mapping: Record<string, string> = {
    Automation: "Automate",
    Project: "Project",
    Invoice: "Invoice",
    Ticket: "Ticket",
    Tool: "Tool",
    AI: "AI",
    Profile: "Profile"
  };
  return mapping[type] ?? type;
};

export default HomeScreen;

