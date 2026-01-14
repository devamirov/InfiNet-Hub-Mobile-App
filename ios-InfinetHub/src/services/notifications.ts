import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from './api';

// Configure how notifications are handled when app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export interface PushTokenResponse {
  success: boolean;
  token?: string;
  error?: string;
}

/**
 * Request notification permissions
 */
export async function requestNotificationPermissions(): Promise<boolean> {
  try {
    if (!Device.isDevice) {
      if (__DEV__) {
        console.warn('[Notifications] Must use physical device for push notifications');
      }
      return false;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      if (__DEV__) {
        console.warn('[Notifications] Failed to get push token for push notification!');
      }
      return false;
    }

    return true;
  } catch (error) {
    if (__DEV__) {
      console.error('[Notifications] Error requesting permissions:', error);
    }
    return false;
  }
}

/**
 * Get Expo push token with retry logic
 */
export async function getPushToken(retries: number = 3, delay: number = 2000): Promise<string | null> {
  try {
    if (!Device.isDevice) {
      if (__DEV__) {
        console.warn('[Notifications] Must use physical device for push notifications');
      }
      return null;
    }

    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) {
      return null;
    }

    // Try multiple ways to get projectId (for different Expo SDK versions)
    const projectId = 
      Constants.expoConfig?.extra?.eas?.projectId ||
      Constants.manifest2?.extra?.eas?.projectId ||
      Constants.manifest?.extra?.eas?.projectId ||
      '79c3c9b0-a5f5-478a-b4e2-8ce383c10c46'; // Fallback to hardcoded value from app.json

    if (!projectId) {
      if (__DEV__) {
        console.warn('[Notifications] No projectId found in app config');
      }
      return null;
    }

    if (__DEV__) {
      console.log('[Notifications] Getting push token with projectId:', projectId);
    }

    // Retry logic for network errors
    let lastError: any = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const tokenData = await Notifications.getExpoPushTokenAsync({
          projectId: projectId,
        });

        if (tokenData?.data) {
          if (__DEV__ && attempt > 1) {
            console.log(`[Notifications] Push token obtained on attempt ${attempt}`);
          }
          return tokenData.data;
        }
      } catch (error: any) {
        lastError = error;
        
        // Check if it's a network/server error (503, 502, 500, etc.)
        const isNetworkError = 
          error?.message?.includes('503') ||
          error?.message?.includes('502') ||
          error?.message?.includes('500') ||
          error?.message?.includes('Network request failed') ||
          error?.message?.includes('connection termination') ||
          error?.message?.includes('upstream connect error');

        if (isNetworkError && attempt < retries) {
          if (__DEV__) {
            console.warn(`[Notifications] Network error on attempt ${attempt}/${retries}, retrying in ${delay}ms...`);
          }
          // Wait before retrying
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        } else {
          // Not a network error or last attempt, throw it
          throw error;
        }
      }
    }

    // If we get here, all retries failed
    throw lastError;
  } catch (error: any) {
    // More detailed error logging
    const errorMessage = error?.message || 'Unknown error';
    
    // Don't log as error if it's a temporary network issue - just warn
    if (errorMessage.includes('503') || errorMessage.includes('502') || errorMessage.includes('connection termination')) {
      if (__DEV__) {
        console.warn('[Notifications] Temporary network error getting push token. Will retry later:', errorMessage);
      }
    } else {
      if (__DEV__) {
        console.error('[Notifications] Error getting push token:', error);
        if (error?.message) {
          console.error('[Notifications] Error message:', error.message);
        }
      }
    }
    return null;
  }
}

/**
 * Register push token with backend
 */
export async function registerPushToken(token: string, authToken: string | null): Promise<boolean> {
  try {
    const response = await api.registerPushToken(authToken, token);
    return response.ok;
  } catch (error) {
    if (__DEV__) {
      console.error('[Notifications] Error registering push token:', error);
    }
    return false;
  }
}

/**
 * Setup notification listeners
 */
export function setupNotificationListeners(
  onNotificationReceived: (notification: Notifications.Notification) => void,
  onNotificationTapped: (response: Notifications.NotificationResponse) => void
) {
  // Listener for notifications received while app is in foreground
  const receivedListener = Notifications.addNotificationReceivedListener(onNotificationReceived);

  // Listener for when user taps on notification
  const responseListener = Notifications.addNotificationResponseReceivedListener(onNotificationTapped);

  return () => {
    receivedListener.remove();
    responseListener.remove();
  };
}

/**
 * Get notification channel ID for Android
 */
export function getNotificationChannelId(): string {
  return 'infinet-hub-notifications';
}

/**
 * Create notification channel for Android (required for Android 8.0+)
 */
export async function createNotificationChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(getNotificationChannelId(), {
      name: 'InfiNet Hub Notifications',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });
  }
}

