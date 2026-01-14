import AsyncStorage from "@react-native-async-storage/async-storage";

export const StorageKeys = {
  TOKEN: "@infinet/token",
  USER: "@infinet/user",
  NOTIFICATIONS: "@infinet/notifications",
  AI_CHAT: "@infinet/ai-chat",
  TOOL_HISTORY: "@infinet/tool-history",
  TOOL_ACTIVITY_TOTAL: "@infinet/tool-activity-total",
  PROJECT_HISTORY: "@infinet/project-history",
  USER_AVATARS: "@infinet/user-avatars", // Store avatars separately per user ID to persist across restarts
  USER_SERVICE_ASSIGNMENTS: "@infinet/user-service-assignments", // Store service assignments (email -> service type)
  PROJECT_REQUESTS: "@infinet/project-requests", // Store project requests from users
  AGENT_REQUESTS: "@infinet/agent-requests", // Store agent requests from users
  CREATOR_HISTORY: "@infinet/creator-history",
  CREATOR_CONTENT_STATE: "@infinet/creator-content-state",
  AUTOMATION_STATE: "@infinet/automation-state",
  // New storage keys for UI state persistence
  AI_CHAT_UI_STATE: "@infinet/ai-chat-ui-state", // Typing indicator, scroll position, input text
  CREATOR_UI_STATE: "@infinet/creator-ui-state", // Input fields, active tab, UI state
  AUTOMATE_UI_STATE: "@infinet/automate-ui-state", // Input fields, UI state
  TOOLS_UI_STATE: "@infinet/tools-ui-state", // All input fields, results, selections
  PROFILE_UI_STATE: "@infinet/profile-ui-state", // Form inputs, avatar preset, UI state
  PROJECTS_UI_STATE: "@infinet/projects-ui-state", // Selected project, tab, form inputs, selections, UI state
  ADMIN_UI_STATE: "@infinet/admin-ui-state", // Selected tab, form inputs, selections, UI state
  HOME_UI_STATE: "@infinet/home-ui-state", // showAllActivities state
  PROJECT_FILES_STORAGE: "@infinet/project-files-storage", // Actual file storage paths
  HOME_SHORTCUTS: "@infinet/home-shortcuts", // User's custom shortcuts
  PROFILE_CLEAR_CUTOFF: "@infinet/profile-clear-cutoff", // Timestamp when cache was last cleared for profile activity filtering
  DELETED_NOTIFICATION_IDS: "@infinet/deleted-notification-ids", // IDs of notifications deleted by clearCache (read notifications)
  HIDDEN_PROJECT_HISTORY_IDS: "@infinet/hidden-project-history-ids", // IDs of project history entries hidden by clearCache
  THEME_MODE: "@infinet/theme-mode", // Light/Dark mode preference
} as const;

type StorageValue = string | object | boolean | null;

export async function saveItem<T extends StorageValue>(
  key: string,
  value: T,
): Promise<void> {
  const serialized = value === null ? null : JSON.stringify(value);
  if (serialized === null) {
    await AsyncStorage.removeItem(key);
    return;
  }
  await AsyncStorage.setItem(key, serialized);
}

export async function getItem<T>(key: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    console.warn(`Failed to parse storage item for key ${key}`, error);
    return null;
  }
}

export async function removeItem(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
}
