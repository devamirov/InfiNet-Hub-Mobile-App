import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { Alert } from "react-native";
import { v4 as uuid } from "uuid";
import { getLoggingOut, safeAsyncStorageGetItem, safeAsyncStorageSetItem, safeAsyncStorageRemoveItem } from "@store/storage";
import * as FileSystem from "expo-file-system/legacy";
import { api } from "@services/api";
import { useAuth } from "./AuthContext";
import { getItem, saveItem, StorageKeys } from "@store/storage";
import * as Notifications from "expo-notifications";
import {
  getPushToken,
  registerPushToken,
  setupNotificationListeners,
  createNotificationChannel
} from "@services/notifications";
import type {
  Activity,
  AIChatMessage,
  AutomationSuggestion,
  AutomationPlaybook,
  DashboardData,
  Invoice,
  Project,
  ToolHistoryItem,
  ProjectHistoryItem,
  UserServiceAssignment,
  ProjectRequest
} from "@types";

type AppDataContextValue = {
  dashboard: DashboardData | null;
  projects: Project[];
  invoices: Invoice[];
  toolHistory: ToolHistoryItem[];
  projectHistory: ProjectHistoryItem[];
  aiChatMessages: AIChatMessage[];
  notifications: Activity[];
  allActivities: Activity[];
  activityCount: number;
  toolsActivities: Activity[]; // Activities from Tools page only
  projectsActivities: Activity[]; // Activities from Projects page only
  profileNotifications: Activity[]; // Notifications for Profile page (profile actions + admin notifications)
  adminProjectHistory: ProjectHistoryItem[]; // All project history from all users (for admin)
  adminNotifications: Activity[]; // All notifications with source="projects" from all users (for admin)
  isRefreshing: boolean;
  refreshAll: () => Promise<void>;
  fetchChatMessages: (reset?: boolean) => Promise<void>;
  sendChatMessage: (message: string, clearHistory?: boolean) => Promise<void>;
  sendVoiceMessage: (audioUri: string) => Promise<void>;
  generateContent: (payload: { type: string; topic: string; tone: string }) => Promise<string | null>;
  generateImages: (payload: { prompt: string; style: string; imageUri?: string }) => Promise<string[] | null>;
  generatePrompt: (payload: { purpose: string; context?: string; style?: string }) => Promise<string | null>;
  generateAutomationPlaybook: (payload: { command: string }) => Promise<AutomationPlaybook | null>;
  requestAutomationSuggestions: (area: string) => Promise<AutomationSuggestion[]>;
  runDomainCheck: (domain: string) => Promise<string | null>;
  runWhoisLookup: (domain: string) => Promise<{ domain: string; whois: Record<string, unknown>; raw: string } | null>;
  createQrCode: (payload: { url: string; label?: string }) => Promise<Record<string, unknown> | null>;
  generateSeoPreview: (payload: { title: string; description: string; url: string }) => Promise<Record<string, unknown> | null>;
  loadToolHistory: () => Promise<void>;
  loadProjectHistory: () => Promise<void>;
  loadAdminProjectHistory: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  pushNotification: (activity: Activity) => Promise<void>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  generateBusinessNames: (keywords: string) => Promise<Array<{ name: string; availability: string; domain: string }>>;
  generateColorPalette: (baseColor: string) => Promise<Array<{ hex: string; type: string }>>;
  shortenUrl: (payload: { url: string; customSlug?: string }) => Promise<{ shortUrl: string; qrCode?: string } | null>;
  generateUtmUrl: (payload: { url: string; source: string; medium: string; campaign: string; term?: string; content?: string }) => Promise<string | null>;
  runSpeedTest: (url: string) => Promise<Record<string, number | string> | null>;
  clearCache: () => Promise<void>;
  cacheVersion: number;
  appendToolHistory: (entry: ToolHistoryItem) => Promise<void>;
  appendProjectHistory: (entry: ProjectHistoryItem) => Promise<void>;
};

const AppDataContext = createContext<AppDataContextValue | undefined>(undefined);

// Helper function to get user-specific AI chat storage key
const getUserChatStorageKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.AI_CHAT; // Fallback to default key if no user email
  }
  // Use email to create user-specific key (sanitize email for storage key)
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.AI_CHAT}:${sanitizedEmail}`;
};

const getUserToolHistoryStorageKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.TOOL_HISTORY; // Fallback to default key if no user email
  }
  // Use email to create user-specific key (sanitize email for storage key)
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.TOOL_HISTORY}:${sanitizedEmail}`;
};

const getUserToolHistoryTotalKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.TOOL_ACTIVITY_TOTAL;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.TOOL_ACTIVITY_TOTAL}:${sanitizedEmail}`;
};

const getUserCreatorContentStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.CREATOR_CONTENT_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_CONTENT_STATE}:${sanitizedEmail}`;
};

const getUserCreatorHistoryClearedKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return `${StorageKeys.CREATOR_HISTORY}:cleared`;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_HISTORY}:cleared:${sanitizedEmail}`;
};

const getUserToolsUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.TOOLS_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.TOOLS_UI_STATE}:${sanitizedEmail}`;
};

const getUserProfileUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.PROFILE_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.PROFILE_UI_STATE}:${sanitizedEmail}`;
};

const getUserProjectsUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.PROJECTS_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.PROJECTS_UI_STATE}:${sanitizedEmail}`;
};

const getUserAdminUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.ADMIN_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.ADMIN_UI_STATE}:${sanitizedEmail}`;
};

const getUserHomeUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.HOME_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.HOME_UI_STATE}:${sanitizedEmail}`;
};

const getUserCreatorHistoryKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.CREATOR_HISTORY;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_HISTORY}:${sanitizedEmail}`;
};

const getUserAutomationStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.AUTOMATION_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.AUTOMATION_STATE}:${sanitizedEmail}`;
};

const TOOL_HISTORY_LIMIT = 25;

// In-memory cache for Home UI state (synchronous access)
const homeUIStateCache = new Map<string, any>();

const AppDataProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const { token, user } = useAuth();
  const [dashboard, setDashboard] = useState<DashboardData>({ projects: [], invoices: [], tickets: [], activity: [] });
  const [projects, setProjects] = useState<Project[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [toolHistory, setToolHistory] = useState<ToolHistoryItem[]>([]);
  const [projectHistory, setProjectHistory] = useState<ProjectHistoryItem[]>([]);
  const [aiChatMessages, setAiChatMessages] = useState<AIChatMessage[]>([]);
  const [notifications, setNotifications] = useState<Activity[]>([]);
  const profileClearCutoffRef = useRef<string | null>(null);
  const lastAiStudioEntryRef = useRef<{ tool: string; summary?: string; ts: number; inputSig?: string } | null>(null);
  const pendingAiStudioSigsRef = useRef<Set<string>>(new Set());

  // Hydrate profile clear cutoff so cleared profile updates stay filtered after restart
  useEffect(() => {
    getItem<string>(StorageKeys.PROFILE_CLEAR_CUTOFF)
      .then((value) => {
        if (value) {
          profileClearCutoffRef.current = value;
        }
      })
      .catch(() => undefined);
  }, []);
  const [toolHistoryTotal, setToolHistoryTotal] = useState<number>(0);
  // Use ref to track current total and prevent race conditions with rapid increments
  const toolHistoryTotalRef = useRef<number>(0);
  // Use ref to track pending record IDs to prevent duplicate increments
  const pendingRecordIdsRef = useRef<Set<string>>(new Set());
  // Use a lock to ensure only one increment happens at a time
  const incrementLockRef = useRef<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [cacheVersion, setCacheVersion] = useState(0);
  const [cacheCleared, setCacheCleared] = useState(false);
  // Track current chat session ID to group messages into one activity
  const [currentChatSessionId, setCurrentChatSessionId] = useState<string | null>(null);
  // Use ref to avoid stale closures in callbacks
  const cacheClearedRef = useRef(false);

  useEffect(() => {
    const hydrate = async () => {
      // CRITICAL: Early return if logout is in progress to prevent native module errors
      if (getLoggingOut()) {
        return;
      }
      
      // Don't hydrate if cache was cleared - data should come from server
      // BUT: Reset cacheClearedRef on app restart (when user changes from null to a user, it's a new session)
      // This ensures tool history loads properly on app restart
      if (cacheCleared && cacheClearedRef.current && user?.id) {
        // If user is logged in and cache was cleared in this session, don't hydrate
        return;
      }
      // Reset cacheClearedRef if user is null (app restart or logout)
      if (!user?.id) {
        cacheClearedRef.current = false;
        setCacheCleared(false);
        return; // Don't hydrate if no user (logout or not logged in)
      }
      
      // Double-check user is still logged in and logout status before accessing storage
      if (!user?.id || !token || getLoggingOut()) {
        return;
      }
      
      // Get user-specific chat and tool history storage keys
      const userChatKey = getUserChatStorageKey(user?.email);
      const userToolHistoryKey = getUserToolHistoryStorageKey(user?.email);
      const userToolHistoryTotalKey = getUserToolHistoryTotalKey(user?.email);
      
      const userHomeUIKey = getUserHomeUIStateKey(user?.email);
      
      // Check again before async operations
      if (!user?.id || !token || getLoggingOut()) {
        return;
      }
      
      let storedChat: AIChatMessage[] | null = null;
      let storedNotifications: Activity[] | null = null;
      let storedToolHistory: ToolHistoryItem[] | null = null;
      let storedProjectHistory: ProjectHistoryItem[] | null = null;
      let storedToolHistoryTotal: number | null = null;
      let storedHomeUIState: any = null;
      
      try {
        [storedChat, storedNotifications, storedToolHistory, storedProjectHistory, storedToolHistoryTotal, storedHomeUIState] = await Promise.all([
          getItem<AIChatMessage[]>(userChatKey),
          getItem<Activity[]>(StorageKeys.NOTIFICATIONS),
          getItem<ToolHistoryItem[]>(userToolHistoryKey),
          getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY),
          getItem<number>(userToolHistoryTotalKey),
          getItem<any>(userHomeUIKey) // Pre-load Home UI state for instant display
        ]);
      } catch (error: any) {
        // Handle native module errors gracefully
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Calling the \'get\' function has failed')) {
          if (__DEV__) {
            console.warn("Native module error during hydration (likely logout cleanup), aborting...");
          }
          return;
        }
        throw error;
      }
      
      // Final check before setting state
      if (!user?.id || !token || getLoggingOut()) {
        return;
      }
      
      // Cache Home UI state for synchronous access
      if (storedHomeUIState && user?.email) {
        homeUIStateCache.set(user.email, storedHomeUIState);
      }
      // CRITICAL: Always load chat messages from storage to preserve history
      // Only skip if cache was explicitly cleared in this session
      if (storedChat && storedChat.length > 0) {
        // Only load if cache wasn't cleared in this session
        // If cache was cleared, let it stay empty (user wants it cleared)
        if (!cacheCleared || !cacheClearedRef.current) {
        setAiChatMessages(storedChat);
        // If loading messages from storage, check if it's a new chat
        if (storedChat.length > 0) {
          const firstUserMessage = storedChat.find(msg => msg.sender === "user");
          if (firstUserMessage) {
            // Use first user message ID as session identifier for existing chat
            setCurrentChatSessionId(`chat-session-${firstUserMessage.id}`);
          }
        }
          if (__DEV__) {
            console.log("Chat messages loaded from storage during hydration:", storedChat.length, "messages");
          }
        }
      } else {
        // If no messages in storage, ensure state is empty (don't leave stale data)
        if (!cacheCleared || !cacheClearedRef.current) {
          setAiChatMessages([]);
        }
      }
      // CRITICAL: Always load ALL notifications from storage and filter by userId for display
      // This ensures admin-created notifications are preserved when switching accounts
      const userId = user?.id;
      const userEmail = user?.email?.toLowerCase();
      if (storedNotifications && storedNotifications.length > 0) {
        // CRITICAL: When user is logged in, filter by userId. When logged out, keep state empty
        // but DO NOT filter storage - all notifications must remain in storage
        if (userId) {
          // User is logged in - filter notifications by userId for display
          // Include notifications without userId (general) OR notifications matching current user's ID
          // Also match by email if userId is not set but userEmail matches
          const filteredNotifications = storedNotifications.filter((n) => {
            // Match by userId first (if notification has userId and it matches)
            if (n.userId && n.userId === userId) return true;
            // Match by email if userId is undefined/null and userEmail matches current user's email
            if (!n.userId && n.userEmail && userEmail && n.userEmail.toLowerCase() === userEmail) return true;
            // Match notifications without userId and without userEmail (general notifications)
            if (!n.userId && !n.userEmail) return true;
            return false;
          });
          setNotifications(filteredNotifications);
        } else {
          // User is logged out - set empty array for display, but storage remains intact
          // This ensures notifications persist when user logs back in
          setNotifications([]);
        }
      } else {
        // If no stored notifications, set empty array to ensure state is initialized
        setNotifications([]);
      }
      // Tool history is now user-specific (stored per email)
      // No need to filter by userId since each user has their own storage key
      if (storedToolHistory && storedToolHistory.length > 0) {
        setToolHistory(storedToolHistory);
        if (__DEV__) {
          console.log("Tool history loaded from storage:", {
            total: storedToolHistory.length,
            userEmail: user?.email,
            entries: storedToolHistory.map(h => ({ id: h.id, tool: h.tool }))
          });
        }
      } else {
        // If no stored tool history, set empty array to ensure state is initialized
        setToolHistory([]);
      }
      const initialToolHistoryTotal = storedToolHistoryTotal ?? (storedToolHistory?.length ?? 0);
      toolHistoryTotalRef.current = initialToolHistoryTotal;
      setToolHistoryTotal(initialToolHistoryTotal);
      if (storedToolHistoryTotal === null) {
        saveItem(userToolHistoryTotalKey, String(initialToolHistoryTotal)).catch(() => undefined);
      }
      // Always load and filter project history, even if empty, to ensure state is set
      const projectHistoryUserId = user?.id;
      if (storedProjectHistory && storedProjectHistory.length > 0) {
        // Filter project history by userId when user is logged in
        // Include entries without userId (general) OR entries matching current user's ID
        if (projectHistoryUserId) {
          const filteredProjectHistory = storedProjectHistory.filter(
            (entry) => !entry.userId || entry.userId === projectHistoryUserId
          );
          setProjectHistory(filteredProjectHistory);
        } else {
          // If no user, only show entries without userId
          const filteredProjectHistory = storedProjectHistory.filter((entry) => !entry.userId);
          setProjectHistory(filteredProjectHistory);
        }
      } else {
        // If no stored project history, set empty array to ensure state is initialized
        setProjectHistory([]);
      }
    };
    hydrate().catch((error) => {
      if (__DEV__) {
        console.warn("App data hydrate failed", error);
      }
    });
  }, [cacheCleared, user?.id, user?.email]);

  // Clear chat messages and tool history when user changes to prevent showing previous user's data
  useEffect(() => {
    // When user changes (login/logout/switch account), clear chat messages and tool history from state
    // The correct user's data will be loaded during hydration
    setAiChatMessages([]);
    setToolHistory([]);
    setToolHistoryTotal(0);
  }, [user?.email]); // Use email as it's unique per user

  // Setup push notifications and register push token
  useEffect(() => {
    let notificationCleanup: (() => void) | undefined;
    let retryInterval: NodeJS.Timeout | undefined;

    const setupPushNotifications = async (isRetry: boolean = false) => {
      try {
        // Create notification channel for Android
        await createNotificationChannel();

        // Get push token (with retry logic built-in)
        const pushToken = await getPushToken();
        if (pushToken && user?.id && token) {
          // Register token with backend
          await registerPushToken(pushToken, token);
          
          // Clear retry interval if token was successfully obtained
          if (retryInterval) {
            clearInterval(retryInterval);
            retryInterval = undefined;
          }
        } else if (!pushToken && user?.id && token && !isRetry) {
          // If we failed to get token and this is the first attempt, set up periodic retry
          // Retry every 30 seconds for up to 5 minutes
          let retryCount = 0;
          const maxRetries = 10; // 10 retries * 30 seconds = 5 minutes
          
          retryInterval = setInterval(async () => {
            retryCount++;
            if (retryCount > maxRetries) {
              if (retryInterval) {
                clearInterval(retryInterval);
                retryInterval = undefined;
              }
              return;
            }
            
            const retryToken = await getPushToken();
            if (retryToken && user?.id && token) {
              await registerPushToken(retryToken, token);
              if (retryInterval) {
                clearInterval(retryInterval);
                retryInterval = undefined;
              }
            }
          }, 30000); // Retry every 30 seconds
        }

        // Setup notification listeners
        notificationCleanup = setupNotificationListeners(
          (notification) => {
            // Handle notification received while app is in foreground
            // Refresh notifications to show new one
            refreshNotifications().catch(() => {});
          },
          (response) => {
            // Handle notification tapped
            // Refresh notifications
            refreshNotifications().catch(() => {});
          }
        );
      } catch (error) {
        // Silent fail
      }
    };

    if (user?.id && token) {
      setupPushNotifications();
    }

    return () => {
      if (notificationCleanup) {
        notificationCleanup();
      }
      if (retryInterval) {
        clearInterval(retryInterval);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, token]); // refreshNotifications is stable and doesn't need to be in deps

  // Refresh notifications when user logs in to ensure they see new notifications from admin
  useEffect(() => {
    if (user?.id && token) {
      refreshNotifications().catch(() => {});
    }
  }, [user?.id, token]);

  // Periodically refresh notifications to catch new ones from admin (every 30 seconds when user is logged in)
  useEffect(() => {
    if (!user?.id || !token) return;
    
    const interval = setInterval(() => {
      // Double-check user is still logged in before refreshing
      if (user?.id && token) {
        refreshNotifications().catch(() => {});
      }
    }, 30000); // Refresh every 30 seconds (reduced frequency to prevent excessive refreshes)
    
    return () => clearInterval(interval);
  }, [user?.id, token]);

  const refreshDashboard = useCallback(async () => {
    const response = await api.fetchDashboard(token ?? null);
    if (response.ok) {
      setDashboard(response.data);
    } else {
      // Set empty dashboard on error to ensure boxes still show
      setDashboard({ projects: [], invoices: [], tickets: [], activity: [] });
    }
  }, [token]);

  const refreshProjects = useCallback(async () => {
    const response = await api.fetchProjects(token ?? null);
    if (response.ok) {
      setProjects(response.data.projects);
      setInvoices(response.data.invoices);
    }
  }, [token]);

  // Track last refresh time to prevent excessive refreshes
  const lastNotificationRefreshRef = useRef<number>(0);
  const isRefreshingNotificationsRef = useRef<boolean>(false);
  
  const refreshNotifications = useCallback(async () => {
    // Prevent multiple simultaneous refreshes
    if (isRefreshingNotificationsRef.current) {
      return;
    }
    
    // Debounce: Don't refresh if we refreshed less than 5 seconds ago
    const now = Date.now();
    if (now - lastNotificationRefreshRef.current < 5000) {
      return;
    }
    
    isRefreshingNotificationsRef.current = true;
    lastNotificationRefreshRef.current = now;
    
    try {
      // CRITICAL: Always load ALL local notifications first to preserve all users' notifications
      // This must happen BEFORE any server calls to ensure we don't lose data
      const allLocalNotifications = await getItem<Activity[]>(StorageKeys.NOTIFICATIONS) ?? [];
      
      // Load deleted notification IDs to prevent them from being restored from server
      const deletedNotificationIdsArray = await getItem<string[]>(StorageKeys.DELETED_NOTIFICATION_IDS) ?? [];
      const deletedNotificationIds = new Set(deletedNotificationIdsArray);
      
      const userId = user?.id;
      const userEmail = user?.email?.toLowerCase();
    
    // Filter local notifications by userId and email for display only
    // CRITICAL: This is only for display - we preserve ALL notifications in storage
    const userLocalNotifications = userId
      ? allLocalNotifications.filter((n) => {
          // Match by userId first
          if (n.userId && n.userId === userId) return true;
          // Match by email if userId is undefined/null and userEmail matches
          if (!n.userId && n.userEmail && userEmail && n.userEmail.toLowerCase() === userEmail) return true;
          // Match notifications without userId and without userEmail (general notifications)
          if (!n.userId && !n.userEmail) return true;
          return false;
        })
      : allLocalNotifications.filter((n) => !n.userId && (!n.userEmail || !userEmail || n.userEmail.toLowerCase() !== userEmail));
    
    // CRITICAL: If we have local notifications, set them immediately to ensure UI shows data
    // This prevents the UI from showing empty state while waiting for server response
    // Filter out deleted notification IDs
    const userLocalNotificationsFiltered = userLocalNotifications.filter(n => !deletedNotificationIds.has(n.id));
    if (userLocalNotificationsFiltered.length > 0) {
      const filteredLocalNotifications = userLocalNotificationsFiltered.filter((n) => !(n as any).hiddenFromHistory);
      const cutoff = profileClearCutoffRef.current ? new Date(profileClearCutoffRef.current as string).getTime() : null;
        const cutoffFiltered = cutoff
        ? filteredLocalNotifications.filter((n) => !(n.type === "Profile" && new Date(n.timestamp).getTime() <= cutoff))
        : filteredLocalNotifications;
      setNotifications(cutoffFiltered);
      
      // Sync badge count to device with local notifications
      await syncBadgeCount(allLocalNotifications);
    }
    
    const response = await api.fetchNotifications(token ?? null);
    
    if (response.ok && response.data.notifications && response.data.notifications.length > 0) {
      // Merge server notifications with local read status
      const localReadMap = new Map(allLocalNotifications.map(n => [n.id, n.read]));
      
      // Create a map of server notification IDs
      const serverNotificationIds = new Set(response.data.notifications.map((n: Activity) => n.id));
      
      // Keep ALL local notifications that aren't in server response (preserve all users' notifications)
      // This is CRITICAL - admin-created notifications are only in local storage, not on server
      const localOnlyNotifications = allLocalNotifications.filter(n => !serverNotificationIds.has(n.id));
      
      // Filter out deleted notification IDs from server response (prevent restoring deleted read notifications)
      const serverNotificationsFiltered = response.data.notifications.filter((n: Activity) => !deletedNotificationIds.has(n.id));
      
      // Merge server notifications with local read status
      const mergedServerNotifications = serverNotificationsFiltered.map((notification: Activity) => ({
        ...notification,
        read: localReadMap.get(notification.id) ?? notification.read ?? false
      }));
      
      // Filter out deleted notification IDs from local-only notifications as well
      const localOnlyNotificationsFiltered = localOnlyNotifications.filter(n => !deletedNotificationIds.has(n.id));
      
      // Combine server notifications with ALL local-only notifications (preserving all users' data)
      let allNotifications = [...mergedServerNotifications, ...localOnlyNotificationsFiltered];

      // Drop or hide cleared profile updates if cache was cleared
      if (profileClearCutoffRef.current) {
        const cutoff = new Date(profileClearCutoffRef.current).getTime();
        allNotifications = allNotifications.map((n) =>
          n.type === "Profile" && new Date(n.timestamp).getTime() <= cutoff
            ? { ...n, hiddenFromHistory: true }
            : n
        );
      }
      
      // Save ALL notifications back to storage (preserving all users' notifications)
      await saveItem(StorageKeys.NOTIFICATIONS, allNotifications);
      
      // Filter by userId for display only
      // Also match notifications by email if userId is not set but userEmail matches current user's email
      const currentUserEmail = user?.email?.toLowerCase();
      const userIdStr = userId ? String(userId) : undefined;
      const filteredNotifications = userId
        ? allNotifications.filter((n) => {
            // Match by userId first (if notification has userId and it matches) - handle both string and number types
            if (n.userId && (String(n.userId) === userIdStr || n.userId === userId)) return true;
            // Match by email if userId is undefined/null and userEmail matches current user's email
            if (!n.userId && n.userEmail && currentUserEmail && n.userEmail.toLowerCase() === currentUserEmail) return true;
            // Also match by email even if userId is set (for cross-device sync)
            if (n.userEmail && currentUserEmail && n.userEmail.toLowerCase() === currentUserEmail) return true;
            // Match notifications without userId and without userEmail (general notifications)
            if (!n.userId && !n.userEmail) return true;
            return false;
          })
        : allNotifications.filter((n) => !n.userId && (!n.userEmail || !currentUserEmail || n.userEmail.toLowerCase() !== currentUserEmail));
      
      const cutoff = profileClearCutoffRef.current ? new Date(profileClearCutoffRef.current as string).getTime() : null;
      const filtered = filteredNotifications
        .filter((n) => !(n as any).hiddenFromHistory)
        .filter((n) => (cutoff ? !(n.type === "Profile" && new Date(n.timestamp).getTime() <= cutoff) : true));
      setNotifications(filtered);
      
      // Sync badge count to device after refreshing notifications
      await syncBadgeCount(allNotifications);
    } else {
      // If server fetch fails or returns empty, PRESERVE all local notifications
      // This is critical - admin-created notifications exist only in local storage
      // Always ensure local notifications are preserved in storage
      // Filter out deleted notification IDs
      const allLocalNotificationsFiltered = allLocalNotifications.filter(n => !deletedNotificationIds.has(n.id));
      if (allLocalNotificationsFiltered.length > 0) {
        // CRITICAL: Re-save filtered local notifications to ensure they persist (without deleted ones)
        // This prevents notifications from being lost when server returns empty
        await saveItem(StorageKeys.NOTIFICATIONS, allLocalNotificationsFiltered);
        // Set filtered notifications for current user (already filtered above with email matching and deleted IDs)
        const userLocalNotificationsFiltered = userLocalNotifications.filter(n => !deletedNotificationIds.has(n.id));
        setNotifications(userLocalNotificationsFiltered);
        
        // Sync badge count to device with local notifications
        await syncBadgeCount(allLocalNotificationsFiltered);
      } else {
        // Even if no notifications for this user, set empty array to ensure state is initialized
        setNotifications([]);
        
        // Sync badge count to device (should be 0)
        await syncBadgeCount([]);
      }
    }
    } catch (error: any) {
      if (__DEV__) {
        console.warn("[refreshNotifications] Error refreshing notifications:", error);
      }
      // On error, preserve local notifications
      const allLocalNotifications = await getItem<Activity[]>(StorageKeys.NOTIFICATIONS) ?? [];
      
      // Load deleted notification IDs to filter them out
      const deletedNotificationIdsArray = await getItem<string[]>(StorageKeys.DELETED_NOTIFICATION_IDS) ?? [];
      const deletedNotificationIds = new Set(deletedNotificationIdsArray);
      
      // Filter out deleted notification IDs
      const allLocalNotificationsFiltered = allLocalNotifications.filter(n => !deletedNotificationIds.has(n.id));
      
      const userId = user?.id;
      const userEmail = user?.email?.toLowerCase();
      const userLocalNotifications = userId
        ? allLocalNotificationsFiltered.filter((n) => {
            if (n.userId && (String(n.userId) === String(userId) || n.userId === userId)) return true;
            if (!n.userId && n.userEmail && userEmail && n.userEmail.toLowerCase() === userEmail) return true;
            if (!n.userId && !n.userEmail) return true;
            return false;
          })
        : allLocalNotificationsFiltered.filter((n) => !n.userId && (!n.userEmail || !userEmail || n.userEmail.toLowerCase() !== userEmail));
      if (userLocalNotifications.length > 0) {
        setNotifications(userLocalNotifications);
        
        // Sync badge count to device after error recovery
        await syncBadgeCount(allLocalNotificationsFiltered);
      } else {
        // Sync badge count to device even if no notifications (should be 0)
        await syncBadgeCount([]);
      }
    } finally {
      isRefreshingNotificationsRef.current = false;
    }
  }, [token, user?.id, user?.email, syncBadgeCount]);

  const refreshAll = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refreshDashboard(), refreshProjects(), refreshNotifications()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshDashboard, refreshNotifications, refreshProjects]);

  // Only refresh from server if we have a token and user, and cache wasn't cleared
  // Delay to ensure hydration completes first - this prevents overwriting stored data
  // Use a ref to track if we've already refreshed for this user to prevent multiple refreshes
  const hasRefreshedRef = useRef<string | null>(null);
  
  useEffect(() => {
    // Reset refresh ref when user changes (for account switching)
    if (!user) {
      hasRefreshedRef.current = null;
      return;
    }
    
    if (!token || cacheCleared || cacheClearedRef.current) {
      hasRefreshedRef.current = null;
      return;
    }
    
    // If we've already refreshed for this user, don't refresh again
    if (hasRefreshedRef.current === user.id) {
      return;
    }
    
    // Longer delay to ensure hydration from storage completes first
    // This prevents refreshAll from overwriting stored notifications/history
    // Also ensure user.id is available before refreshing
    const timeoutId = setTimeout(() => {
      if (user?.id) {
        // Only refresh if we have a user ID - this ensures we don't overwrite data before hydration
        hasRefreshedRef.current = user.id;
        refreshAll().catch((error) => {
          if (__DEV__) {
            console.warn("Initial refresh failed", error);
          }
        });
      }
    }, 1500); // Increased delay to ensure hydration completes and user object is fully loaded
    return () => clearTimeout(timeoutId);
  }, [token, user?.id, refreshAll, cacheCleared, user]);

  const fetchChatMessages = useCallback(async (reset: boolean = false) => {
    // CRITICAL: Early return if logout is in progress to prevent native module errors
    if (getLoggingOut()) {
      if (__DEV__) {
        console.warn("Skipping fetchChatMessages - logout in progress");
      }
      return;
    }
    
    // Early return if no token or user (prevents errors during logout)
    if (!token || !user?.email) {
      if (__DEV__) {
        console.warn("Skipping fetchChatMessages - no token or user");
      }
      return;
    }
    
    if (__DEV__) {
      console.log("fetchChatMessages called:", { reset, cacheCleared: cacheClearedRef.current, userEmail: user?.email });
    }
    
    // Get user-specific chat storage key
    const userChatKey = getUserChatStorageKey(user?.email);
    
    // CRITICAL: ALWAYS check storage first, regardless of reset parameter
    // NEVER wipe out existing messages unless cache was explicitly cleared by user
    let storedMessages: AIChatMessage[] = [];
    try {
      // Check logout status again before accessing storage (race condition protection)
      if (getLoggingOut()) {
        if (__DEV__) {
          console.warn("Skipping fetchChatMessages - logout detected during execution");
        }
        return;
      }
      storedMessages = await getItem<AIChatMessage[]>(userChatKey) ?? [];
    } catch (error: any) {
      // Handle native module errors gracefully (e.g., if native module was cleaned up during logout)
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('Unable to find the native shared object') ||
          error?.message?.includes('FunctionCallException') ||
          error?.message?.includes('Calling the \'get\' function has failed')) {
        if (__DEV__) {
          console.warn("Native module error during fetchChatMessages (likely logout cleanup), aborting...");
        }
        return;
      }
      // Re-throw other errors
      throw error;
    }
    
    // Check logout status again before proceeding (race condition protection)
    if (getLoggingOut() || !token || !user?.email) {
      if (__DEV__) {
        console.warn("Skipping fetchChatMessages - logout detected after storage access");
      }
      return;
    }
    
    // Determine if we should reset on the backend
    // Only reset if explicitly requested AND (cache was cleared OR storage is empty)
    const shouldReset = reset && (cacheClearedRef.current || !storedMessages || storedMessages.length === 0);
    
    // Try to sync with backend
    const backendResponse = await api.fetchChatHistory(token ?? null, { limit: 200, reset: shouldReset });
      
    if (backendResponse.ok && backendResponse.data?.messages) {
      let serverMessages = backendResponse.data.messages;
      
      // If reset was requested and successful, use server messages directly
      if (shouldReset) {
        // Only add welcome message if server returned empty (which happens on reset)
      if (serverMessages.length === 0) {
        serverMessages = [{
          id: `msg-${Date.now()}-welcome`,
          sender: 'assistant' as const,
          content: "Hi! I'm your InfiNet AI Assistant — ask me anything.",
          timestamp: new Date().toISOString()
        }];
      }
        setAiChatMessages(serverMessages);
        try {
          // Check logout status before saving
          if (!getLoggingOut() && token && user?.email) {
            await saveItem(userChatKey, serverMessages);
          }
        } catch (error: any) {
          // Handle native module errors gracefully
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
        // If loading messages, set session ID
        if (serverMessages.length > 0) {
          const firstUserMessage = serverMessages.find(msg => msg.sender === "user");
          if (firstUserMessage) {
            setCurrentChatSessionId(`chat-session-${firstUserMessage.id}`);
          }
        }
        return;
      }
      
      // Otherwise, merge with local storage
      const localIds = new Set(storedMessages.map(m => m.id));
      const serverIds = new Set(serverMessages.map(m => m.id));
      
      // Merge: keep local messages not on server, add server messages
      const missingLocalMessages = storedMessages.filter(m => !serverIds.has(m.id));
      
      const mergedMessages = [...missingLocalMessages, ...serverMessages];
      mergedMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      
      // CRITICAL: Remove duplicate greeting messages (by content, not ID)
      // This prevents multiple greeting messages with different IDs
      const greetingContent = "Hi! I'm your InfiNet AI Assistant — ask me anything.";
      const seenGreeting = new Set<string>();
      const deduplicatedMessages = mergedMessages.filter(msg => {
        if (msg.sender === 'assistant' && msg.content === greetingContent) {
          if (seenGreeting.has('greeting')) {
            return false; // Skip duplicate greeting
          }
          seenGreeting.add('greeting');
          return true;
        }
        return true;
      });
      
      // CRITICAL: Check if greeting already exists in the final merged messages
      // If it exists, NEVER add it again - it should persist like all other messages
      const greetingExists = deduplicatedMessages.some(msg => 
        msg.sender === 'assistant' && 
        msg.content === greetingContent
      );
      
      // Only add welcome message if:
      // 1. NO messages exist in merged result (completely empty)
      // 2. NO messages exist in local storage (first time user)
      // 3. NO messages exist on server (server is empty)
      // 4. NO greeting already exists in merged messages
      // This ensures greeting is ONLY added on first use, and then persists like all other messages
      if (deduplicatedMessages.length === 0 && 
          storedMessages.length === 0 && 
          serverMessages.length === 0 && 
          !greetingExists) {
        const welcomeMessage: AIChatMessage = {
          id: `msg-${Date.now()}-welcome`,
          sender: 'assistant',
          content: greetingContent,
          timestamp: new Date().toISOString()
        };
        deduplicatedMessages.push(welcomeMessage);
      }
      
      const finalMessages = deduplicatedMessages;
      
      // Save merged messages to local storage
      try {
        // Check logout status before saving
        if (!getLoggingOut() && token && user?.email) {
          await saveItem(userChatKey, finalMessages);
        }
      } catch (error: any) {
        // Handle native module errors gracefully
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException')) {
          if (__DEV__) {
            console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
          }
        } else {
          throw error;
        }
      }
      setAiChatMessages(finalMessages);
      // If loading messages, set session ID based on first user message
      if (finalMessages.length > 0) {
        const firstUserMessage = finalMessages.find(msg => msg.sender === "user");
        if (firstUserMessage) {
          setCurrentChatSessionId(`chat-session-${firstUserMessage.id}`);
        }
      }
      return;
    }
    
    // If backend fetch failed, use local storage as fallback
    if (storedMessages && storedMessages.length > 0) {
      // Messages exist in storage - use them directly
      // The greeting message should already be in storage if it was added before
      // No need to add it again - it persists like all other messages
      if (__DEV__) {
        console.log("Backend fetch failed, using local storage:", storedMessages.length, "messages");
      }
      setAiChatMessages(storedMessages);
      // If loading messages from storage, set session ID
      if (storedMessages.length > 0) {
        const firstUserMessage = storedMessages.find(msg => msg.sender === "user");
        if (firstUserMessage) {
          setCurrentChatSessionId(`chat-session-${firstUserMessage.id}`);
        }
      }
      return;
    }
    
    // If no local messages and backend failed, try the old fetchChatMessages as final fallback
    // (This now also uses backend, but kept for backward compatibility)
    const response = await api.fetchChatMessages(token ?? null, shouldReset);
    if (response.ok && response.data && response.data.messages) {
      let fallbackMessages = response.data.messages;
      
      // Check if greeting already exists in stored messages
      const greetingExists = storedMessages.some(msg => 
        msg.sender === 'assistant' && 
        msg.content === "Hi! I'm your InfiNet AI Assistant — ask me anything."
      );
      
      // Only add welcome message if response is empty AND no greeting exists in storage
      if (fallbackMessages.length === 0 && !greetingExists && storedMessages.length === 0) {
        fallbackMessages = [{
          id: `msg-${Date.now()}-welcome`,
          sender: 'assistant' as const,
          content: "Hi! I'm your InfiNet AI Assistant — ask me anything.",
          timestamp: new Date().toISOString()
        }];
      }
      
      if (__DEV__) {
        console.log("Fetched messages from server (fallback):", fallbackMessages.length, "messages");
      }
      setAiChatMessages(fallbackMessages);
      // If loading messages, set session ID
      if (fallbackMessages.length > 0) {
        const firstUserMessage = fallbackMessages.find(msg => msg.sender === "user");
        if (firstUserMessage) {
          setCurrentChatSessionId(`chat-session-${firstUserMessage.id}`);
        }
      }
      if (!cacheClearedRef.current && fallbackMessages.length > 0) {
        try {
          // Check logout status before saving
          if (!getLoggingOut() && token && user?.email) {
            await saveItem(userChatKey, fallbackMessages);
          }
        } catch (error: any) {
          // Handle native module errors gracefully
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
      }
      return;
    } else {
      // Final fallback: if everything fails, check storage
      // CRITICAL: If storage has messages (including greeting), use them - greeting persists like all messages
      if (storedMessages && storedMessages.length > 0) {
        setAiChatMessages(storedMessages);
        return;
      }
      
      // Only add greeting if storage is completely empty (first time user)
      // Check if greeting already exists to prevent duplicates
      const greetingExists = storedMessages.some(msg => 
        msg.sender === 'assistant' && 
        msg.content === "Hi! I'm your InfiNet AI Assistant — ask me anything."
      );
      
      if (storedMessages.length === 0 && !greetingExists) {
        const welcomeMessage: AIChatMessage = {
          id: `msg-${Date.now()}-welcome`,
          sender: 'assistant',
          content: "Hi! I'm your InfiNet AI Assistant — ask me anything.",
          timestamp: new Date().toISOString()
        };
        setAiChatMessages([welcomeMessage]);
        try {
          // Check logout status before saving
          if (!getLoggingOut() && token && user?.email) {
            await saveItem(userChatKey, [welcomeMessage]);
          }
        } catch (error: any) {
          // Handle native module errors gracefully
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
        return;
      }
      if (__DEV__) {
        console.warn("Failed to fetch chat messages:", response);
      }
      return;
    }
  }, [token, user?.email]);

  // Helper function to detect image/video/visual creation requests
  const isImageCreationRequest = useCallback((message: string): boolean => {
    if (!message || !message.trim()) return false;
    
    const normalized = message.toLowerCase().trim();
    
    // Comprehensive list of create/generate action keywords
    const createActions = [
      'create', 'generate', 'make', 'draw', 'show', 'give', 'send', 'build', 
      'produce', 'design', 'render', 'paint', 'sketch', 'illustrate', 'craft',
      'form', 'construct', 'develop', 'fashion', 'compose', 'formulate',
      'invent', 'originate', 'conceive', 'fabricate', 'assemble', 'synthesize',
      'can you', 'could you', 'please', 'i want', 'i need', 'i would like',
      'make me', 'create me', 'generate me', 'draw me', 'show me', 'give me'
    ];
    
    // Comprehensive list of image/visual type keywords
    const imageTypes = [
      'image', 'picture', 'visual', 'photo', 'photograph', 'video', 'animation', 
      'gif', 'meme', 'illustration', 'artwork', 'graphic', 'drawing', 'sketch',
      'painting', 'portrait', 'poster', 'banner', 'thumbnail', 'avatar', 'icon',
      'logo', 'diagram', 'chart', 'infographic', 'collage', 'montage', 'comic',
      'cartoon', 'doodle', 'art', 'visualization', 'render', 'scene', 'snapshot',
      'screenshot', 'pic', 'img', 'pics', 'photos', 'images', 'pictures', 'visuals',
      'graphics', 'drawings', 'sketches', 'artworks', 'illustrations'
    ];
    
    // Check if message contains both a create action AND an image type
    const hasCreateAction = createActions.some(action => normalized.includes(action));
    const hasImageType = imageTypes.some(type => normalized.includes(type));
    
    // If both are present, it's an image creation request
    if (hasCreateAction && hasImageType) {
      if (__DEV__) {
        console.log('Image creation request detected:', message);
      }
      return true;
    }
    
    return false;
  }, []);

  // Helper function to detect greeting messages
  const isGreetingMessage = useCallback((message: string): boolean => {
    if (!message || !message.trim()) return false;
    
    const normalized = message.toLowerCase().trim();
    const greetingWords = ['hi', 'hey', 'hello', 'hola', 'hey there', 'hi there', 'greetings', 'good morning', 'good afternoon', 'good evening', 'hey!', 'hi!', 'hello!'];
    
    // Check if message is just a greeting (or greeting with minimal other words)
    const words = normalized.split(/\s+/);
    const isOnlyGreeting = words.length <= 3 && greetingWords.some(greeting => normalized.includes(greeting));
    
    return isOnlyGreeting;
  }, []);

  // Helper function to check if chat is new (only has the initial greeting message)
  const isNewChat = useCallback((messages: AIChatMessage[]): boolean => {
    if (messages.length === 0) return true;
    
    // Check if there's only one message and it's the initial greeting
    const greetingContent = "Hi! I'm your InfiNet AI Assistant — ask me anything.";
    if (messages.length === 1) {
      const firstMessage = messages[0];
      return firstMessage.sender === 'assistant' && firstMessage.content === greetingContent;
    }
    
    // Check if all messages are just the greeting (shouldn't happen, but safety check)
    const nonGreetingMessages = messages.filter(msg => 
      !(msg.sender === 'assistant' && msg.content === greetingContent)
    );
    
    return nonGreetingMessages.length === 0;
  }, []);

  const sendChatMessage = useCallback(async (message: string, clearHistory: boolean = false) => {
    // CRITICAL: Early return if logout is in progress to prevent native module errors
    if (getLoggingOut() || !token || !user?.email) {
      if (__DEV__) {
        console.warn("Skipping sendChatMessage - logout in progress or no auth");
      }
      return;
    }
    
    if (!message.trim()) {
      return;
    }
    
    // Get user-specific chat storage key
    const userChatKey = getUserChatStorageKey(user?.email);
    
    // CRITICAL: Only clear history if explicitly requested (user clicked Clear Cache)
    // Don't clear history just because cacheClearedRef is set - preserve existing chat
    const wasCacheCleared = cacheClearedRef.current;
    
    // Only reset if clearHistory is explicitly true (user wants to clear)
    // Don't reset based on cacheClearedRef alone - that's for other purposes
    if (clearHistory) {
      // Reset chat session ID to start a new chat session
      setCurrentChatSessionId(null);
      // Check if logout is in progress
      if (getLoggingOut() || !user?.id) {
        return;
      }
      
      try {
        // Check logout flag before any operations
        if (getLoggingOut() || !user?.id || !token) {
          return;
        }
        
        // Reset server history first - this clears aiChatHistory on server
        await api.fetchChatMessages(token ?? null, true);
        
        // Check again before storage operations
        if (getLoggingOut() || !user?.id) {
          return;
        }
        
        // Also remove from storage when clearing history using safe wrapper
        await safeAsyncStorageRemoveItem(userChatKey);
        // Verify it's removed
        const check = await safeAsyncStorageGetItem(userChatKey);
        if (check !== null) {
          await safeAsyncStorageRemoveItem(userChatKey);
        }
      } catch (error: any) {
        // Handle native module errors gracefully (e.g., if logout happened during call)
        const errorString = String(error);
        const errorMessage = error?.message || '';
        const errorName = error?.name || '';
        if (
          errorString.includes('NativeSharedObjectNotFoundException') ||
          errorString.includes('Unable to find the native shared object') ||
          errorString.includes('FunctionCallException') ||
          errorString.includes('Calling the \'get\' function has failed') ||
          errorMessage.includes('NativeSharedObjectNotFoundException') ||
          errorMessage.includes('Unable to find the native shared object') ||
          errorMessage.includes('FunctionCallException') ||
          errorMessage.includes('Calling the \'get\' function has failed') ||
          errorName.includes('NativeSharedObjectNotFoundException') ||
          errorName.includes('FunctionCallException')
        ) {
          // Native module was cleaned up, ignore the error
          if (__DEV__) {
            console.warn('Native module error during chat reset (likely logout race condition), continuing...');
          }
        } else {
          if (__DEV__) {
            console.warn("Failed to reset server before sending message", error);
          }
        }
      }
    }
    
    // CRITICAL: Preserve existing messages before sending
    // The server's in-memory history might be empty after app restart
    // So we need to merge existing client messages with server response
    const existingMessages = aiChatMessages;
    
    // FIX 2: Remove any old temp messages (from previous interrupted requests)
    // This prevents old responses from animating when user sends a new message
    const cleanedMessages = existingMessages.filter(msg => 
      !(msg.sender === "assistant" && (!msg.content || msg.content === "" || msg.id.includes("-temp")))
    );
    
    // INSTANT SEND: Add user's message immediately to state
    const userMessage: AIChatMessage = {
      id: `msg-${Date.now()}-user`,
      sender: "user",
      content: message,
      timestamp: new Date().toISOString()
    };
    const messagesWithUser = [...cleanedMessages, userMessage];
    setAiChatMessages(messagesWithUser);
    
    // Check logout status before saving
    if (!getLoggingOut() && token && user?.email) {
      try {
        await saveItem(userChatKey, messagesWithUser);
      } catch (error: any) {
        // Handle native module errors gracefully
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException')) {
          if (__DEV__) {
            console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
          }
        } else {
          throw error;
        }
      }
    }
    
    // Check if this is the first message in a new chat session
    const isNewChatSession = currentChatSessionId === null || cleanedMessages.length === 0 || isNewChat(cleanedMessages);
    if (isNewChatSession) {
      // Start a new chat session - use the first user message ID as session identifier
      const newSessionId = `chat-session-${userMessage.id}`;
      setCurrentChatSessionId(newSessionId);
    }
    
    // Save user message to backend (non-blocking)
    if (token) {
      api.saveChatMessage(token, userMessage).catch(() => undefined);
    }
    
    // Check if user is asking to create images/videos/visuals - MUST BE BEFORE API CALL
    const isImageRequest = isImageCreationRequest(message);
    if (__DEV__) {
      console.log('Checking image request:', message, 'Result:', isImageRequest);
    }
    
    if (isImageRequest) {
      if (__DEV__) {
        console.log('BLOCKING image creation request, showing helpful message');
      }
      // Return predefined helpful message instead of calling API
      const helpfulMessage: AIChatMessage = {
        id: `msg-${Date.now()}-assistant`,
        sender: "assistant",
        content: "I'd love to help, but I can't create images in chat! 😊\n\nHere's what you can do instead:\n\n• Go to the \"Creator\" section → \"Image\" tab\n\n• Type your image idea (e.g., \"a laughing duck in water\")\n\n• I'll generate it for you there!\n\nWant help crafting the perfect image prompt? I can help with that right here! 🎨",
        timestamp: new Date().toISOString()
      };
      const finalMessages = [...messagesWithUser, helpfulMessage];
      setAiChatMessages(finalMessages);
      
      // Check logout status before saving
      if (!getLoggingOut() && token && user?.email) {
        try {
          await saveItem(userChatKey, finalMessages);
        } catch (error: any) {
          // Handle native module errors gracefully
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
      }
      
      // Save assistant message to backend (non-blocking)
      if (token) {
        api.saveChatMessage(token, helpfulMessage).catch(() => undefined);
      }
      
      // Create activity for AI chat
      // Create activity for AI chat (notification disabled - user shouldn't get notifications for their own messages)
      // const activity: Activity = {
      //   id: `ai-chat-${userMessage.id}`,
      //   type: "AI",
      //   title: "AI Chat",
      //   description: message.length > 50 ? `${message.substring(0, 50)}...` : message,
      //   timestamp: userMessage.timestamp,
      //   source: "ai-studio"
      // };
      // await pushNotification(activity);
      return; // CRITICAL: Return early to prevent API call
    }
    
    // Add temporary assistant message with typing indicator
    const tempAssistantMessage: AIChatMessage = {
      id: `msg-${Date.now()}-assistant-temp`,
      sender: "assistant",
      content: "",
      timestamp: new Date().toISOString()
    };
    const messagesWithTyping = [...messagesWithUser, tempAssistantMessage];
    setAiChatMessages(messagesWithTyping);
    
    // FIX 1: Track API start time for adaptive typing animation
    const apiStartTime = Date.now();
    
    // Send message - only pass clearHistory if explicitly requested
    // The server will preserve existing history if clearHistory is false
    // Pass conversation history to API
    const response = await api.sendChatMessage(token ?? null, message, clearHistory, cleanedMessages);
    
    // FIX 1: Calculate API response time
    const apiResponseTime = Date.now() - apiStartTime;
    if (response.ok && response.data.messages) {
      // Find the assistant's response (last message from server)
      const serverMessages = response.data.messages;
      let assistantResponse = serverMessages[serverMessages.length - 1];
      
      // FIX: Handle greeting messages for WhatsApp AI
      // If it's a new chat and user sent a greeting, replace AI response with shorter greeting
      const userIsGreeting = isGreetingMessage(message);
      const chatIsNew = isNewChat(cleanedMessages);
      
      if (userIsGreeting && chatIsNew && assistantResponse && assistantResponse.sender === "assistant") {
        // Replace the AI's greeting response with shorter one for new chats
        // This prevents showing both "Hi! I'm your InfiNet AI Assistant — ask me anything." 
        // and "Hi! How can I help you today?" at the same time
        assistantResponse = {
          ...assistantResponse,
          content: "Hi! How can I help you today?"
        };
        if (__DEV__) {
          console.log('New chat greeting detected - using shorter greeting response');
        }
      }
      
      if (assistantResponse && assistantResponse.sender === "assistant") {
        // Replace temporary typing message with real assistant response
        // FIX 1: Include API response time for adaptive typing animation
        const finalAssistantResponse: AIChatMessage = {
          ...assistantResponse,
          id: `msg-${Date.now()}-assistant`,
          apiResponseTime: apiResponseTime
        };
        const finalMessages = messagesWithTyping.map(msg => 
          msg.id === tempAssistantMessage.id 
            ? finalAssistantResponse
            : msg
        );
        // Add assistant response if it wasn't replaced
        if (!finalMessages.some(msg => msg.id === finalAssistantResponse.id || (msg.sender === "assistant" && msg.content === assistantResponse.content))) {
          finalMessages.push(finalAssistantResponse);
        }
        
        setAiChatMessages(finalMessages);
        // Reset cacheCleared flag after sending message so new conversation can be cached
        if (clearHistory) {
          setCacheCleared(false);
          cacheClearedRef.current = false;
        }
        // Always save to storage to preserve chat history (user-specific)
        if (!getLoggingOut() && token && user?.email) {
          try {
            await saveItem(userChatKey, finalMessages);
          } catch (error: any) {
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('FunctionCallException')) {
              if (__DEV__) {
                console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
              }
            } else {
              throw error;
            }
          }
        }
        
        // Save assistant message to backend (non-blocking)
        if (token) {
          api.saveChatMessage(token, finalAssistantResponse).catch(() => undefined);
        }
        
        // Create activity for AI chat (notification disabled - user requested to stop AI Assistant notifications)
        // const activity: Activity = {
        //   id: `ai-chat-${userMessage.id}`,
        //   type: "AI",
        //   title: "AI Chat",
        //   description: message.length > 50 ? `${message.substring(0, 50)}...` : message,
        //   timestamp: userMessage.timestamp,
        //   source: "ai-studio"
        // };
        // await pushNotification(activity);
      } else {
        // Remove typing indicator if no response
        setAiChatMessages(messagesWithUser);
        if (!getLoggingOut() && token && user?.email) {
          try {
            await saveItem(userChatKey, messagesWithUser);
          } catch (error: any) {
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('FunctionCallException')) {
              if (__DEV__) {
                console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
              }
            } else {
              throw error;
            }
          }
        }
        if (__DEV__) {
          console.warn("No assistant response in server response");
          Alert.alert("AI Assistant", "No response from server. Please try again.");
        }
        // Silent in production - no response from server
      }
    } else {
      // Remove typing indicator on error
      setAiChatMessages(messagesWithUser);
      if (!getLoggingOut() && token && user?.email) {
        try {
          await saveItem(userChatKey, messagesWithUser);
        } catch (error: any) {
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
      }
      
      // Check if it's a quota error - quota alert already shown by api.ts
      if (response.status === 429 || response.message?.includes('Token limit reached')) {
        // Quota error - alert already shown, don't show additional alert
        // User will see the quota alert and no response
        return;
      }
      
      // For 503 errors, always show alert (service unavailable)
      if (response.status === 503) {
        Alert.alert("AI Assistant", response.message ?? "Service temporarily unavailable. The AI service may be down or overloaded. Please try again in a moment.");
      } else {
        // For other errors, show alert with backend error message
        Alert.alert("AI Assistant", response.message ?? "Hmm... I didn't catch that. Mind sending it one more time?");
      }
      // Show error and stop (no fallback)
    }
  }, [token, aiChatMessages, isImageCreationRequest, isGreetingMessage, isNewChat, user?.email, saveItem]);

  // Helper function to clean timestamps from transcribed text
  const cleanTranscribedText = useCallback((text: string | null | undefined): string => {
    if (!text) return "";
    
    // Remove timestamp patterns like "00:00 00:01" or "00:00:00 00:00:01" at the beginning
    // Matches patterns like: "00:00 00:01", "00:00:00 00:00:01", "0:00 0:01", etc.
    let cleaned = text.trim();
    
    // Remove timestamp patterns at the start (format: MM:SS MM:SS or HH:MM:SS HH:MM:SS)
    cleaned = cleaned.replace(/^(\d{1,2}:\d{2}(?::\d{2})?\s+\d{1,2}:\d{2}(?::\d{2})?\s+)/, '');
    
    // Also remove single timestamps at the start (format: MM:SS or HH:MM:SS)
    cleaned = cleaned.replace(/^(\d{1,2}:\d{2}(?::\d{2})?\s+)/, '');
    
    // Remove any remaining timestamp patterns throughout the text
    cleaned = cleaned.replace(/\s*\d{1,2}:\d{2}(?::\d{2})?\s+\d{1,2}:\d{2}(?::\d{2})?\s*/g, ' ');
    
    return cleaned.trim();
  }, []);

  const sendVoiceMessage = useCallback(async (audioUri: string) => {
    // CRITICAL: Early return if logout is in progress to prevent native module errors
    if (getLoggingOut() || !token || !user?.email) {
      if (__DEV__) {
        console.warn("Skipping sendVoiceMessage - logout in progress or no auth");
      }
      return;
    }
    
    if (!audioUri) {
      return;
    }
    
    const userChatKey = getUserChatStorageKey(user?.email);
    const existingMessages = aiChatMessages;
    // Filter out temp messages and clean transcribed text from existing messages
    const cleanedMessages = existingMessages
      .filter(msg => 
        !(msg.sender === "assistant" && (!msg.content || msg.content === "" || msg.id.includes("-temp")))
      )
      .map(msg => {
        // Clean transcribed text from voice messages to remove timestamps
        if (msg.transcribedText) {
          return {
            ...msg,
            content: cleanTranscribedText(msg.transcribedText) || msg.content,
            transcribedText: cleanTranscribedText(msg.transcribedText)
          };
        }
        // Also clean content if it looks like it might have timestamps
        if (msg.content && /\d{1,2}:\d{2}/.test(msg.content)) {
          return {
            ...msg,
            content: cleanTranscribedText(msg.content)
          };
        }
        return msg;
      });
    
    // Add temporary user voice message
    const userVoiceMessage: AIChatMessage = {
      id: `msg-${Date.now()}-user-voice`,
      sender: "user",
      content: "🎤 Voice message",
      timestamp: new Date().toISOString(),
      audioUri: audioUri
    };
    const messagesWithVoice = [...cleanedMessages, userVoiceMessage];
    setAiChatMessages(messagesWithVoice);
    if (!getLoggingOut() && token && user?.email) {
      try {
        await saveItem(userChatKey, messagesWithVoice);
      } catch (error: any) {
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException')) {
          if (__DEV__) {
            console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
          }
        } else {
          throw error;
        }
      }
    }
    
    // Add temporary assistant message with typing indicator
    const tempAssistantMessage: AIChatMessage = {
      id: `msg-${Date.now()}-assistant-temp`,
      sender: "assistant",
      content: "",
      timestamp: new Date().toISOString()
    };
    const messagesWithTyping = [...messagesWithVoice, tempAssistantMessage];
    setAiChatMessages(messagesWithTyping);
    
    // Send voice message
    let response;
    try {
      if (__DEV__) {
        console.log('Sending voice message, audioUri:', audioUri?.substring(0, 50) + '...');
      }
      response = await api.sendVoiceMessage(token ?? null, audioUri, cleanedMessages);
      if (__DEV__) {
        console.log('Voice message response received:', { ok: response.ok, status: response.status });
      }
    } catch (error: any) {
      if (__DEV__) {
        console.error('Error sending voice message:', error);
      }
      // Remove typing indicator on error
      setAiChatMessages(messagesWithVoice);
      if (!getLoggingOut() && token && user?.email) {
        try {
          await saveItem(userChatKey, messagesWithVoice);
        } catch (saveError: any) {
          if (saveError?.message?.includes('NativeSharedObjectNotFoundException') || 
              saveError?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw saveError;
          }
        }
      }
      
      Alert.alert("AI Assistant", error?.message ?? "Failed to send voice message. Please try again.");
      return;
    }
    
    if (!response) {
      if (__DEV__) {
        console.error('No response from sendVoiceMessage');
      }
      setAiChatMessages(messagesWithVoice);
      if (!getLoggingOut() && token && user?.email) {
        try {
          await saveItem(userChatKey, messagesWithVoice);
        } catch (error: any) {
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
      }
      Alert.alert("AI Assistant", "No response from server. Please try again.");
      return;
    }
    
    if (response.ok && response.data) {
      const { textResponse, transcribedText, audioResponse, timestamp } = response.data;
      
      // Clean transcribed text to remove timestamps
      const cleanedTranscribedText = cleanTranscribedText(transcribedText);
      
      // Update user message with cleaned transcribed text if available
      const updatedUserMessage: AIChatMessage = {
        ...userVoiceMessage,
        content: cleanedTranscribedText || "🎤 Voice message",
        transcribedText: cleanedTranscribedText
      };
      
      // Check if user is asking to create images/videos/visuals from voice message
      // MUST BE BEFORE PROCESSING API RESPONSE
      const isImageRequest = isImageCreationRequest(cleanedTranscribedText);
      if (__DEV__) {
        console.log('Checking voice message for image request:', cleanedTranscribedText, 'Result:', isImageRequest);
      }
      
      if (isImageRequest) {
        if (__DEV__) {
          console.log('BLOCKING image creation request from voice message, showing helpful message');
        }
        // Return predefined helpful message instead of using API response
        const helpfulMessage: AIChatMessage = {
          id: `msg-${Date.now()}-assistant`,
          sender: "assistant",
          content: "I'd love to help, but I can't create images in chat! 😊\n\nHere's what you can do instead:\n\n• Go to the \"Creator\" section → \"Image\" tab\n\n• Type your image idea (e.g., \"a laughing duck in water\")\n\n• I'll generate it for you there!\n\nWant help crafting the perfect image prompt? I can help with that right here! 🎨",
          timestamp: new Date().toISOString()
        };
        const finalMessages = messagesWithTyping.map(msg => {
          if (msg.id === userVoiceMessage.id) {
            return updatedUserMessage;
          }
          if (msg.id === tempAssistantMessage.id) {
            return helpfulMessage;
          }
          return msg;
        });
        setAiChatMessages(finalMessages);
        if (!getLoggingOut() && token && user?.email) {
          try {
            await saveItem(userChatKey, finalMessages);
          } catch (error: any) {
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('FunctionCallException')) {
              if (__DEV__) {
                console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
              }
            } else {
              throw error;
            }
          }
        }
        
        // Save assistant message to backend (non-blocking)
        if (token) {
          api.saveChatMessage(token, helpfulMessage).catch(() => undefined);
        }
        
        return; // CRITICAL: Return early to prevent processing API response
      }
      
      // Create assistant response
      const assistantResponse: AIChatMessage = {
        id: `msg-${Date.now()}-assistant`,
        sender: "assistant",
        content: textResponse,
        timestamp: timestamp || new Date().toISOString()
      };
      
      // Save audio response to file if available
      if (audioResponse) {
        // Check logout flag before accessing native modules
        if (getLoggingOut() || !user?.id) {
          // Skip audio save if logout in progress
          return;
        }
        
        try {
          const audioDir = FileSystem.documentDirectory + "voice_responses/";
          
          // Check again before native module call
          if (getLoggingOut() || !user?.id) {
            return;
          }
          
          const dirInfo = await FileSystem.getInfoAsync(audioDir);
          
          // Check again after native module call
          if (getLoggingOut() || !user?.id) {
            return;
          }
          
          if (!dirInfo.exists) {
            await FileSystem.makeDirectoryAsync(audioDir, { intermediates: true });
          }
          
          // Check again before write
          if (getLoggingOut() || !user?.id) {
            return;
          }
          
          const audioFileName = `voice_response_${Date.now()}.mp3`;
          const audioFilePath = audioDir + audioFileName;
          
          // Extract base64 from data URL
          const base64Data = audioResponse.includes(',') ? audioResponse.split(',')[1] : audioResponse;
          await FileSystem.writeAsStringAsync(audioFilePath, base64Data, {
            encoding: 'base64'
          });
          
          assistantResponse.audioUri = audioFilePath;
        } catch (audioError: any) {
          // Handle native module errors gracefully (e.g., if logout happened during call)
          if (audioError?.message?.includes('NativeSharedObjectNotFoundException') || 
              audioError?.message?.includes('Unable to find the native shared object') ||
              audioError?.message?.includes('FunctionCallException')) {
            // Native module was cleaned up, ignore the error
            if (__DEV__) {
              console.warn('Native module error during audio save (likely logout race condition), continuing...');
            }
          } else {
            if (__DEV__) {
              console.warn("Failed to save audio response:", audioError);
            }
          }
        }
      }
      
      // Replace temporary messages with final messages
      const finalMessages = messagesWithTyping.map(msg => {
        if (msg.id === userVoiceMessage.id) {
          return updatedUserMessage;
        }
        if (msg.id === tempAssistantMessage.id) {
          return assistantResponse;
        }
        return msg;
      });
      
      setAiChatMessages(finalMessages);
      if (!getLoggingOut() && token && user?.email) {
        try {
          await saveItem(userChatKey, finalMessages);
        } catch (error: any) {
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn("Native module error during saveItem (likely logout cleanup), ignoring...");
            }
          } else {
            throw error;
          }
        }
      }
      
      // Create activity for AI chat (notification disabled - user shouldn't get notifications for their own voice messages)
      // const activity: Activity = {
      //   id: `ai-chat-voice-${userVoiceMessage.id}`,
      //   type: "AI",
      //   title: "AI Chat (Voice)",
      //   description: transcribedText && transcribedText.length > 50 ? `${transcribedText.substring(0, 50)}...` : "Voice message",
      //   timestamp: userVoiceMessage.timestamp,
      //   source: "ai-studio"
      // };
      // await pushNotification(activity);
      
      // Note: audioUri is available in assistantResponse for auto-play
      return;
      
      // Auto-play audio response if available
      if (assistantResponse.audioUri) {
        // Trigger auto-play by setting a flag or calling a callback
        // The AIScreen will handle the actual playback
        setTimeout(() => {
          // This will be handled by useEffect in AIScreen that watches for new messages with audioUri
        }, 500);
      }
    } else {
      // Remove typing indicator on error
      setAiChatMessages(messagesWithVoice);
      await saveItem(userChatKey, messagesWithVoice);
      
      if (response.status === 429 || response.message?.includes('Token limit reached')) {
        return;
      }
      
      // Always show error to user
      Alert.alert("AI Assistant", response.message ?? "Unable to send voice message");
    }
  }, [token, aiChatMessages, user?.email, saveItem]);

  const incrementToolHistoryTotal = useCallback((delta: number = 1) => {
    if (delta <= 0) {
      return;
    }
    setToolHistoryTotal((prev) => {
      // If prev is corrupted (way too high compared to toolHistory.length), reset it
      // Check toolHistory.length from state - if prev > toolHistory.length + 2000, it's corrupted
      const currentToolHistoryLength = toolHistory.length;
      if (prev > currentToolHistoryLength + 2000) {
        // Reset to current toolHistory.length + delta
        const resetValue = currentToolHistoryLength + delta;
        const totalKey = getUserToolHistoryTotalKey(user?.email);
        saveItem(totalKey, String(resetValue)).catch(() => undefined);
        return resetValue;
      }
      const next = prev + delta;
      const totalKey = getUserToolHistoryTotalKey(user?.email);
      saveItem(totalKey, String(next)).catch(() => undefined);
      return next;
    });
  }, [user?.email, toolHistory.length]);

  const ensureToolHistoryTotalAtLeast = useCallback((candidate: number) => {
    if (candidate <= 0) {
      return;
    }
    const currentTotal = toolHistoryTotalRef.current;
    let newTotal: number;
    
    // If currentTotal is corrupted (way too high), reset it to candidate
    if (currentTotal > candidate + 2000) {
      newTotal = candidate;
    } else if (candidate <= currentTotal) {
      // Don't decrease the total
      return;
    } else {
      newTotal = candidate;
    }
    
    // Update ref and state
    toolHistoryTotalRef.current = newTotal;
    setToolHistoryTotal(newTotal);
    
    // Save to storage
    const totalKey = getUserToolHistoryTotalKey(user?.email);
    saveItem(totalKey, String(newTotal)).catch(() => undefined);
  }, [user?.email]);

  const resetToolHistoryTotal = useCallback(() => {
    // Don't access storage if logout is in progress
    if (getLoggingOut() || !user?.id) {
      return;
    }
    
    // Reset to 0 when clearing cache
    const resetValue = 0;
    toolHistoryTotalRef.current = resetValue;
    setToolHistoryTotal(resetValue);
    const totalKey = getUserToolHistoryTotalKey(user?.email);
    // Also remove from storage to ensure it's cleared
    safeAsyncStorageRemoveItem(totalKey).catch(() => undefined);
  }, [user?.email]);

  const addToolHistoryRecord = useCallback((record: ToolHistoryItem) => {
    const canonicalizeInput = (obj: Record<string, unknown> = {}) => {
      const entries = Object.entries(obj).sort(([a], [b]) => a.localeCompare(b));
      return JSON.stringify(entries);
    };
    const isAiStudio = record.source === "ai-studio" || record.source === "profile";
    const recordSig = `${record.tool}|${record.summary || ""}|${canonicalizeInput(record.input)}`;
    // Use Set to track pending records and prevent duplicate increments
    // This prevents race conditions when multiple calls happen rapidly
    if (pendingRecordIdsRef.current.has(record.id)) {
      if (__DEV__) {
        console.warn(`Tool history record with ID ${record.id} is already being processed, skipping duplicate`);
      }
      return;
    }
    
    // Check if already in current toolHistory (synchronous check)
    const currentHistory = toolHistory;
    const isAlreadyInHistory = currentHistory.some(r => r.id === record.id);
    if (isAlreadyInHistory) {
      if (__DEV__) {
        console.warn(`Tool history record with ID ${record.id} already exists, skipping duplicate`);
      }
      return;
    }
    // Deduplicate ai-studio/profile by signature to prevent double logs
    if (isAiStudio) {
      const hasSameSig = currentHistory.some((r) => {
        const sig = `${r.tool}|${r.summary || ""}|${canonicalizeInput(r.input)}`;
        return sig === recordSig;
      });
      if (hasSameSig) {
      return;
      }
    }
    
    // Mark as pending immediately
    pendingRecordIdsRef.current.add(record.id);
    
    // Increment count FIRST (synchronously, before state update)
    // Use lock to ensure only one increment happens at a time
    if (incrementLockRef.current) {
      // Another increment is in progress - skip this one
      pendingRecordIdsRef.current.delete(record.id);
      if (__DEV__) {
        console.warn(`Increment lock is active, skipping record ${record.id}`);
      }
      return;
    }
    
    // Acquire lock
    incrementLockRef.current = true;
    
    // This is a new record - increment count
    const currentTotal = toolHistoryTotalRef.current;
    let newTotal: number;
    
    // If currentTotal is corrupted, reset to actual length + 1
    if (currentTotal > currentHistory.length + 2000) {
      newTotal = currentHistory.length + 1;
    } else {
      // Always increment by exactly 1
      newTotal = currentTotal + 1;
    }
    
    // Update ref IMMEDIATELY (synchronous, prevents race conditions)
    toolHistoryTotalRef.current = newTotal;
    
    // Release lock immediately after updating ref
    incrementLockRef.current = false;
    
    // Update state (outside of lock to prevent blocking)
    setToolHistoryTotal(newTotal);
    
    // Save total to storage
    const totalKey = getUserToolHistoryTotalKey(user?.email);
    saveItem(totalKey, String(newTotal)).catch(() => undefined);
    
    // Now add the record to history
    setToolHistory((prev) => {
      // Double-check for duplicate (in case state changed)
      const existingRecordIndex = prev.findIndex(r => r.id === record.id);
      if (existingRecordIndex !== -1) {
        // Duplicate detected - rollback the increment
        toolHistoryTotalRef.current = currentTotal;
        setToolHistoryTotal(currentTotal);
        saveItem(totalKey, String(currentTotal)).catch(() => undefined);
        pendingRecordIdsRef.current.delete(record.id);
        return prev;
      }
      
      const canonicalizeInput = (obj: Record<string, unknown> = {}) => {
        const entries = Object.entries(obj).sort(([a], [b]) => a.localeCompare(b));
        return JSON.stringify(entries);
      };
      const next = [record, ...prev];
      // Deduplicate ai-studio/profile by signature (tool + summary + normalized input)
      const seen = new Set<string>();
      const deduped = next.filter((r) => {
        if (r.source === "ai-studio" || r.source === "profile") {
          const sig = `${r.tool}|${r.summary || ""}|${canonicalizeInput(r.input as Record<string, unknown>)}`;
          if (seen.has(sig)) {
            return false;
          }
          seen.add(sig);
          return true;
        }
        return true;
      }).slice(0, TOOL_HISTORY_LIMIT);
      const userToolHistoryKey = getUserToolHistoryStorageKey(user?.email);
      saveItem(userToolHistoryKey, deduped).catch(() => undefined);
      
      // Remove from pending after successful add
      pendingRecordIdsRef.current.delete(record.id);
      
      return deduped;
    });
  }, [user?.email, toolHistory]);

  const generateContent = useCallback<AppDataContextValue["generateContent"]>(
    async (payload) => {
      const response = await api.generateContent(token ?? null, payload);
      if (!response.ok) {
        // Check if it's a quota error - quota alert already shown by api.ts
        if (response.status === 429 || (response as any).message?.includes('Token limit reached') || (response as any).message?.includes('quota')) {
          // Quota error - alert already shown, don't show additional alert
          return null;
        }
        // Show error message to user
        Alert.alert("Content Generator", (response as any).message ?? "Hmm... I didn't catch that. Mind sending it one more time?");
        return null;
      }
      const topic = payload.topic.trim() || "untitled concept";
      // History logging handled by AIScreen via appendToolHistory to avoid duplicates
      
      // Create activity for content generation (notification disabled - user requested to stop AI Assistant notifications)
      // const activity: Activity = {
      //   id: record.id,
      //   type: "AI",
      //   title: "Content Created",
      //   description: `${payload.type} draft for ${topic}`,
      //   timestamp: record.timestamp,
      //   source: "ai-studio"
      // };
      // await pushNotification(activity);
      
      return response.data.content;
    },
    [token]
  );

  const generateImages = useCallback<AppDataContextValue["generateImages"]>(
    async (payload) => {
      const response = await api.generateImages(token ?? null, payload as { prompt: string; style: string; size?: string; quality?: string; imageUri?: string });
      if (!response.ok) {
        // Don't show alerts here - they're already shown in api.ts for rate limit/quota errors
        // Only throw for image-to-image so AIScreen can handle it
        // BUT don't throw if it's a rate limit error (already shown)
        if (payload.imageUri) {
          const isRateLimitError = response.message?.includes('daily limit') || 
                                   response.message?.includes("You've reached your daily limit");
          if (!isRateLimitError) {
            throw new Error(response.message ?? "Image-to-image generation failed. Please try again later.");
          }
        }
        // Don't show alert if it's a rate limit or quota error (already shown)
        if (__DEV__ && response.message && !response.message.includes('daily limit') && !response.message.includes('Token limit') && !response.message.includes('Quota exceeded')) {
          Alert.alert("Image Generator", response.message ?? "Unable to generate images");
        }
        return null;
      }
      // History logging handled by AIScreen via appendToolHistory to avoid duplicates
      
      // Create activity for image generation (notification disabled - user requested to stop AI Assistant notifications)
      // const activity: Activity = {
      //   id: response.data.record.id,
      //   type: "AI",
      //   title: "Image Created",
      //   description: response.data.record.summary || `Generated ${response.data.images?.length || 0} images`,
      //   timestamp: response.data.record.timestamp,
      //   source: "ai-studio"
      // };
      // await pushNotification(activity);
      
      return response.data.images;
    },
    [token]
  );

  const generatePrompt = useCallback<AppDataContextValue["generatePrompt"]>(
    async (payload) => {
      const response = await api.generatePrompt(token ?? null, payload);
      if (!response.ok) {
        // Check if it's a quota error - quota alert already shown by api.ts
        if (response.status === 429 || response.message?.includes('Token limit reached') || response.message?.includes('quota')) {
          // Quota error - alert already shown, don't show additional alert
          return null;
        }
        // Show error message to user
        Alert.alert("Prompt Generator", response.message ?? "Hmm... I didn't catch that. Mind sending it one more time?");
        return null;
      }
      // Extract user's subject from purpose string
      // Format: "Return only the final [type] prompt for [subject]. Do not explain..."
      let userSubject = payload.purpose;
      const forIndex = payload.purpose.indexOf(" for ");
      if (forIndex !== -1) {
        const afterFor = payload.purpose.substring(forIndex + 5); // +5 to skip " for "
        const dotIndex = afterFor.indexOf(".");
        if (dotIndex !== -1) {
          userSubject = afterFor.substring(0, dotIndex).trim();
        } else {
          userSubject = afterFor.trim();
        }
      }
      
      // History logging handled by AIScreen via appendToolHistory to avoid duplicates
      
      // Create activity for prompt generation (notification disabled - user requested to stop AI Assistant notifications)
      // const activity: Activity = {
      //   id: record.id,
      //   type: "AI",
      //   title: "Prompt Created",
      //   description: `Prompt generated for "${userSubject}"`,
      //   timestamp: record.timestamp,
      //   source: "ai-studio"
      // };
      // await pushNotification(activity);
      
      return response.data.prompt;
    },
    []
  );

  const generateAutomationPlaybook = useCallback<AppDataContextValue["generateAutomationPlaybook"]>(
    async (payload) => {
      const response = await api.generateAutomationPlaybook(token ?? null, payload);
      if (!response.ok) {
        // Don't show alerts for rate limit/quota errors - they're already shown in api.ts
        const errorMessage = response.message ?? '';
        const isRateLimitError = errorMessage.includes('daily limit') || 
                                 errorMessage.includes("You've reached your daily limit") ||
                                 errorMessage.includes('Quota exceeded') ||
                                 errorMessage.includes('Token limit');
        if (!isRateLimitError && __DEV__) {
          Alert.alert("Automation Insight Center", response.message ?? "Unable to build playbook");
        }
        return null;
      }
      
      // Add to tool history using appendToolHistory to ensure proper handling
      // This ensures it shows in Tools page history and Recent Activity
      if (response.data.record) {
        await appendToolHistory(response.data.record);
      }
      
      return response.data.playbook;
    },
    [token]
  );

  const requestAutomationSuggestions = useCallback<AppDataContextValue["requestAutomationSuggestions"]>(
    async (area) => {
      const response = await api.automationSuggestions(token ?? null, area);
      if (!response.ok) {
        // Don't show alerts for rate limit/quota errors - they're already shown in api.ts
        const errorMessage = response.message ?? '';
        const isRateLimitError = errorMessage.includes('daily limit') || 
                                 errorMessage.includes("You've reached your daily limit") ||
                                 errorMessage.includes('Quota exceeded') ||
                                 errorMessage.includes('Token limit');
        if (!isRateLimitError) {
          Alert.alert("Automation Assistant", response.message ?? "Hmm... I didn't catch that. Mind sending it one more time?");
        }
        return [];
      }
      return response.data.suggestions;
    },
    [token]
  );

  const runDomainCheck = useCallback<AppDataContextValue["runDomainCheck"]>(
    async (domain) => {
      const response = await api.domainCheck(token ?? null, domain);
      if (!response.ok) {
          Alert.alert("Domain Checker", response.message ?? "Unable to check domain");
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return response.data.status;
    },
    [token, addToolHistoryRecord]
  );

  const runWhoisLookup = useCallback<AppDataContextValue["runWhoisLookup"]>(
    async (domain) => {
      const response = await api.whoisLookup(token ?? null, domain);
      if (!response.ok) {
          Alert.alert("WHOIS Lookup", response.message ?? "Unable to perform WHOIS lookup");
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return {
        domain: response.data.domain,
        whois: response.data.whois,
        raw: response.data.raw
      };
    },
    [token, addToolHistoryRecord]
  );

  const createQrCode = useCallback<AppDataContextValue["createQrCode"]>(
    async (payload) => {
      const response = await api.createQrCode(token ?? null, payload);
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("QR Generator", response.message ?? "Unable to generate QR code");
        }
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return response.data.qrData;
    },
    [token, addToolHistoryRecord]
  );

  const generateSeoPreview = useCallback<AppDataContextValue["generateSeoPreview"]>(
    async (payload) => {
      const response = await api.seoPreview(token ?? null, payload);
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("SEO Preview", response.message ?? "Unable to generate preview");
        }
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return response.data.preview;
    },
    [token, addToolHistoryRecord]
  );

  const generateBusinessNames = useCallback<AppDataContextValue["generateBusinessNames"]>(
    async (keywords) => {
      const response = await api.businessNames(token ?? null, keywords);
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("Business Name Generator", response.message ?? "Unable to generate names");
        }
        return [];
      }
      addToolHistoryRecord(response.data.record);
      return response.data.names;
    },
    [token, addToolHistoryRecord]
  );

  const generateColorPalette = useCallback<AppDataContextValue["generateColorPalette"]>(
    async (baseColor) => {
      const response = await api.colorPalette(token ?? null, baseColor);
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("Smart Color Mixer", response.message ?? "Unable to generate palette");
        }
        return [];
      }
      addToolHistoryRecord(response.data.record);
      return response.data.palette;
    },
    [token, addToolHistoryRecord]
  );

  const shortenUrl = useCallback<AppDataContextValue["shortenUrl"]>(
    async (payload) => {
      const response = await api.shortenUrl(token ?? null, payload);
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("URL Shortener", response.message ?? "Unable to shorten URL");
        }
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return response.data.result;
    },
    [token, addToolHistoryRecord]
  );

  const generateUtmUrl = useCallback<AppDataContextValue["generateUtmUrl"]>(
    async (payload) => {
      const response = await api.generateUtmUrl(token ?? null, payload);
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("UTM Generator", response.message ?? "Unable to generate UTM URL");
        }
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return response.data.url;
    },
    [token, addToolHistoryRecord]
  );

  const runSpeedTest = useCallback<AppDataContextValue["runSpeedTest"]>(
    async (url) => {
      const response = await api.speedTest(token ?? null, { url });
      if (!response.ok) {
        if (__DEV__) {
          Alert.alert("Speed Test", response.message ?? "Unable to analyze site");
        }
        return null;
      }
      addToolHistoryRecord(response.data.record);
      return response.data.metrics;
    },
    [token, addToolHistoryRecord]
  );

  const loadToolHistory = useCallback(async () => {
    const userToolHistoryKey = getUserToolHistoryStorageKey(user?.email);
    const localToolHistory = await getItem<ToolHistoryItem[]>(userToolHistoryKey) ?? [];
    
    const userToolHistoryTotalKey = getUserToolHistoryTotalKey(user?.email);
    const storedTotal = await getItem<number>(userToolHistoryTotalKey);
    
    let mergedHistory = localToolHistory;

    const response = await api.fetchToolHistory(token ?? null, {
      userId: user?.id ?? null,
      includeGuests: !user?.id
    });

    if (response.ok && response.data?.history) {
      const serverHistory = response.data.history;
      const localIds = new Set(localToolHistory.map(h => h.id));
      const serverIds = new Set(serverHistory.map(h => h.id));

      const newServerEntries = serverHistory.filter(h => !localIds.has(h.id));
      const missingLocalEntries = localToolHistory.filter(h => !serverIds.has(h.id));

      mergedHistory = [...missingLocalEntries, ...serverHistory];
      mergedHistory.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      mergedHistory = mergedHistory.slice(0, TOOL_HISTORY_LIMIT);

      setToolHistory(mergedHistory);
      await saveItem(userToolHistoryKey, mergedHistory);
      
      const nextTotal = storedTotal ?? mergedHistory.length;
      toolHistoryTotalRef.current = nextTotal;
      setToolHistoryTotal(nextTotal);
      if (storedTotal === null || storedTotal === undefined) {
        await saveItem(userToolHistoryTotalKey, String(nextTotal));
      }
      return;
    }

      setToolHistory(localToolHistory);
    const fallbackTotal = storedTotal ?? localToolHistory.length;
    toolHistoryTotalRef.current = fallbackTotal;
    setToolHistoryTotal(fallbackTotal);
    if (storedTotal === null || storedTotal === undefined) {
      await saveItem(userToolHistoryTotalKey, String(fallbackTotal));
    }
  }, [token, user?.email, user?.id]);

  const loadProjectHistory = useCallback(async () => {
    // Load ALL project history from storage
    // DO NOT filter out hiddenFromHistory entries - they're needed for Projects page tabs
    // hiddenFromHistory only affects Recent Activity display, not Projects page tabs
    const allStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
    
    // Try to sync with backend
    const response = await api.fetchProjectHistory(token ?? null, { limit: 500 });
    
    // CRITICAL: If server returns empty history, clear local storage to sync with database reset
    if (response.ok && response.data?.history && response.data.history.length === 0 && allStoredHistory.length > 0) {
      if (__DEV__) {
      console.log("[loadProjectHistory] Server returned empty history - clearing local storage to sync with database reset");
      }
      await saveItem(StorageKeys.PROJECT_HISTORY, []);
      const userId = user?.id;
      if (userId) {
        setProjectHistory([]);
      } else {
        setProjectHistory([]);
      }
      return;
    }
    
    if (response.ok && response.data?.history) {
      const serverHistory = response.data.history;
      const localIds = new Set(allStoredHistory.map(h => h.id));
      const serverIds = new Set(serverHistory.map(h => h.id));
      
      // Merge strategy: compare timestamps to use the newer version for cross-device sync
      // This ensures entries created by admin on iOS show up on Android
      const localEntriesMap = new Map(allStoredHistory.map(h => [h.id, h]));
      const serverEntriesMap = new Map(serverHistory.map(h => [h.id, h]));
      
      // CRITICAL: Load permanently hidden entry IDs from storage (set by clearCache)
      // These entries should ALWAYS be hidden, regardless of server sync
      const permanentlyHiddenIdsArray = await getItem<string[]>(StorageKeys.HIDDEN_PROJECT_HISTORY_IDS) ?? [];
      const permanentlyHiddenIds = new Set(permanentlyHiddenIdsArray);
      
      // CRITICAL: Create a map of hidden entries from BOTH initial load AND current state
      // This ensures we preserve hidden flags even if storage was updated between initial load and merge
      const hiddenEntriesMap = new Map<string, boolean>();
      
      // First, add permanently hidden IDs (from clearCache) - these should ALWAYS be hidden
      permanentlyHiddenIds.forEach(id => {
        hiddenEntriesMap.set(id, true);
      });
      
      // Then, add hidden flags from initial storage load
      allStoredHistory.forEach(entry => {
        if (entry.hiddenFromHistory) {
          hiddenEntriesMap.set(entry.id, true);
        }
      });
      
      // Also check current state (projectHistory) for hidden flags - this catches entries that were just marked as hidden
      projectHistory.forEach(entry => {
        if (entry.hiddenFromHistory) {
          hiddenEntriesMap.set(entry.id, true);
        }
      });
      
      // Reload current storage as a final check to ensure we have the absolute latest hidden flags
      const currentStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
      currentStoredHistory.forEach(entry => {
        if (entry.hiddenFromHistory) {
          hiddenEntriesMap.set(entry.id, true);
        }
      });
      
      // Update localEntriesMap with current storage to ensure we have latest data
      currentStoredHistory.forEach(entry => {
        localEntriesMap.set(entry.id, entry);
      });
      
      // Combine: use newer version based on timestamp for cross-device sync
      // CRITICAL: Preserve hiddenFromHistory flags from local entries even when using server version
      const mergedHistory = [];
      const allIds = new Set([...localIds, ...serverIds]);
      for (const id of allIds) {
        const localEntry = localEntriesMap.get(id);
        const serverEntry = serverEntriesMap.get(id);
        
        if (localEntry && serverEntry) {
          // Both exist: use the one with newer timestamp
          const localTime = new Date(localEntry.timestamp).getTime();
          const serverTime = new Date(serverEntry.timestamp).getTime();
          const useServer = serverTime > localTime;
          const entryToUse = useServer ? serverEntry : localEntry;
          
          // CRITICAL: Preserve hiddenFromHistory flag if this entry was marked as hidden
          // Check hiddenEntriesMap which includes flags from storage, state, and current storage
          // Also check serverEntry.hiddenFromHistory (from Device A's cache clear)
          const isHidden = serverEntry.hiddenFromHistory || 
                          localEntry.hiddenFromHistory || 
                          hiddenEntriesMap.has(id);
          
          if (isHidden) {
            mergedHistory.push({ ...entryToUse, hiddenFromHistory: true });
          } else {
            mergedHistory.push(entryToUse);
          }
        } else if (localEntry) {
          // Only local exists: use local (preserves hiddenFromHistory)
          mergedHistory.push(localEntry);
        } else if (serverEntry) {
          // Only server exists: use server (important for cross-device sync)
          // But preserve hiddenFromHistory if this entry was previously hidden
          // Check serverEntry.hiddenFromHistory (from Device A's cache clear) and local hiddenEntriesMap
          const isHidden = serverEntry.hiddenFromHistory || hiddenEntriesMap.has(id);
          if (isHidden) {
            mergedHistory.push({ ...serverEntry, hiddenFromHistory: true });
          } else {
            mergedHistory.push(serverEntry);
          }
        }
      }
      
      mergedHistory.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      // Save merged history to local storage
      await saveItem(StorageKeys.PROJECT_HISTORY, mergedHistory);
      
      // Filter by userId only - keep ALL entries (including hidden ones) for Projects page tabs
      const userId = user?.id;
      if (userId) {
        const filteredHistory = mergedHistory.filter(
          (item) => !item.userId || item.userId === userId
        );
        setProjectHistory(filteredHistory);
      } else {
        const filteredHistory = mergedHistory.filter(
          (item) => !item.userId
        );
        setProjectHistory(filteredHistory);
      }
      return;
    }
    
    // Fallback to local storage if backend fetch fails
    const userId = user?.id;
    if (userId) {
      const filteredHistory = allStoredHistory.filter(
        (item) => !item.userId || item.userId === userId
      );
      setProjectHistory(filteredHistory);
    } else {
      const filteredHistory = allStoredHistory.filter(
        (item) => !item.userId
      );
      setProjectHistory(filteredHistory);
    }
  }, [user?.id, token]);

  const pushNotification = useCallback<AppDataContextValue["pushNotification"]>(
    async (activity) => {
      // Ensure read property defaults to false if not specified and include userId
      // If activity.userId is explicitly provided (even if undefined), preserve it
      // If activity.userEmail is provided, preserve the userId as-is (don't override with current user's ID)
      // Otherwise, use current user's ID
      const targetUserId = activity.userEmail 
        ? activity.userId // Preserve userId when userEmail is set (for admin-created notifications)
        : (activity.userId !== undefined ? activity.userId : user?.id); // Use provided userId or current user's ID
      const notificationWithRead = {
        ...activity,
        read: activity.read ?? false,
        userId: targetUserId
      };
      
      // CRITICAL: Load ALL notifications from storage first (not just current user's filtered ones)
      // This ensures we preserve all existing notifications when adding a new one
      const allStoredNotifications = await getItem<Activity[]>(StorageKeys.NOTIFICATIONS) ?? [];
      
      // Check if notification with same ID already exists - if so, update it instead of adding duplicate
      const existingIndex = allStoredNotifications.findIndex((n) => n.id === notificationWithRead.id);
      let updatedNotifications: Activity[];
      
      if (existingIndex >= 0) {
        // Update existing notification
        updatedNotifications = [...allStoredNotifications];
        updatedNotifications[existingIndex] = notificationWithRead;
      } else {
        // Add new notification to the beginning (preserving all existing ones)
        updatedNotifications = [notificationWithRead, ...allStoredNotifications];
      }
      
      // CRITICAL: Save ALL notifications back to storage (preserving all users' notifications)
      // This ensures old notifications are never lost
      await saveItem(StorageKeys.NOTIFICATIONS, updatedNotifications);
      
      // Sync notification to backend for cross-device sync (fire-and-forget)
      api.createActivity(token ?? null, notificationWithRead).catch((error: any) => {
        if (__DEV__) {
          console.warn("[pushNotification] Failed to sync notification to backend:", error?.message || "Unknown error");
        }
      });
      
      // Update state with filtered notifications for current user
      // Always update state even if refresh is in progress - user should see new notifications immediately
      // Also match by email if userId is not set
      // CRITICAL: Only update state if we're the target user (admin creating notification for another user shouldn't update our state)
      const currentUserId = user?.id;
      const currentUserEmail = user?.email?.toLowerCase();
      
      // Only update state if this notification is for the current logged-in user
      const isForCurrentUser = 
        (targetUserId && targetUserId === currentUserId) ||
        (activity.userEmail && currentUserEmail && activity.userEmail.toLowerCase() === currentUserEmail) ||
        (!targetUserId && !activity.userEmail && currentUserId);
      
      // Always update state if notification is for current user (change detection prevents unnecessary re-renders)
      if (isForCurrentUser && currentUserId) {
        const filteredNotifications = updatedNotifications.filter((n) => {
          // Match by userId first (if notification has userId and it matches)
          if (n.userId && n.userId === currentUserId) return true;
          // Match by email if userId is undefined/null and userEmail matches current user's email
          if (!n.userId && n.userEmail && currentUserEmail && n.userEmail.toLowerCase() === currentUserEmail) return true;
          // Match notifications without userId and without userEmail (general notifications)
          if (!n.userId && !n.userEmail) return true;
          return false;
        });
        // Only update if the list actually changed (prevent unnecessary re-renders)
        const currentNotifications = notifications;
        const hasChanged = filteredNotifications.length !== currentNotifications.length ||
          filteredNotifications.some((n, i) => n.id !== currentNotifications[i]?.id);
        if (hasChanged) {
          setNotifications(filteredNotifications);
        }
      } else if (!currentUserId) {
        const filteredNotifications = updatedNotifications.filter((n) => 
          !n.userId && (!n.userEmail || !currentUserEmail || n.userEmail.toLowerCase() !== currentUserEmail)
        );
        // Only update if the list actually changed
        const currentNotifications = notifications;
        const hasChanged = filteredNotifications.length !== currentNotifications.length ||
          filteredNotifications.some((n, i) => n.id !== currentNotifications[i]?.id);
        if (hasChanged) {
          setNotifications(filteredNotifications);
        }
      }
      // If admin is creating notification for another user, don't update our state
    },
    [user?.id, user?.email, token, notifications]
  );

  // Helper function to calculate unread notification count for badge
  // Uses the same filtering logic as the in-app badge display
  const calculateUnreadBadgeCount = useCallback((notifications: Activity[]): number => {
    return notifications.filter((n) => {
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
      
      // Exclude "Ticket Closed by Admin" and "Ticket Closed by User"
      const isTicketClosedByAdmin = n.title === "Ticket Closed by Admin";
      const isTicketClosedByUser = n.title === "Ticket Closed by User";
      
      if (isUserAction || isTicketClosedByAdmin || isTicketClosedByUser) return false;
      
      // If source is "projects", only allow admin actions (Progress Update, Project Completed)
      if (n.source === "projects") {
        return n.title === "Progress Update" || n.title === "Project Completed";
      }
      
      // All other notifications with different sources are allowed
      return true;
    }).length;
  }, []);

  // Helper function to sync badge count to device
  const syncBadgeCount = useCallback(async (notificationsToCount: Activity[]) => {
    try {
      // Filter notifications for current user first
      const currentUserId = user?.id;
      const currentUserEmail = user?.email?.toLowerCase();
      const userNotifications = currentUserId
        ? notificationsToCount.filter((n) => {
            // Match by userId first (if notification has userId and it matches)
            if (n.userId && n.userId === currentUserId) return true;
            // Match by email if userId is undefined/null and userEmail matches current user's email
            if (!n.userId && n.userEmail && currentUserEmail && n.userEmail.toLowerCase() === currentUserEmail) return true;
            // Match notifications without userId and without userEmail (general notifications)
            if (!n.userId && !n.userEmail) return true;
            return false;
          })
        : notificationsToCount.filter((n) => 
            !n.userId && (!n.userEmail || !currentUserEmail || n.userEmail.toLowerCase() !== currentUserEmail)
          );
      
      // Calculate unread count using the same logic as in-app badge
      const unreadCount = calculateUnreadBadgeCount(userNotifications);
      
      // Update device badge count
      await Notifications.setBadgeCountAsync(unreadCount);
      
      if (__DEV__) {
        console.log(`[Badge] Updated device badge count to ${unreadCount}`);
      }
    } catch (error) {
      if (__DEV__) {
        console.warn("[Badge] Failed to update badge count:", error);
      }
    }
  }, [user?.id, user?.email, calculateUnreadBadgeCount]);

  const markNotificationAsRead = useCallback<AppDataContextValue["markNotificationAsRead"]>(
    async (notificationId: string) => {
      // Sync read state to backend so it persists across cache clears
      if (token) {
        api.markNotificationsRead([notificationId], token).catch((err) => {
          if (__DEV__) {
            console.warn("[markNotificationAsRead] Failed to sync read state:", err);
          }
        });
      }
      // CRITICAL: Load ALL notifications from storage, not just filtered ones
      // This prevents wiping other users' notifications or other notifications for the same user
      const allStoredNotifications = await getItem<Activity[]>(StorageKeys.NOTIFICATIONS) ?? [];
      
      // Update the specific notification in the full list
      const updatedAllNotifications = allStoredNotifications.map((notification) =>
        notification.id === notificationId
          ? { ...notification, read: true }
          : notification
      );
      
      // Save ALL notifications back to storage (preserving all users' notifications)
      await saveItem(StorageKeys.NOTIFICATIONS, updatedAllNotifications);
      
      // Update state with filtered notifications for current user
      const currentUserId = user?.id;
      const currentUserEmail = user?.email?.toLowerCase();
      if (currentUserId) {
        const filteredNotifications = updatedAllNotifications.filter((n) => {
          // Match by userId first (if notification has userId and it matches)
          if (n.userId && n.userId === currentUserId) return true;
          // Match by email if userId is undefined/null and userEmail matches current user's email
          if (!n.userId && n.userEmail && currentUserEmail && n.userEmail.toLowerCase() === currentUserEmail) return true;
          // Match notifications without userId and without userEmail (general notifications)
          if (!n.userId && !n.userEmail) return true;
          return false;
        });
        setNotifications(filteredNotifications);
        
        // Sync badge count to device after marking as read
        await syncBadgeCount(updatedAllNotifications);
      } else {
        const filteredNotifications = updatedAllNotifications.filter((n) => 
          !n.userId && (!n.userEmail || !currentUserEmail || n.userEmail.toLowerCase() !== currentUserEmail)
        );
        setNotifications(filteredNotifications);
        
        // Sync badge count to device after marking as read
        await syncBadgeCount(updatedAllNotifications);
      }
    },
    [user?.id, user?.email, syncBadgeCount]
  );

  const clearCache = useCallback(async () => {
    if (__DEV__) {
      console.log("🗑️ clearCache called - starting cache clear process");
    }
    // Mark cache as cleared FIRST to prevent hydration from loading old data
    setCacheCleared(true);
    cacheClearedRef.current = true;
    
    // CRITICAL: Clear history sections (Recent Activity, Activity box, Tools history, Projects history)
    // PRESERVE project data (tickets, files, invoices) and notifications
    if (__DEV__) {
      console.log("🗑️ Clearing history sections - preserving project data and notifications");
    }
    
    // Clear AI chat messages (affects Recent Activity)
    setAiChatMessages([]);
    // Reset chat session ID to start fresh
    setCurrentChatSessionId(null);
    
    // Clear tool history (affects Recent Activity and Tools page history)
    // Reset tool history total to 0 FIRST (synchronously) before clearing history
    // This ensures activity count updates immediately
    toolHistoryTotalRef.current = 0;
    setToolHistoryTotal(0);
    
    // Get user-specific storage keys (needed later in the function)
    const userToolHistoryTotalKey = getUserToolHistoryTotalKey(user?.email);
    
    // Don't access storage if logout is in progress
    if (!getLoggingOut() && user?.id) {
      safeAsyncStorageRemoveItem(userToolHistoryTotalKey).catch(() => undefined);
    }
    
    // Now clear tool history (this will trigger allActivities recalculation)
    setToolHistory([]);
    
    // Remember when cache was cleared to filter old profile updates from activity
    const clearedAt = new Date().toISOString();
    profileClearCutoffRef.current = clearedAt;
    saveItem(StorageKeys.PROFILE_CLEAR_CUTOFF, clearedAt).catch(() => undefined);

    // Clear read notifications only; keep unread (user request)
    // Only delete notifications where read === true, keep all others (unread or read === undefined/false)
    const allStoredNotifications = await getItem<Activity[]>(StorageKeys.NOTIFICATIONS) ?? [];
    
    // Track IDs of deleted read notifications to prevent them from being restored from server
    const deletedNotificationIds = new Set<string>();
    
    const unreadNotifications = allStoredNotifications
      .map((n) => {
        if (n.type === "Profile" && new Date(n.timestamp).getTime() <= new Date(clearedAt).getTime()) {
          return { ...n, hiddenFromHistory: true };
        }
        return n;
      })
      .filter((n) => {
        // Track deleted read notifications
        if (n.read === true) {
          deletedNotificationIds.add(n.id);
          return false; // Remove read notifications
        }
        return true; // Keep unread notifications
      });
    
    // Save the list of deleted notification IDs to prevent server from restoring them
    const existingDeletedIds = await getItem<Set<string>>(StorageKeys.DELETED_NOTIFICATION_IDS) ?? new Set<string>();
    const updatedDeletedIds = new Set([...existingDeletedIds, ...deletedNotificationIds]);
    await saveItem(StorageKeys.DELETED_NOTIFICATION_IDS, Array.from(updatedDeletedIds)); // Store as array for JSON compatibility
    
    await saveItem(StorageKeys.NOTIFICATIONS, unreadNotifications);
    {
      const currentUserId = user?.id;
      const currentUserEmail = user?.email?.toLowerCase();
      if (currentUserId) {
        const filteredNotifications = unreadNotifications.filter((n) => {
          if (n.userId && n.userId === currentUserId) return true;
          if (!n.userId && n.userEmail && currentUserEmail && n.userEmail.toLowerCase() === currentUserEmail) return true;
          if (!n.userId && !n.userEmail) return true;
          return false;
        });
        setNotifications(filteredNotifications);
      } else {
        const filteredNotifications = unreadNotifications.filter((n) => 
          !n.userId && (!n.userEmail || !currentUserEmail || n.userEmail.toLowerCase() !== currentUserEmail)
        );
        setNotifications(filteredNotifications);
      }
    }
    
    // Filter project history to hide Sent Files, Sent Invoices, and Tickets from Recent Activity
    // Keep Received Files, Received Invoices, and Projects (pending/In Progress)
    // IMPORTANT: Load project history from storage first (state might be empty)
    const storedProjectHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
    const currentProjectHistory = projectHistory.length > 0 ? projectHistory : storedProjectHistory;
    
    // Filter by userId if user is logged in
    const userId = user?.id;
    const userProjectHistory = userId 
      ? currentProjectHistory.filter((item) => !item.userId || item.userId === userId)
      : currentProjectHistory.filter((item) => !item.userId);
    
    // Load service assignments to check project status
    const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
    const userAssignments = assignments.filter((a) => a.email?.toLowerCase() === user?.email?.toLowerCase());
    const inProgressProjectIds = new Set(
      userAssignments
        .filter((a) => (a.progress || 0) < 100)
        .map((a) => a.projectId)
    );
    
    // Load project requests to check pending projects
    const projectRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
    const pendingProjectIds = new Set(
      projectRequests
        .filter((r) => r.status === "pending" && r.userId === user?.id)
        .map((r) => r.projectId || r.id)
    );
    
    // Find all resolved ticket IDs (tickets that have been closed)
    // Build a map of resolved ticket base IDs
    const resolvedTicketBaseIds = new Set<string>();
    
    // First, build a map of ticket submissions to identify which tickets belong to the user
    const userTicketSubmissions = new Set<string>();
    userProjectHistory.forEach((item) => {
      if (item.action === "Ticket Submitted") {
        const baseTicketId = item.id
          .split("-reply-")[0]
          .split("-admin-")[0]
          .split("-file-")[0]
          .split("-user-")[0]
          .split("-close-")[0]
          .trim();
        if (baseTicketId && baseTicketId.length > 0) {
          userTicketSubmissions.add(baseTicketId);
        }
      }
    });
    
    // Check for explicit closure entries in user's history
    userProjectHistory.forEach((item) => {
      if (item.action === "Ticket Closed by User" || item.action === "Ticket Closed by Admin") {
        const ticketId = item.input?.ticketId || item.id;
        if (ticketId && typeof ticketId === 'string' && ticketId.trim().length > 0) {
          // Normalize ticket ID by removing suffixes
          const baseTicketId = String(ticketId)
            .split("-reply-")[0]
            .split("-admin-")[0]
            .split("-file-")[0]
            .split("-user-")[0]
            .split("-close-")[0]
            .trim();
          if (baseTicketId && baseTicketId.length > 0) {
            resolvedTicketBaseIds.add(baseTicketId);
          }
        }
      }
    });
    
    // Also check ALL project history (not just user's) for admin closures
    // This ensures we catch tickets closed by admin even if the closure entry hasn't been synced to user's filtered history yet
    currentProjectHistory.forEach((item) => {
      if (item.action === "Ticket Closed by Admin") {
        const ticketId = item.input?.ticketId || item.id;
        if (ticketId && typeof ticketId === 'string' && ticketId.trim().length > 0) {
          // Normalize ticket ID by removing suffixes
          const baseTicketId = String(ticketId)
            .split("-reply-")[0]
            .split("-admin-")[0]
            .split("-file-")[0]
            .split("-user-")[0]
            .split("-close-")[0]
            .trim();
          if (baseTicketId && baseTicketId.length > 0) {
            // Check if this ticket belongs to the current user
            // Either the closure entry has the user's userId, OR the ticket was submitted by this user
            const belongsToUser = (!item.userId || item.userId === userId) || userTicketSubmissions.has(baseTicketId);
            if (belongsToUser) {
              resolvedTicketBaseIds.add(baseTicketId);
            }
          }
        }
      }
    });
    
    
    // Helper function to get base ticket ID from an item (only for ticket actions)
    const getBaseTicketId = (item: ProjectHistoryItem): string | null => {
      // Only process ticket-related actions
      if (item.action === "Ticket Submitted") {
        // For Ticket Submitted, the ID is the ticket ID
        const baseId = item.id
          .split("-reply-")[0]
          .split("-admin-")[0]
          .split("-file-")[0]
          .split("-user-")[0]
          .split("-close-")[0]
          .trim();
        return baseId || null;
      } else if (item.action === "Ticket Reply from User" || item.action === "Ticket Reply from Admin") {
        const ticketId = item.input?.ticketId;
        if (ticketId) {
          const baseId = String(ticketId)
            .split("-reply-")[0]
            .split("-admin-")[0]
            .split("-file-")[0]
            .split("-user-")[0]
            .split("-close-")[0]
            .trim();
          return baseId || null;
        }
      }
      return null;
    };
    
    // Track IDs of entries that should be permanently hidden
    const hiddenHistoryIds = new Set<string>();
    
    // Update project history to mark entries as hiddenFromHistory
    const updatedProjectHistory = userProjectHistory.map((item) => {
      // ONLY hide Sent Files - exact action match "File Uploaded" (NOT "File Uploaded by Admin")
      // Explicitly check that it's NOT an admin action
      if (item.action === "File Uploaded" && !item.action.includes("by Admin")) {
        hiddenHistoryIds.add(item.id);
        return { ...item, hiddenFromHistory: true };
      }
      
      // ONLY hide Sent Invoices - exact action match "Invoice/Receipt Uploaded" (NOT "Invoice Uploaded by Admin")
      // Explicitly check that it's NOT an admin action
      if (item.action === "Invoice/Receipt Uploaded" && !item.action.includes("by Admin")) {
        hiddenHistoryIds.add(item.id);
        return { ...item, hiddenFromHistory: true };
      }
      
      // Explicitly keep Received Files and Invoices - do NOT hide these (check FIRST before other logic)
      // Also explicitly clear any previous hiddenFromHistory flag
      if (item.action === "File Uploaded by Admin" || item.action === "Invoice Uploaded by Admin") {
        // Keep these visible - explicitly clear hiddenFromHistory flag
        const { hiddenFromHistory, ...rest } = item;
        return rest;
      }
      
      // Hide Resolved Tickets only (keep Open Tickets)
      // Only check if this is EXACTLY a ticket-related action (not file/invoice actions)
      if (item.action === "Ticket Submitted" || item.action === "Ticket Reply from User" || item.action === "Ticket Reply from Admin") {
        const baseTicketId = getBaseTicketId(item);
        // Only hide if we have a valid ticket ID AND it's in the resolved set
        // Be very strict - only hide if baseTicketId exists, is not empty, and is in the resolved set
        if (baseTicketId && typeof baseTicketId === 'string' && baseTicketId.trim().length > 0 && resolvedTicketBaseIds.has(baseTicketId)) {
          // This ticket has been closed/resolved, hide it
          hiddenHistoryIds.add(item.id);
          return { ...item, hiddenFromHistory: true };
        }
        // Explicitly clear hiddenFromHistory for open tickets
        const { hiddenFromHistory, ...rest } = item;
        return rest;
      }
      
      if (item.action === "Ticket Closed by User" || item.action === "Ticket Closed by Admin") {
        hiddenHistoryIds.add(item.id);
        return { ...item, hiddenFromHistory: true };
      }
      
      // Keep Project Request Submitted if it's pending or In Progress
      if (item.action === "Project Request Submitted") {
        const isPending = pendingProjectIds.has(item.projectId || item.id);
        const isInProgress = inProgressProjectIds.has(item.projectId || item.id);
        if (!isPending && !isInProgress) {
          hiddenHistoryIds.add(item.id);
          return { ...item, hiddenFromHistory: true };
        }
      }
      
      // Keep Agent Request Submitted if it's pending
      if (item.action === "Agent Request Submitted") {
        // Agent requests don't have project status, so keep them if they're recent (within last 30 days)
        const itemDate = new Date(item.timestamp);
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        if (itemDate < thirtyDaysAgo) {
          hiddenHistoryIds.add(item.id);
          return { ...item, hiddenFromHistory: true };
        }
      }
      
      // Keep all other entries (Received Files, Received Invoices, etc.)
      // Explicitly clear hiddenFromHistory flag to ensure visibility
      const { hiddenFromHistory, ...rest } = item;
      return rest;
    });
    
    // Save updated project history
    // Merge updated user history back into full stored history
    const allStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
    const updatedHistoryMap = new Map<string, ProjectHistoryItem>();
    
    // Add all existing items to map
    allStoredHistory.forEach((item) => {
      updatedHistoryMap.set(item.id, item);
    });
    
    // Update with filtered user history
    updatedProjectHistory.forEach((item) => {
      updatedHistoryMap.set(item.id, item);
    });
    
    const finalUpdatedHistory = Array.from(updatedHistoryMap.values());
    
    // Save the list of hidden entry IDs to prevent them from being restored from server
    const existingHiddenIds = await getItem<string[]>(StorageKeys.HIDDEN_PROJECT_HISTORY_IDS) ?? [];
    const updatedHiddenIds = new Set([...existingHiddenIds, ...Array.from(hiddenHistoryIds)]);
    await saveItem(StorageKeys.HIDDEN_PROJECT_HISTORY_IDS, Array.from(updatedHiddenIds)); // Store as array for JSON compatibility
    
    // Save to storage first
    await saveItem(StorageKeys.PROJECT_HISTORY, finalUpdatedHistory);
    
    // Sync hidden flags to backend (non-blocking, but important for cross-device sync)
    if (token && hiddenHistoryIds.size > 0) {
      if (__DEV__) {
        console.log(`🔄 Syncing ${hiddenHistoryIds.size} hidden entries to backend for cross-device sync...`);
      }
      
      // Update each hidden entry in backend (non-blocking, don't await)
      const syncPromises = Array.from(hiddenHistoryIds).map(async (entryId) => {
        // Find the entry in the updated history
        const entry = finalUpdatedHistory.find(e => e.id === entryId);
        if (entry) {
          try {
            // Update backend with hiddenFromHistory: true
            const result = await api.saveProjectHistoryEntry(token, {
              ...entry,
              hiddenFromHistory: true
            });
            if (__DEV__ && result.ok) {
              console.log(`✅ Synced hidden flag for entry: ${entryId} (${entry.action})`);
            } else if (__DEV__ && !result.ok) {
              console.warn(`⚠️ Failed to sync hidden flag for entry: ${entryId}`);
            }
          } catch (error) {
            // Non-blocking: log error but don't fail the cache clear
            if (__DEV__) {
              console.warn(`⚠️ Error syncing hidden flag for entry ${entryId}:`, error);
            }
          }
        }
      });
      
      // Don't await - let it sync in background, but log completion
      Promise.all(syncPromises).then(() => {
        if (__DEV__) {
          console.log(`✅ Finished syncing ${hiddenHistoryIds.size} hidden entries to backend`);
        }
      }).catch((error) => {
        if (__DEV__) {
          console.warn("⚠️ Some entries failed to sync to backend:", error);
        }
      });
    }
    
    // Update state with filtered user history (this will trigger allActivities recalculation)
    // Use a function to ensure we're setting the exact filtered data
    setProjectHistory(() => {
      // Return a new array reference to force React to detect the change
      return [...updatedProjectHistory];
    });
    
    if (__DEV__) {
      console.log("🗑️ Project history filtered - Sent Files, Sent Invoices, and Resolved Tickets hidden from Recent Activity");
      console.log("✅ Profile updates filtered - only last update kept");
    }
    
    // DO NOT clear notifications - needed for Projects page and Profile page In-App Notifications
    
    // Get user-specific chat and tool history storage keys
    // Note: userToolHistoryTotalKey is already declared above when resetting the total
    const userChatKey = getUserChatStorageKey(user?.email);
    const userToolHistoryKey = getUserToolHistoryStorageKey(user?.email);
    const userCreatorContentKey = getUserCreatorContentStateKey(user?.email);
    const userCreatorHistoryKey = getUserCreatorHistoryKey(user?.email);
    const userAutomationStateKey = getUserAutomationStateKey(user?.email);
    const userToolsUIKey = getUserToolsUIStateKey(user?.email);
    const userProfileUIKey = getUserProfileUIStateKey(user?.email);
    const userProjectsUIKey = getUserProjectsUIStateKey(user?.email);
    const userAdminUIKey = getUserAdminUIStateKey(user?.email);
    const userHomeUIKey = getUserHomeUIStateKey(user?.email);
    
    // Remove from storage - only clear Tools history and AI chat (user-specific)
    // DO NOT touch PROJECT_HISTORY - tickets, files, invoices must remain
    // Check if logout is in progress - don't access native modules if so
    if (getLoggingOut()) {
      if (__DEV__) {
        console.warn('Skipping cache clear - logout in progress');
      }
      return;
    }
    
    // Use AsyncStorage directly to ensure removal
    // Wrap all operations in try-catch to handle native module cleanup
    try {
      // Remove AI chat (user-specific), tool history (user-specific), tool history total, creator content state, creator history, automation state, and all UI states
      // DO NOT remove PROJECT_HISTORY - preserve all tickets, files, invoices
      // Check logout flag before each batch of operations
      if (getLoggingOut() || !user?.id) {
        return;
      }
      
      // Batch 1: Remove user-specific data
      await Promise.all([
        safeAsyncStorageRemoveItem(userChatKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userToolHistoryKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userToolHistoryTotalKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userCreatorContentKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userCreatorHistoryKey).catch(() => {}),
      ]);
      
      // Check again before next batch
      if (getLoggingOut() || !user?.id) {
        return;
      }
      
      const userCreatorHistoryClearedKey = getUserCreatorHistoryClearedKey(user?.email);
      await safeAsyncStorageSetItem(userCreatorHistoryClearedKey, "true").catch(() => {});
      
      // Check again before final batch
      if (getLoggingOut() || !user?.id) {
        return;
      }
      
      // Batch 2: Remove UI states
      await Promise.all([
        safeAsyncStorageRemoveItem(userAutomationStateKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userToolsUIKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userProfileUIKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userProjectsUIKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userAdminUIKey).catch(() => {}),
        safeAsyncStorageRemoveItem(userHomeUIKey).catch(() => {}),
      ]);
      // DO NOT remove NOTIFICATIONS - needed for Projects page and Profile page
      // DO NOT remove PROJECT_HISTORY - needed for Projects page tabs and home page counts
      
      // Check again before verification (logout might have happened)
      if (getLoggingOut() || !user?.id) {
        return;
      }
      
      // Verify removal by checking AsyncStorage directly
      // Wrap in try-catch and check logout flag
      let chatRaw, historyRaw, historyTotalRaw, creatorContentRaw, creatorHistoryRaw, creatorHistoryClearedRaw, automationStateRaw, toolsUIRaw, profileUIRaw, projectsUIRaw, adminUIRaw, homeUIRaw, notificationsRaw;
      
      try {
        if (getLoggingOut() || !user?.id) {
          return;
        }
        
        [chatRaw, historyRaw, historyTotalRaw, creatorContentRaw, creatorHistoryRaw, creatorHistoryClearedRaw, automationStateRaw, toolsUIRaw, profileUIRaw, projectsUIRaw, adminUIRaw, homeUIRaw, notificationsRaw] = await Promise.all([
          safeAsyncStorageGetItem(userChatKey).catch(() => null),
          safeAsyncStorageGetItem(userToolHistoryKey).catch(() => null),
          safeAsyncStorageGetItem(userToolHistoryTotalKey).catch(() => null),
          safeAsyncStorageGetItem(userCreatorContentKey).catch(() => null),
          safeAsyncStorageGetItem(userCreatorHistoryKey).catch(() => null),
          safeAsyncStorageGetItem(getUserCreatorHistoryClearedKey(user?.email)).catch(() => null),
          safeAsyncStorageGetItem(userAutomationStateKey).catch(() => null),
          safeAsyncStorageGetItem(userToolsUIKey).catch(() => null),
          safeAsyncStorageGetItem(userProfileUIKey).catch(() => null),
          safeAsyncStorageGetItem(userProjectsUIKey).catch(() => null),
          safeAsyncStorageGetItem(userAdminUIKey).catch(() => null),
          safeAsyncStorageGetItem(userHomeUIKey).catch(() => null),
          safeAsyncStorageGetItem(StorageKeys.NOTIFICATIONS).catch(() => null)
        ]);
      } catch (error: any) {
        // If native module error, assume cleanup happened and exit
        const errorString = String(error);
        const errorMessage = error?.message || '';
        const errorName = error?.name || '';
        if (
          errorString.includes('NativeSharedObjectNotFoundException') ||
          errorString.includes('Unable to find the native shared object') ||
          errorString.includes('FunctionCallException') ||
          errorString.includes('Calling the \'get\' function has failed') ||
          errorMessage.includes('NativeSharedObjectNotFoundException') ||
          errorMessage.includes('Unable to find the native shared object') ||
          errorMessage.includes('FunctionCallException') ||
          errorMessage.includes('Calling the \'get\' function has failed') ||
          errorName.includes('NativeSharedObjectNotFoundException') ||
          errorName.includes('FunctionCallException')
        ) {
          return;
        }
        throw error;
      }
      
      if (chatRaw !== null || historyRaw !== null || historyTotalRaw !== null || creatorContentRaw !== null || creatorHistoryRaw !== null || creatorHistoryClearedRaw !== null || automationStateRaw !== null || toolsUIRaw !== null || profileUIRaw !== null || projectsUIRaw !== null || adminUIRaw !== null || homeUIRaw !== null || notificationsRaw !== null) {
        if (__DEV__) {
          console.warn("Cache items still exist after removal, retrying...");
        }
        // Check again before retry (logout might have happened)
        if (getLoggingOut() || !user?.id) {
          return;
        }
        
        // Retry removal with safe wrapper functions
        // Wrap all in catch to prevent crashes
        await Promise.all([
          safeAsyncStorageRemoveItem(userChatKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userToolHistoryKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userToolHistoryTotalKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userCreatorContentKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userCreatorHistoryKey).catch(() => {}),
          safeAsyncStorageSetItem(getUserCreatorHistoryClearedKey(user?.email), "true").catch(() => {}),
          safeAsyncStorageRemoveItem(userAutomationStateKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userToolsUIKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userProfileUIKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userProjectsUIKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userAdminUIKey).catch(() => {}),
          safeAsyncStorageRemoveItem(userHomeUIKey).catch(() => {}),
          safeAsyncStorageRemoveItem(StorageKeys.NOTIFICATIONS).catch(() => {})
        ]);
      } else {
        if (__DEV__) {
          console.log("✅ History sections successfully cleared from AsyncStorage");
          console.log("✅ Project history NOT modified - ALL tickets, files, invoices preserved");
          console.log("✅ Notifications cleared per user request");
          console.log("✅ Recent Activity cleared (toolHistory, aiChatMessages)");
          console.log("✅ Tickets, Files, Invoices remain in Projects page and home page");
        }
      }
    } catch (error: any) {
      // Handle native module errors gracefully (e.g., if logout happened during call)
      const errorString = String(error);
      const errorMessage = error?.message || '';
      const errorName = error?.name || '';
      if (
        errorString.includes('NativeSharedObjectNotFoundException') ||
        errorString.includes('Unable to find the native shared object') ||
        errorString.includes('FunctionCallException') ||
        errorString.includes('Calling the \'get\' function has failed') ||
        errorMessage.includes('NativeSharedObjectNotFoundException') ||
        errorMessage.includes('Unable to find the native shared object') ||
        errorMessage.includes('FunctionCallException') ||
        errorMessage.includes('Calling the \'get\' function has failed') ||
        errorName.includes('NativeSharedObjectNotFoundException') ||
        errorName.includes('FunctionCallException')
      ) {
        // Native module was cleaned up, ignore the error
        if (__DEV__) {
          console.warn('Native module error during cache clear (likely logout race condition), continuing...');
        }
      } else {
        if (__DEV__) {
          console.warn("Failed to remove cache items from storage", error);
        }
      }
    }
    
    // PERMANENTLY reset server-side chat history to welcome message
    // But DON'T save it to storage - let it be fetched naturally when chat tab opens
    // IMPORTANT: Don't fetch here - let the chat tab fetch with reset=true when it opens
    // This ensures cacheClearedRef is checked properly
    
    // Increment cache version to trigger UI updates
    // This must happen AFTER all async operations complete
    if (__DEV__) {
      console.log("🗑️ Incrementing cacheVersion to trigger UI update");
    }
    setCacheVersion((prev) => prev + 1);
    
    // Keep cacheCleared flag true to prevent hydration from reloading old data
    // The flag will be reset when new data is fetched naturally
  }, [user?.id, user?.email, resetToolHistoryTotal]);

  const appendToolHistory = useCallback<AppDataContextValue["appendToolHistory"]>(async (entry) => {
    const entryWithUserId = {
      ...entry,
      userId: entry.userId ?? user?.id
    };
    
    const aiStudioTools = ["Prompt Generator", "Content Creator", "Visuals Creator", "Image Generator"];
    const automationTools = ["Automation Insight Center"];
    const isAIStudio = aiStudioTools.includes(entry.tool) || automationTools.includes(entry.tool);
    const source: "tools" | "ai-studio" | "profile" | undefined =
      (entry.source as "tools" | "ai-studio" | "profile" | undefined) || (isAIStudio ? "ai-studio" : "tools");

    const entryWithSource = {
      ...entryWithUserId,
      source,
      hiddenFromTools: source !== "tools"
    };

    // Deduplicate ai-studio/profile rapid duplicates (e.g., double fire on first tap)
    if (entryWithSource.source === "ai-studio" || entryWithSource.source === "profile") {
      const canonicalizeInput = (obj: Record<string, unknown> = {}) => {
        const entries = Object.entries(obj).sort(([a], [b]) => a.localeCompare(b));
        return JSON.stringify(entries);
      };
      const inputSig = canonicalizeInput(entryWithSource.input as Record<string, unknown>);
      const sig = `${entryWithSource.tool}|${entryWithSource.summary || ""}|${inputSig}`;
      
      // Check if this exact signature is already pending or was just added
      if (pendingAiStudioSigsRef.current.has(sig)) {
      return;
      }
      
      // Mark as pending immediately
      pendingAiStudioSigsRef.current.add(sig);
      
      // Clean up old signatures after 3 seconds
      setTimeout(() => {
        pendingAiStudioSigsRef.current.delete(sig);
      }, 3000);
    }

    addToolHistoryRecord(entryWithSource);

    let activityType: "Tool" | "AI" | "Automation" = "Tool";
    if (aiStudioTools.includes(entry.tool)) {
      activityType = "AI";
    } else if (automationTools.includes(entry.tool)) {
      activityType = "Automation";
    }
    
    // Do not sync ai-studio/profile entries to backend to avoid duplicate echoes
    if (entryWithSource.source === "tools") {
    api.saveToolHistoryEntry(token ?? null, entryWithSource).catch(() => undefined);
    }
  }, [pushNotification, addToolHistoryRecord, user?.id, token]);

  const appendProjectHistory = useCallback<AppDataContextValue["appendProjectHistory"]>(async (entry) => {
    // Load ALL project history from storage (not filtered by userId)
    const allStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
    
    // Add new entry to the beginning and keep all existing entries
    const updatedHistory = [entry, ...allStoredHistory];
    
    // Save ALL history back to storage (preserving all users' entries)
    await saveItem(StorageKeys.PROJECT_HISTORY, updatedHistory);
    
    // Update state with filtered history for current user
    const userId = user?.id;
    if (userId) {
      const filteredHistory = updatedHistory.filter(
        (item) => !item.userId || item.userId === userId
      );
      setProjectHistory(filteredHistory);
    } else {
      const filteredHistory = updatedHistory.filter((item) => !item.userId);
      setProjectHistory(filteredHistory);
    }
    
    // Save to backend (non-blocking)
    if (token) {
      api.saveProjectHistoryEntry(token, entry).catch(() => undefined);
    }
    
    // Handle ticket closures - create user-facing notification
    if (entry.action === "Ticket Closed by User" || entry.action === "Ticket Closed by Admin") {
      const ticketId = entry.input?.ticketId || entry.id;
      const ticketSubject = entry.input?.subject || "ticket";
      const notification: Activity = {
        id: `ticket-closed-${entry.id}`,
        type: "Ticket" as const,
        title: "Ticket Closed",
        description: `Your ticket "${ticketSubject}" has been closed.`,
        timestamp: entry.timestamp,
        read: false,
        userId: entry.userId,
        ticketId: ticketId,
        projectId: entry.projectId
        // No source field - this makes it show in user notifications (push and in-app)
      };
      await pushNotification(notification);
    }
    // Create notification for admin visibility (only for user-initiated actions, not admin uploads)
    // NOTE: User-initiated actions (Ticket Submitted, File Uploaded, Invoice/Receipt Uploaded) 
    // are added to Recent Activity directly from projectHistory, so we don't need to create notifications for them
    // Only create notifications for admin to see user actions (they'll appear in adminNotifications)
    // EXCLUDE: Progress Update, Project Completed, Project Confirmed, Ticket Reply from Admin, and ticket closures (handled above)
    else if (entry.action !== "File Uploaded by Admin" && 
        entry.action !== "Invoice Uploaded by Admin" &&
        entry.action !== "Progress Update" &&
        entry.action !== "Project Completed" &&
        entry.action !== "Project Confirmed" &&
        entry.action !== "Ticket Reply from Admin") {
      let notificationType: "Project" | "Invoice" | "Ticket" = "Project";
      let notificationTitle = entry.action;
      let notificationDescription = entry.summary || entry.action;
      
      if (entry.action === "Ticket Submitted") {
        notificationType = "Ticket";
        notificationTitle = "New Ticket Submitted";
        notificationDescription = entry.input.subject || "New ticket submitted";
      } else if (entry.action === "File Uploaded") {
        notificationType = "Project";
        notificationTitle = "File Uploaded";
        notificationDescription = entry.input.fileName || "New file uploaded";
      } else if (entry.action === "Invoice/Receipt Uploaded") {
        notificationType = "Invoice";
        notificationTitle = "Invoice/Receipt Uploaded";
        notificationDescription = entry.input.title || "New invoice/receipt uploaded";
      }
      
      const notification: Activity = {
        id: `project-${entry.id}`,
        type: notificationType,
        title: notificationTitle,
        description: notificationDescription,
        timestamp: entry.timestamp,
        read: false,
        userId: entry.userId,
        projectId: entry.projectId,
        source: "projects" // This makes it show in adminNotifications only, not Recent Activity
      };
      
      await pushNotification(notification);
    }
  }, [user?.id, token]);

  // Combine all activities from different sources (excluding mock dashboard activities)
  const allActivities = useMemo<Activity[]>(() => {
    const activitiesMap = new Map<string, Activity>();
    
    // Skip dashboard activities - they are mock/example data
    // Only include real user-generated activities:
    
    // Add notifications (from pushNotification) - but EXCLUDE user-initiated actions and project-related notifications
    // Exclude activities with source="tools", source="ai-studio", or source="projects"
    // Also exclude Ticket, Invoice, and Project type notifications (they're project-related and should only show in Projects/Profile pages)
    // These are user actions that should be cleared from Recent Activity
    // Keep only non-project-related admin notifications for Projects page and Profile page
    notifications.forEach((activity) => {
      // Skip hidden notifications
      if ((activity as any).hiddenFromHistory) {
        return;
      }
      // Skip cleared profile updates (cleared via cache clear)
      if (
        profileClearCutoffRef.current &&
        activity.type === "Profile" &&
        new Date(activity.timestamp).getTime() <= new Date(profileClearCutoffRef.current).getTime()
      ) {
        return;
      }
      // Skip user-initiated activities - these should not appear in Recent Activity after clear cache
      if (activity.source === "tools" || activity.source === "ai-studio" || activity.source === "projects") {
        return;
      }
      // Skip project-related notifications (Ticket, Invoice, Project types) - they should only show in Projects/Profile pages
      // These are created by admin actions or project history and shouldn't appear in Recent Activity
      if (activity.type === "Ticket" || activity.type === "Invoice" || activity.type === "Project") {
        return;
      }
      // Skip playbook generated activities - these should not appear in Recent Activity
      if (activity.type === "Automation" && activity.title?.includes("Playbook generated")) {
        return;
      }
      // Additional filtering: Exclude sent files, sent invoices, and closed tickets by title
      // Check title patterns to catch all variations
      const isSentFile = activity.title === "File Uploaded" || 
          activity.title.includes("File Uploaded");
      const isSentInvoice = activity.title === "Invoice/Receipt Uploaded" ||
          activity.title === "Invoice Uploaded" ||
          activity.title.includes("Invoice Uploaded");
      const isClosedTicket = activity.title?.startsWith("Ticket Closed") ||
          activity.title?.includes("Ticket Closed");
      
      // Only exclude if it's NOT a received item (check for "Received" in title)
      if ((isSentFile || isSentInvoice || isClosedTicket) && !activity.title.includes("Received")) {
        if (__DEV__) console.log("🚫 Excluding notification from Recent Activity:", activity.title, "type:", activity.type);
        return;
      }
      activitiesMap.set(activity.id, activity);
    });
    
    // Convert tool history to activities (only if not already in notifications)
    // Classify AI Studio tools appropriately
    const aiStudioTools = ["Prompt Generator", "Content Creator", "Visuals Creator", "Image Generator"];
    const automationTools = ["Automation Insight Center"];
    toolHistory.forEach((item) => {
      if (!activitiesMap.has(item.id)) {
        const isAITool = aiStudioTools.includes(item.tool);
        const isAutomationTool = automationTools.includes(item.tool);
        let activityType: "Tool" | "AI" | "Automation" = "Tool";
        if (isAITool) {
          activityType = "AI";
        } else if (isAutomationTool) {
          activityType = "Automation";
        }
        const activitySource =
          item.source === "ai-studio" || item.source === "projects" || item.source === "profile" ? item.source : "tools";
        activitiesMap.set(item.id, {
          id: item.id,
          type: activityType,
          title: item.tool,
          description: item.summary || `Used ${item.tool}`,
          timestamp: item.timestamp,
          source: activitySource
        });
      }
    });
    
    // Convert project history to activities
    // Include user-initiated actions AND received admin actions (File Uploaded by Admin, Invoice Uploaded by Admin)
    // These should appear in Recent Activity until clearCache is called
    // After clearCache, sent items are marked hiddenFromHistory but received items remain visible
    const userInitiatedActions = [
      "Ticket Submitted",
      "File Uploaded",
      "Invoice/Receipt Uploaded",
      "Ticket Reply from User",
      "Ticket Closed by User",
      "Project Request Submitted",
      "Agent Request Submitted"
    ];
    
    // Admin actions that should appear in Recent Activity (Received Files and Invoices)
    const adminActionsToShow = [
      "File Uploaded by Admin",
      "Invoice Uploaded by Admin"
    ];
    
    // Ticket actions that should appear in Recent Activity (all ticket actions except closures)
    const ticketActionsToShow = [
      "Ticket Submitted",
      "Ticket Reply from User",
      "Ticket Reply from Admin"
    ];
    
    projectHistory.forEach((item) => {
      // Skip if marked as hidden from history (after clearCache)
      if (item.hiddenFromHistory) {
        return;
      }
      // Skip if older than last clearCache cutoff
      if (profileClearCutoffRef.current) {
        const cutoffTs = new Date(profileClearCutoffRef.current as string).getTime();
        if (new Date(item.timestamp).getTime() <= cutoffTs) {
          return;
        }
      }
      
      // Include user-initiated actions OR received admin actions (File/Invoice Uploaded by Admin) OR ticket actions
      const isUserInitiated = userInitiatedActions.includes(item.action);
      const isReceivedFromAdmin = adminActionsToShow.includes(item.action);
      const isTicketAction = ticketActionsToShow.includes(item.action);
      
      if (!isUserInitiated && !isReceivedFromAdmin && !isTicketAction) {
        return;
      }
      
      // Create activity ID - don't skip if notification exists because notifications with source="projects" 
      // are filtered out from Recent Activity, so we want to add these from projectHistory
      // Use a unique ID format to avoid conflicts with notification IDs
      const activityId = `project-history-${item.id}`;
      
      // Only skip if it's already in the map (from a non-filtered source)
      // Notifications with source="projects" are filtered out, so they won't be in the map
      // But check for both the new format and old format to be safe
      if (activitiesMap.has(activityId) || activitiesMap.has(`project-${item.id}`)) {
        return;
      }
      
      // Determine activity type based on action
      let activityType: Activity["type"] = "Project";
      let activityTitle = item.action;
      let activityDescription = item.summary || item.action;
      
      if (item.action === "Ticket Submitted") {
        activityType = "Ticket";
        activityTitle = "Ticket Submitted";
        activityDescription = item.input.subject || "New ticket submitted";
      } else if (item.action === "File Uploaded") {
        activityType = "Project";
        activityTitle = "File Uploaded";
        activityDescription = item.input.fileName || "New file uploaded";
      } else if (item.action === "File Uploaded by Admin") {
        activityType = "Project";
        activityTitle = "File Received";
        activityDescription = item.input.fileName || "New file received from admin";
      } else if (item.action === "Invoice/Receipt Uploaded") {
        activityType = "Invoice";
        activityTitle = "Invoice/Receipt Uploaded";
        activityDescription = item.input.title || "New invoice/receipt uploaded";
      } else if (item.action === "Invoice Uploaded by Admin") {
        activityType = "Invoice";
        activityTitle = "Invoice Received";
        activityDescription = item.input.title || "New invoice received from admin";
      } else if (item.action === "Ticket Reply from User" || item.action === "Ticket Reply from Admin") {
        activityType = "Ticket";
        activityTitle = "Ticket Reply";
        activityDescription = item.input.message || "Replied to ticket";
      } else if (item.action === "Ticket Closed by User") {
        activityType = "Ticket";
        activityTitle = "Ticket Closed";
        activityDescription = item.input.ticketId || "Closed ticket";
      } else if (item.action === "Project Request Submitted") {
        // Project Request Submitted should show in Recent Activity
        // Use a different type to avoid being filtered out by Project type filter
        activityType = "Project";
        activityTitle = "Project Request Submitted";
        activityDescription = item.summary || `Submitted ${item.input?.serviceType || ""} project request: ${item.input?.projectName || ""}`;
      } else if (item.action === "Agent Request Submitted") {
        activityType = "Automation";
        activityTitle = "Agent Request Submitted";
        activityDescription = item.summary || `Submitted agent request: ${item.input?.summary || ""}`;
      }
      
      activitiesMap.set(activityId, {
        id: activityId,
        type: activityType,
        title: activityTitle,
        description: activityDescription,
          timestamp: item.timestamp,
          projectId: item.projectId,
        userId: item.userId
        });
    });
    
    // Convert AI chat messages to activities - show one "New Chat Started" per chat session
    // Group messages by chat session: detect new sessions by checking if previous message is older than 1 hour
    // or if it's the first message after clearing cache
    const userMessages = aiChatMessages.filter((msg) => msg.sender === "user");
    if (userMessages.length > 0) {
      // Find chat session boundaries: a new session starts when there's a gap > 1 hour between messages
      // or when it's the very first message
      const sessionGroups: AIChatMessage[][] = [];
      let currentGroup: AIChatMessage[] = [];
      
      for (let i = 0; i < userMessages.length; i++) {
        const msg = userMessages[i];
        const prevMsg = i > 0 ? userMessages[i - 1] : null;
        
        // If this is the first message, or there's a gap > 1 hour, start a new session
        if (!prevMsg || (new Date(msg.timestamp).getTime() - new Date(prevMsg.timestamp).getTime() > 60 * 60 * 1000)) {
          if (currentGroup.length > 0) {
            sessionGroups.push(currentGroup);
          }
          currentGroup = [msg];
        } else {
          currentGroup.push(msg);
        }
      }
      
      // Add the last group
      if (currentGroup.length > 0) {
        sessionGroups.push(currentGroup);
      }
      
      // Create one activity per chat session using the first message in each session
      sessionGroups.forEach((session) => {
        const firstMessage = session[0];
        const sessionId = `chat-session-${firstMessage.id}`;
        
        if (!activitiesMap.has(sessionId)) {
          activitiesMap.set(sessionId, {
            id: sessionId,
            type: "AI" as const,
            title: "New Chat Started",
            description: `Chat started with ${firstMessage.content.length > 50 ? `${firstMessage.content.substring(0, 50)}...` : firstMessage.content}`,
            timestamp: firstMessage.timestamp
          });
        }
      });
    }
    
    // Convert to array and sort by timestamp (newest first)
    const activities = Array.from(activitiesMap.values());
    
    const sorted = activities.sort((a, b) => 
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    
    return sorted;
  }, [notifications, toolHistory, projectHistory, aiChatMessages, cacheVersion]);

  // Auto-reset corrupted toolHistoryTotal
  useEffect(() => {
    if (user?.email && toolHistoryTotal > toolHistory.length + 2000) {
      // toolHistoryTotal is corrupted - reset it to match toolHistory.length
      const resetValue = toolHistory.length;
      toolHistoryTotalRef.current = resetValue;
      setToolHistoryTotal(resetValue);
      const totalKey = getUserToolHistoryTotalKey(user.email);
      saveItem(totalKey, String(resetValue)).catch(() => undefined);
    }
    // Don't sync ref with state here - let addToolHistoryRecord manage the ref
    // This prevents the ref from being overwritten during rapid updates
  }, [toolHistoryTotal, toolHistory.length, user?.email]);

  // Hidden activities no longer impact the visible count. This prevents temporary spikes
  // right after cache clears before totals synchronize.
  const hiddenToolActivities = 0;
  
  const activityCount = useMemo(() => {
    return allActivities.length;
  }, [allActivities.length]);

  // Filter activities for Tools page - only show activities from Tools page (source="tools")
  const toolsActivities = useMemo<Activity[]>(() => {
    return allActivities.filter((activity) => activity.source === "tools");
  }, [allActivities]);

  // Filter activities for Projects page - only show activities from Projects page (source="projects")
  const projectsActivities = useMemo<Activity[]>(() => {
    return allActivities.filter((activity) => activity.source === "projects");
  }, [allActivities]);

  // Filter notifications for Profile page - show only received updates, not user-initiated actions
  // Include profile updates so user sees their own changes
  // Include: Project Confirmed, Progress Update, New Reply to Your Ticket, Ticket Closed, New File Available, New Invoice Available (received updates)
  const profileNotifications = useMemo<Activity[]>(() => {
    return notifications.filter((activity) => {
      // Exclude user-initiated actions
      const isUserAction = 
        activity.title === "New Ticket Submitted" ||
        activity.title === "Ticket Submitted" ||
        activity.title === "File Uploaded" ||
        activity.title === "Invoice/Receipt Uploaded" ||
        activity.title.includes("File Uploaded") ||
        activity.title.includes("Invoice Uploaded") ||
        activity.title.includes("Ticket Submitted");
      
      if (isUserAction) {
        return false;
      }
      
      // Exclude user actions from Projects page (source="projects")
      // BUT allow admin actions like "Progress Update" and "Project Completed" even if they have source="projects"
      if (activity.source === "projects") {
        // Allow progress updates and project completions from admin
        if (activity.title === "Progress Update" || activity.title === "Project Completed") {
          // This is an admin action, allow it through
        } else {
          return false;
        }
      }
      
      // Show admin notifications (Project, Invoice, Ticket types) - these are received updates
      // Examples: Project Confirmed, Progress Update, New Reply to Your Ticket, Ticket Closed, New File Available, New Invoice Available
      if (activity.type === "Project" || activity.type === "Invoice" || activity.type === "Ticket") {
        return true;
      }
      
      // Don't show AI Studio, Tools, or other non-received actions
      return false;
    });
  }, [notifications]);

  // Admin data accessors - load ALL data from all users (not filtered by userId)
  const [adminProjectHistory, setAdminProjectHistory] = useState<ProjectHistoryItem[]>([]);
  
  const loadAdminProjectHistory = useCallback(async () => {
    // Load ALL project history from storage (not filtered by userId)
    const allStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
    
    // Fetch from backend - admins get all history, regular users get only their own
    const response = await api.fetchProjectHistory(token ?? null, { limit: 500 });
    
    if (response.ok && response.data?.history) {
      const serverHistory = response.data.history;
      
      // CRITICAL: If server returns empty history, clear local storage to sync with database reset
      if (serverHistory.length === 0 && allStoredHistory.length > 0) {
        await saveItem(StorageKeys.PROJECT_HISTORY, []);
        setAdminProjectHistory([]);
        return;
      }
      
      const localIds = new Set(allStoredHistory.map(h => h.id));
      const serverIds = new Set(serverHistory.map(h => h.id));
      
      // Merge strategy: compare timestamps to use the newer version for cross-device sync
      const localEntriesMap = new Map(allStoredHistory.map(h => [h.id, h]));
      const serverEntriesMap = new Map(serverHistory.map(h => [h.id, h]));
      
      // Combine: use newer version based on timestamp for cross-device sync
      // CRITICAL: Preserve hiddenFromHistory flags from local entries even when using server version
      const mergedHistory = [];
      const allIds = new Set([...localIds, ...serverIds]);
      for (const id of allIds) {
        const localEntry = localEntriesMap.get(id);
        const serverEntry = serverEntriesMap.get(id);
        
        if (localEntry && serverEntry) {
          // Both exist: use the one with newer timestamp
          const localTime = new Date(localEntry.timestamp).getTime();
          const serverTime = new Date(serverEntry.timestamp).getTime();
          const useServer = serverTime > localTime;
          const entryToUse = useServer ? serverEntry : localEntry;
          
          // CRITICAL: Preserve hiddenFromHistory flag from local entry if it exists
          // This ensures cache clear state persists across backend syncs
          if (localEntry.hiddenFromHistory) {
            mergedHistory.push({ ...entryToUse, hiddenFromHistory: true });
          } else {
            mergedHistory.push(entryToUse);
          }
        } else if (localEntry) {
          // Only local exists: use local (preserves hiddenFromHistory)
          mergedHistory.push(localEntry);
        } else if (serverEntry) {
          // Only server exists: use server (important for cross-device sync)
          mergedHistory.push(serverEntry);
        }
      }
      
      mergedHistory.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      // Save merged history to local storage
      await saveItem(StorageKeys.PROJECT_HISTORY, mergedHistory);
      
      // For admin, show ALL history (not filtered by userId)
      setAdminProjectHistory(mergedHistory);
      return;
    }
    
    // Fallback to local storage if backend fetch fails
    setAdminProjectHistory(allStoredHistory);
  }, [token]);
  
  useEffect(() => {
    loadAdminProjectHistory();
  }, [loadAdminProjectHistory, projectHistory]); // Reload when projectHistory changes

  // Load all notifications with source="projects" from storage (all users)
  const [adminNotifications, setAdminNotifications] = useState<Activity[]>([]);
  
  useEffect(() => {
    const loadAdminNotifications = async () => {
      // Load ALL notifications from storage (not filtered by userId)
      const allNotifications = await getItem<Activity[]>(StorageKeys.NOTIFICATIONS) ?? [];
      // Filter to only show Project/Invoice/Ticket/Automation activities with source="projects" or "ai-studio"
      const projectsNotifications = allNotifications.filter(
        (activity) => 
          (activity.source === "projects" || activity.source === "ai-studio") && 
          (activity.type === "Project" || activity.type === "Invoice" || activity.type === "Ticket" || activity.type === "Automation")
      );
      setAdminNotifications(projectsNotifications);
    };
    loadAdminNotifications();
  }, [notifications]); // Reload when notifications change

  const value = useMemo<AppDataContextValue>(
    () => ({
      dashboard,
      projects,
      invoices,
      toolHistory,
      toolHistoryTotal,
      projectHistory,
      aiChatMessages,
      notifications,
      allActivities,
      activityCount,
      toolsActivities,
      projectsActivities,
      profileNotifications,
      adminProjectHistory,
      adminNotifications,
      isRefreshing,
      refreshAll,
      fetchChatMessages,
      sendChatMessage,
      sendVoiceMessage,
      generateContent,
      generateImages,
      generatePrompt,
      generateAutomationPlaybook,
      requestAutomationSuggestions,
      runDomainCheck,
      runWhoisLookup,
      createQrCode,
      generateSeoPreview,
      generateBusinessNames,
      generateColorPalette,
      shortenUrl,
      generateUtmUrl,
      runSpeedTest,
      loadToolHistory,
      loadProjectHistory,
      loadAdminProjectHistory,
      refreshNotifications,
      pushNotification,
      markNotificationAsRead,
      clearCache,
      cacheVersion,
      appendToolHistory,
      appendProjectHistory
    }),
    [
      aiChatMessages,
      allActivities,
      toolHistoryTotal,
      toolHistory,
      generateBusinessNames,
      generateColorPalette,
      shortenUrl,
      generateUtmUrl,
      createQrCode,
      dashboard,
      generateContent,
      generateImages,
      generatePrompt,
      generateAutomationPlaybook,
      generateSeoPreview,
      invoices,
      isRefreshing,
      loadToolHistory,
      loadProjectHistory,
      refreshNotifications,
      notifications,
      projects,
      refreshAll,
      requestAutomationSuggestions,
      runDomainCheck,
      runWhoisLookup,
      runSpeedTest,
      fetchChatMessages,
      sendChatMessage,
      toolHistory,
      projectHistory,
      pushNotification,
      clearCache,
      cacheVersion,
      appendToolHistory,
      appendProjectHistory,
      loadProjectHistory,
      activityCount
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

export const useAppData = () => {
  const context = useContext(AppDataContext);
  if (!context) {
    throw new Error("useAppData must be used within an AppDataProvider");
  }
  return context;
};

// Export function to get cached Home UI state synchronously
export const getCachedHomeUIState = (userEmail?: string | null): any => {
  if (!userEmail) return null;
  return homeUIStateCache.get(userEmail) || null;
};

export { AppDataProvider };

