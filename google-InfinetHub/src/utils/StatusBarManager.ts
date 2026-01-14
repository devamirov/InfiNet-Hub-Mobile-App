import { NativeModules, Platform } from "react-native";

const { StatusBarModule } = NativeModules;

export const updateStatusBarColor = (isDark: boolean) => {
  if (Platform.OS === "android" && StatusBarModule) {
    StatusBarModule.setStatusBarColor(isDark);
  }
};

