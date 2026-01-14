import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { StorageKeys, getItem, saveItem } from "@store/storage";
import { updateStatusBarColor } from "@utils/StatusBarManager";

type ThemeContextType = {
  isDark: boolean;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [isDark, setIsDark] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Load theme preference from storage on mount
  useEffect(() => {
    const loadTheme = async () => {
      try {
        const savedTheme = await getItem<boolean>(StorageKeys.THEME_MODE);
        if (savedTheme !== null) {
          setIsDark(savedTheme);
          // Update status bar immediately when theme loads
          updateStatusBarColor(savedTheme);
        } else {
          // Default to light mode, update status bar
          updateStatusBarColor(false);
        }
      } catch (error) {
        if (__DEV__) {
          console.warn("Failed to load theme preference", error);
        }
        // Default to light mode on error
        updateStatusBarColor(false);
      } finally {
        setIsLoading(false);
      }
    };

    loadTheme();
  }, []);

  // Toggle theme and persist to storage
  const toggleTheme = async () => {
    const newTheme = !isDark;
    setIsDark(newTheme);
    // Update status bar immediately when theme toggles
    updateStatusBarColor(newTheme);
    try {
      await saveItem<boolean>(StorageKeys.THEME_MODE, newTheme);
    } catch (error) {
      if (__DEV__) {
        console.warn("Failed to save theme preference", error);
      }
    }
  };

  // Don't render children until theme is loaded to avoid flash
  if (isLoading) {
    return null;
  }

  return (
    <ThemeContext.Provider value={{ isDark, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
