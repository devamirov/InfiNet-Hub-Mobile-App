import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { Alert } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "@services/api";
import { getItem, removeItem, saveItem, StorageKeys, setLoggingOut, getLoggingOut } from "@store/storage";
import type { User } from "@types";

type AuthContextValue = {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  register: (payload: { name: string; email: string; password: string; company?: string }) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (updates: Partial<User>) => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const AuthProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Use ref to track current token for race condition checks
  const tokenRef = React.useRef<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const start = Date.now();

    const finishLoading = () => {
      const elapsed = Date.now() - start;
      const minimumVisibleTime = 4500; // 4.5 seconds minimum (slower loading)
      const delay = Math.max(0, minimumVisibleTime - elapsed);
      setTimeout(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      }, delay);
    };

    const hydrate = async () => {
      try {
        const [storedToken, storedUser] = await Promise.all([
          getItem<string>(StorageKeys.TOKEN),
          getItem<User>(StorageKeys.USER)
        ]);
        const tokenValue = storedToken ?? null;
        setToken(tokenValue);
        tokenRef.current = tokenValue;
        
        // Fix admin role if loading from storage
        if (storedUser && storedUser.email === "amirxtet@gmail.com" && storedUser.role !== "Administrator") {
          storedUser.role = "Administrator";
          // Update storage with corrected role
          await saveItem(StorageKeys.USER, storedUser);
        }
        
        setUser(storedUser ?? null);
      } finally {
        finishLoading();
      }
    };

    hydrate().catch((error) => {
      if (__DEV__) {
        console.warn("Failed to hydrate auth state:", error?.message || "Unknown error");
      }
      finishLoading();
    });

    return () => {
      isMounted = false;
    };
  }, []);

  const persistSession = useCallback(async (nextToken: string, nextUser: User) => {
    // Reset logout flag on login
    setLoggingOut(false);
    
    setToken(nextToken);
    tokenRef.current = nextToken;
    setUser(nextUser);
    await Promise.all([
      saveItem(StorageKeys.TOKEN, nextToken),
      saveItem(StorageKeys.USER, nextUser)
    ]);
  }, []);

  const login = useCallback<AuthContextValue["login"]>(
    async (email, password) => {
      const response = await api.login(email, password);
      if (!response.ok) {
        // Check if error is due to unverified email
        if (response.status === 403 && response.message?.toLowerCase().includes("verify")) {
          // Throw special error that LoginScreen will catch (don't show Alert here)
          throw new Error("EMAIL_NOT_VERIFIED");
        }
        // Only show Alert for other errors (not unverified email)
        Alert.alert("Login failed", response.message ?? "Invalid credentials");
        return false;
      }
      const { token: nextToken, user: nextUser } = response.data;
      
      // CRITICAL: Load avatar from persistent storage (survives app restarts)
      // AsyncStorage ensures avatar persists across app restarts and device reboots
      const avatarsMap = await getItem<Record<string, string | null>>(StorageKeys.USER_AVATARS) ?? {};
      let persistedAvatar = avatarsMap[nextUser.id] ?? null;
      
      // Verify persisted avatar file exists if it's a local file path (not a URL or preset identifier)
      // Skip verification for preset identifiers (format: "preset:0", "preset:1", etc.)
      if (persistedAvatar && 
          !persistedAvatar.startsWith('http://') && 
          !persistedAvatar.startsWith('https://') &&
          !persistedAvatar.startsWith('preset:')) {
        // Check logout flag before accessing native module
        if (getLoggingOut()) {
          // Skip file check if logout is in progress
          persistedAvatar = null;
          avatarsMap[nextUser.id] = null;
          await saveItem(StorageKeys.USER_AVATARS, avatarsMap);
        } else {
          try {
            const fileInfo = await FileSystem.getInfoAsync(persistedAvatar);
          if (!fileInfo.exists) {
            // File doesn't exist, clear it from storage
            persistedAvatar = null;
            avatarsMap[nextUser.id] = null;
            await saveItem(StorageKeys.USER_AVATARS, avatarsMap);
          }
        } catch (error: any) {
          // Handle native module errors gracefully (e.g., if logout happened during call)
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('Unable to find the native shared object')) {
            // User logged out during the call, ignore the error and continue with login
            if (__DEV__) {
            console.warn('Native module error during login (likely logout race condition), continuing...');
            }
          } else {
            if (__DEV__) {
              console.warn('Failed to verify avatar file existence:', error?.message || "Unknown error");
            }
          }
          }
        }
      }
      
      // Determine which avatar to use: prefer persisted (user uploaded or preset), fallback to server
      // If persisted avatar exists and is a local file (not URL) or preset identifier, use it
      // Otherwise, use server avatar (could be robohash URL or null)
      const isPersistedLocalFileOrPreset = persistedAvatar && 
        (!persistedAvatar.startsWith('http://') && !persistedAvatar.startsWith('https://'));
      const avatarToUse = isPersistedLocalFileOrPreset
        ? persistedAvatar  // User uploaded avatar or preset - always prefer this
        : (nextUser.avatar !== null && nextUser.avatar !== undefined)
          ? nextUser.avatar  // Server has avatar (robohash URL or other) - use it
          : persistedAvatar ?? null;  // Fallback to persisted if server has none
      
      // Merge user data with restored avatar
      // IMPORTANT: Force admin role for admin email
      const finalRole = nextUser.email === "amirxtet@gmail.com" ? "Administrator" : (nextUser.role || "Member");
      
        const mergedUser: User = {
          ...nextUser,
        avatar: avatarToUse,
        // Preserve other fields too
        name: nextUser.name || "",
        company: nextUser.company || "",
        role: finalRole // Force admin role for admin email
        };
      
        await persistSession(nextToken, mergedUser);
      return true;
    },
    [persistSession]
  );

  const register = useCallback<AuthContextValue["register"]>(
    async (payload) => {
      const response = await api.register(payload);
      if (!response.ok) {
        Alert.alert("Registration failed", response.message ?? "Please try again");
        return false;
      }
      
      // Check if email verification is required
      if (response.data.requiresVerification) {
        // Show alert that will stay for 5 seconds or until user clicks OK
        return new Promise<boolean>((resolve) => {
          let resolved = false;
          
          const handleDismiss = () => {
            if (!resolved) {
              resolved = true;
              resolve(true);
            }
          };
          
          Alert.alert(
            "Registration Successful! ✨",
            response.data.message || "Please check your email to verify your account before logging in.",
            [
              {
                text: "OK",
                onPress: handleDismiss
              }
            ]
          );
          
          // Auto-resolve after 5 seconds if user hasn't clicked OK
          setTimeout(() => {
            if (!resolved) {
              resolved = true;
              resolve(true);
            }
          }, 5000);
        });
      }
      
      // If no verification required (shouldn't happen with new flow, but keep for compatibility)
      const { token: nextToken, user: nextUser } = response.data;
      if (nextToken && nextUser) {
        await persistSession(nextToken, nextUser);
      }
      return true;
    },
    [persistSession]
  );

  const logout = useCallback(async () => {
    // Clear token ref and state first to prevent race conditions
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    
    try {
      // IMPORTANT: Use AsyncStorage.multiRemove directly to bypass the patched version
      // that blocks operations when isLoggingOut is true
      // This ensures the auth keys are actually removed from storage before setting the logout flag
      await AsyncStorage.multiRemove([StorageKeys.TOKEN, StorageKeys.USER]);
    } catch (error: any) {
      // Handle native module errors gracefully (e.g., if native modules are being cleaned up)
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('Unable to find the native shared object') ||
          error?.message?.includes('FunctionCallException')) {
        // Native module was cleaned up during logout, ignore the error
        if (__DEV__) {
          console.warn('Native module error during logout (expected), continuing...');
        }
      } else {
        // Re-throw other errors
        throw error;
      }
    } finally {
      // Set logout flag AFTER removing keys to prevent any subsequent operations
      setLoggingOut(true);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    // Use ref to check current token state (avoids stale closure issues)
    if (!tokenRef.current) {
      return;
    }
    const currentToken = tokenRef.current;
    const response = await api.fetchProfile(currentToken);
    
    // Check token ref again after async API call - logout might have happened
    if (!tokenRef.current) {
      return;
    }
    
    if (response.ok) {
      // CRITICAL: Check AsyncStorage for persisted avatar (survives app restarts)
      // AsyncStorage ensures avatar persists across app restarts and device reboots
      const avatarsMap = await getItem<Record<string, string | null>>(StorageKeys.USER_AVATARS) ?? {};
      let persistedAvatar = response.data.id ? avatarsMap[response.data.id] ?? null : null;
      
      // Check user preferences for avatar (cross-device sync)
      let serverAvatar: string | null = null;
      if (tokenRef.current) {
        try {
          const preferencesResponse = await api.getUserPreferences(tokenRef.current);
          serverAvatar = preferencesResponse.ok && preferencesResponse.data?.avatar 
            ? preferencesResponse.data.avatar 
            : null;
          
          if (__DEV__) {
            console.log('🔄 refreshProfile - Checking for avatar:', {
              hasServerAvatar: !!serverAvatar,
              serverAvatarType: serverAvatar ? (serverAvatar.startsWith('data:image') ? 'base64' : serverAvatar.startsWith('preset:') ? 'preset' : 'other') : 'none',
              serverAvatarLength: serverAvatar?.length || 0
            });
          }
          
          // If server has base64 avatar, decode and save locally
          if (serverAvatar && serverAvatar.startsWith('data:image')) {
            // Check logout flag and token ref before accessing native module
            if (getLoggingOut() || !tokenRef.current) {
              return;
            }
            try {
              // Check again before accessing native module
              if (!tokenRef.current || getLoggingOut()) {
                return;
              }
              // Extract base64 data
              const base64Data = serverAvatar.split(',')[1];
              const persistentDir = FileSystem.documentDirectory + "avatars/";
              const dirInfo = await FileSystem.getInfoAsync(persistentDir);
              
              // Check token ref and logout flag again after native module call
              if (!tokenRef.current || getLoggingOut()) {
                return;
              }
              
              if (!dirInfo.exists) {
                await FileSystem.makeDirectoryAsync(persistentDir, { intermediates: true });
              }
              
              // Check again before accessing native module
              if (!tokenRef.current || getLoggingOut()) {
                return;
              }
              
              // Save base64 as local file
              const timestamp = Date.now();
              const persistentPath = `${persistentDir}avatar_${timestamp}.jpg`;
              await FileSystem.writeAsStringAsync(persistentPath, base64Data, {
                encoding: FileSystem.EncodingType.Base64,
              });
              
              // Check token ref and logout flag again after native module call
              if (!tokenRef.current || getLoggingOut()) {
                return;
              }
              
              // Update avatarsMap with local path
              if (response.data.id) {
                avatarsMap[response.data.id] = persistentPath;
                await saveItem(StorageKeys.USER_AVATARS, avatarsMap);
              }
              
              persistedAvatar = persistentPath;
            } catch (error: any) {
              // Handle native module errors gracefully (e.g., if logout happened during call)
              if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                  error?.message?.includes('Unable to find the native shared object') ||
                  error?.message?.includes('FunctionCallException')) {
                // User logged out during the call, ignore the error
                return;
              }
              console.warn('Failed to decode and save base64 avatar:', error);
            }
          }
        } catch (error: any) {
          // Handle native module errors gracefully
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('Unable to find the native shared object') ||
              error?.message?.includes('FunctionCallException')) {
            return;
          }
          console.warn('Failed to fetch user preferences for avatar:', error);
        }
      }
      
      // Verify persisted avatar file exists if it's a local file path (not a URL or preset identifier)
      // Skip verification for preset identifiers (format: "preset:0", "preset:1", etc.)
      if (persistedAvatar && 
          !persistedAvatar.startsWith('http://') && 
          !persistedAvatar.startsWith('https://') &&
          !persistedAvatar.startsWith('preset:') &&
          !persistedAvatar.startsWith('data:image')) {
        // Check logout flag and token ref before accessing native module
        if (getLoggingOut() || !tokenRef.current) {
          return;
        }
        try {
          // Check again before accessing native module
          if (!tokenRef.current || getLoggingOut()) {
            return;
          }
          const fileInfo = await FileSystem.getInfoAsync(persistedAvatar);
          
          // Check token ref and logout flag again after native module call
          if (!tokenRef.current || getLoggingOut()) {
            return;
          }
          
          if (!fileInfo.exists) {
            // File doesn't exist, clear it from storage
            persistedAvatar = null;
            if (response.data.id) {
              avatarsMap[response.data.id] = null;
              await saveItem(StorageKeys.USER_AVATARS, avatarsMap);
            }
          }
        } catch (error: any) {
          // Handle native module errors gracefully (e.g., if logout happened during call)
          if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
              error?.message?.includes('Unable to find the native shared object') ||
              error?.message?.includes('FunctionCallException')) {
            // User logged out during the call, ignore the error
            return;
          }
          console.warn('Failed to verify avatar file existence', error);
        }
      }
      
      // Final check before setting state - ensure we're still logged in
      if (!tokenRef.current) {
        return;
      }
      
      // Merge: prefer persisted avatar (user uploaded or preset), fallback to server avatar
      // If persisted avatar exists and is a local file (not URL) or preset identifier, use it
      // Otherwise, use server avatar (could be base64, robohash URL, or null)
      const isPersistedLocalFileOrPreset = persistedAvatar && 
        (!persistedAvatar.startsWith('http://') && !persistedAvatar.startsWith('https://'));
      const avatarToUse = isPersistedLocalFileOrPreset
        ? persistedAvatar  // User uploaded avatar or preset - always prefer this
        : (serverAvatar && serverAvatar.startsWith('data:image'))
          ? serverAvatar  // Use base64 from server if local file doesn't exist
          : (response.data.avatar !== null && response.data.avatar !== undefined)
            ? response.data.avatar  // Server has avatar (robohash URL or other) - use it
            : persistedAvatar ?? null;  // Fallback to persisted if server has none
      
      const userWithAvatar: User = {
        ...response.data,
        avatar: avatarToUse
      };
      
      // Final check before updating state
      if (tokenRef.current) {
        setUser(userWithAvatar);
        await saveItem(StorageKeys.USER, userWithAvatar);
      }
    }
  }, [token]);

  const updateProfile = useCallback<AuthContextValue["updateProfile"]>(
    async (updates) => {
      if (!tokenRef.current) {
        Alert.alert("Not authorized", "Please login first.");
        return false;
      }
      const currentToken = tokenRef.current;
      const response = await api.updateProfile(currentToken, updates);
      
      // Check token ref again after async API call
      if (!tokenRef.current) {
        return false;
      }
      
      if (!response.ok) {
        Alert.alert("Unable to update profile", response.message ?? "Try again shortly.");
        return false;
      }
      // Merge user data with avatar from updates (not server response, which might not include it)
      const userWithAvatar: User = {
        ...response.data,
        avatar: updates.avatar !== undefined ? updates.avatar : response.data.avatar
      };
      
      // Final check before updating state
      if (tokenRef.current) {
        setUser(userWithAvatar);
        await saveItem(StorageKeys.USER, userWithAvatar);
        
        // CRITICAL: Also save avatar separately per user ID to persist across app restarts
        // AsyncStorage ensures avatar persists across app restarts and device reboots
        // Always save the avatar from updates (what user sent), not server response
        if (updates.avatar !== undefined && userWithAvatar.id) {
          const avatarsMap = await getItem<Record<string, string | null>>(StorageKeys.USER_AVATARS) ?? {};
          avatarsMap[userWithAvatar.id] = updates.avatar;
          await saveItem(StorageKeys.USER_AVATARS, avatarsMap);
          
          // Sync avatar with server user preferences
          try {
            // Check token ref again before API call
            if (tokenRef.current) {
              if (__DEV__) {
                console.log('🔄 updateProfile - Syncing avatar to user_preferences:', {
                  avatarType: updates.avatar ? (updates.avatar.startsWith('data:image') ? 'base64' : updates.avatar.startsWith('preset:') ? 'preset' : 'other') : 'null',
                  avatarLength: updates.avatar?.length || 0
                });
              }
              const prefResponse = await api.updateUserPreferences({ avatar: updates.avatar ?? undefined }, tokenRef.current);
              if (__DEV__) {
                console.log(prefResponse.ok ? '✅ Avatar synced to user_preferences' : '❌ Failed to sync to user_preferences');
              }
            }
          } catch (error: any) {
            // Handle native module errors gracefully
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('Unable to find the native shared object') ||
                error?.message?.includes('FunctionCallException')) {
              // User logged out during the call, ignore the error
              return true;
            }
            // Server sync failed, but local storage is already saved
            console.warn('Failed to sync avatar to server preferences:', error);
          }
        }
      }
      
      return true;
    },
    [token]
  );

  // Refresh profile when token is available (on login or app load)
  useEffect(() => {
    if (tokenRef.current && user?.id) {
      // Small delay to ensure other initialization completes
      const timeoutId = setTimeout(() => {
        refreshProfile().catch((error) => {
          if (__DEV__) {
            console.warn('Failed to refresh profile on load:', error);
          }
        });
      }, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [token, user?.id, refreshProfile]);

  const changePassword = useCallback<AuthContextValue["changePassword"]>(
    async (currentPassword, newPassword) => {
      if (!token) {
        Alert.alert("Not authorized", "Please login first.");
        return false;
      }
      const response = await api.changePassword(token, currentPassword, newPassword);
      if (!response.ok) {
        Alert.alert("Failed to change password", response.message ?? "Please check your current password and try again.");
        return false;
      }
      return true;
    },
    [token]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      login,
      register,
      logout,
      refreshProfile,
      updateProfile,
      changePassword
    }),
    [isLoading, login, logout, refreshProfile, register, token, updateProfile, user, changePassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export { AuthProvider };

