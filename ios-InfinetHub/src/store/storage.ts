import AsyncStorage from "@react-native-async-storage/async-storage";

// Global flag to track if logout is in progress or completed
// This prevents AsyncStorage operations after native modules are cleaned up
let isLoggingOut = false;

export function setLoggingOut(value: boolean) {
  isLoggingOut = value;
}

export function getLoggingOut(): boolean {
  return isLoggingOut;
}

// Helper function to check if an error is a native module error
function isNativeModuleError(error: any): boolean {
  if (!error) return false;
  
  const errorString = String(error);
  const errorMessage = error?.message || '';
  const errorName = error?.name || '';
  
  return (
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
  );
}

// Safe wrapper for direct AsyncStorage calls
// Patch AsyncStorage globally so any stray direct calls (including in third-party code)
// get the same protections. Call patchAsyncStorageGlobal() once on app startup.
let asyncStoragePatched = false;

export function patchAsyncStorageGlobal() {
  if (asyncStoragePatched) return;
  asyncStoragePatched = true;

  const originalGetItem = AsyncStorage.getItem.bind(AsyncStorage);
  const originalSetItem = AsyncStorage.setItem.bind(AsyncStorage);
  const originalRemoveItem = AsyncStorage.removeItem.bind(AsyncStorage);

  AsyncStorage.getItem = async (key: string) => {
    if (isLoggingOut) {
      return null;
    }

    // Retry logic for navigation-related failures
    let lastError: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await originalGetItem(key);
      } catch (error: any) {
        lastError = error;
        if (isNativeModuleError(error)) {
          // Wait a bit before retrying (navigation transitions can cause temporary unavailability)
          if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
            continue;
          }
          // Final attempt failed, return null
          return null;
        }
        throw error;
      }
    }
    // Should never reach here, but just in case
    return null;
  };

  AsyncStorage.setItem = async (key: string, value: string) => {
    if (isLoggingOut) {
      return;
    }

    // Retry logic for navigation-related failures
    let lastError: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await originalSetItem(key, value);
        return;
      } catch (error: any) {
        lastError = error;
        if (isNativeModuleError(error)) {
          // Wait a bit before retrying
          if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
            continue;
          }
          // Final attempt failed, ignore
          return;
        }
        throw error;
      }
    }
  };

  AsyncStorage.removeItem = async (key: string) => {
    if (isLoggingOut) {
      return;
    }

    // Retry logic for navigation-related failures
    let lastError: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await originalRemoveItem(key);
        return;
      } catch (error: any) {
        lastError = error;
        if (isNativeModuleError(error)) {
          // Wait a bit before retrying
          if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
            continue;
          }
          // Final attempt failed, ignore
          return;
        }
        throw error;
      }
    }
  };
}

export async function safeAsyncStorageGetItem(
  key: string,
  allowDuringLogout: boolean = false
): Promise<string | null> {
  if (!allowDuringLogout && isLoggingOut) {
    return null;
  }
  
  // Retry logic for navigation-related failures
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await AsyncStorage.getItem(key);
    } catch (error: any) {
      if (isNativeModuleError(error)) {
        // Wait a bit before retrying (navigation transitions can cause temporary unavailability)
        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
          continue;
        }
        // Final attempt failed, return null
        return null;
      }
      throw error;
    }
  }
  return null;
}

export async function safeAsyncStorageSetItem(
  key: string,
  value: string,
  allowDuringLogout: boolean = false
): Promise<void> {
  if (!allowDuringLogout && isLoggingOut) {
    return;
  }
  
  // Retry logic for navigation-related failures
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await AsyncStorage.setItem(key, value);
      return;
    } catch (error: any) {
      if (isNativeModuleError(error)) {
        // Wait a bit before retrying
        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
          continue;
        }
        // Final attempt failed, ignore
        return;
      }
      throw error;
    }
  }
}

export async function safeAsyncStorageRemoveItem(
  key: string,
  allowDuringLogout: boolean = false
): Promise<void> {
  if (!allowDuringLogout && isLoggingOut) {
    return;
  }
  
  // Retry logic for navigation-related failures
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await AsyncStorage.removeItem(key);
      return;
    } catch (error: any) {
      if (isNativeModuleError(error)) {
        // Wait a bit before retrying
        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
          continue;
        }
        // Final attempt failed, ignore
        return;
      }
      throw error;
    }
  }
}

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
  THEME_MODE: "@infinet/theme-mode" // Light/Dark mode preference
} as const;

type StorageValue = string | object | boolean | null;

export async function saveItem<T extends StorageValue>(
  key: string,
  value: T
): Promise<void> {
  // Don't access native modules if logout is in progress
  if (isLoggingOut) {
    if (__DEV__) {
      console.warn(`Skipping saveItem for key ${key} - logout in progress`);
    }
    return;
  }
  
  try {
    const serialized = value === null ? null : JSON.stringify(value);
    if (serialized === null) {
      await safeAsyncStorageRemoveItem(key);
      return;
    }
    await safeAsyncStorageSetItem(key, serialized);
  } catch (error: any) {
    // Handle native module errors gracefully (e.g., if native module was cleaned up)
    if (isNativeModuleError(error)) {
      // Native module was cleaned up, ignore the error
      if (__DEV__) {
        console.warn(`Native module error during saveItem for key ${key} (likely module cleanup), ignoring...`);
      }
      return;
    }
    // Re-throw other errors
    throw error;
  }
}

export async function getItem<T>(key: string): Promise<T | null> {
  // Don't access native modules if logout is in progress
  if (isLoggingOut) {
    return null;
  }
  
  try {
    const raw = await safeAsyncStorageGetItem(key);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as T;
    } catch (error) {
      console.warn(`Failed to parse storage item for key ${key}`, error);
      return null;
    }
  } catch (error: any) {
    // Handle native module errors gracefully (e.g., if native module was cleaned up)
    if (isNativeModuleError(error)) {
      // Native module was cleaned up, return null
      return null;
    }
    // Re-throw other errors
    throw error;
  }
}

export async function removeItem(key: string): Promise<void> {
  // Don't access native modules if logout is in progress (unless we're removing auth keys)
  // Allow removal of auth keys during logout
  const isAuthKey = key === StorageKeys.TOKEN || key === StorageKeys.USER;
  if (isLoggingOut && !isAuthKey) {
    if (__DEV__) {
      console.warn(`Skipping removeItem for key ${key} - logout in progress`);
    }
    return;
  }
  
  try {
    await safeAsyncStorageRemoveItem(key, isAuthKey);
  } catch (error: any) {
    // Handle native module errors gracefully (e.g., if native module was cleaned up)
    if (isNativeModuleError(error)) {
      // Native module was cleaned up, ignore the error
      if (__DEV__) {
        console.warn(`Native module error during removeItem for key ${key} (likely module cleanup), ignoring...`);
      }
      return;
    }
    // Re-throw other errors
    throw error;
  }
}

