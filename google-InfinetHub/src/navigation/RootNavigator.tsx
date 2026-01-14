import React, { useEffect, useRef } from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import AppTabs from "./AppTabs";
import LoginScreen from "@screens/LoginScreen";
import RegisterScreen from "@screens/RegisterScreen";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { View, StyleSheet, Animated, Dimensions, Platform } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { getColors } from "@utils/theme";

const screenData = Dimensions.get("screen");
const SCREEN_WIDTH = screenData.width;
const SCREEN_HEIGHT = screenData.height;

type RootStackParamList = {
  Tabs: undefined;
  Login: { showVerification?: boolean; email?: string; verificationCode?: string } | undefined;
  Register: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const RootNavigator = () => {
  const { user, isLoading } = useAuth();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const progress = useRef(new Animated.Value(0)).current;

  // Initialize video player with looping and auto-play
  const player = useVideoPlayer(require("@assets/images/hub.mp4"), (player) => {
    player.loop = true;
    player.muted = true;
    player.play();
  });

  useEffect(() => {
    // Animate once slowly instead of looping
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 4500, // Slow single animation (4.5 seconds)
      useNativeDriver: false
    });

    animation.start();
    return () => {
      animation.stop();
    };
  }, [progress]);

  // Restart video when loader appears and hide splash screen after showing image
  useEffect(() => {
    if (isLoading && player) {
      player.play();
      // Hide splash screen after 2 seconds to ensure the image is visible, then show video loader
      const timer = setTimeout(() => {
        SplashScreen.hideAsync().catch(() => {});
      }, 2000);
      return () => clearTimeout(timer);
    } else if (!isLoading) {
      // If not loading, hide splash screen immediately
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isLoading, player]);

  const animatedWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["5%", "100%"]
  });

  const styles = StyleSheet.create({
    loadingScreen: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      backgroundColor: Platform.OS === 'android' ? "#F5F9FF" : "transparent"
    },
    video: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT
    },
    progressContainer: {
      position: "absolute",
      bottom: 220,
      left: 0,
      right: 0,
      alignItems: "center",
      justifyContent: "center",
      zIndex: 1
    },
    progressTrack: {
      width: 200,
      height: 6,
      borderRadius: 8,
      backgroundColor: `${colors.electricBlue}20`,
      overflow: "hidden"
    },
    progressBar: {
      height: "100%",
      backgroundColor: colors.electricBlue,
      borderRadius: 8
    }
  });

  if (isLoading) {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#F5F9FF" }]} collapsable={false}>
        <StatusBar style="light" hidden={true} translucent={true} />
        <View style={styles.loadingScreen} collapsable={false}>
          <View style={[styles.video, { backgroundColor: "#F5F9FF" }]}>
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              nativeControls={false}
            />
          </View>
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <Animated.View style={[styles.progressBar, { width: animatedWidth }]} />
            </View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {user ? (
        <Stack.Screen name="Tabs" component={AppTabs} />
      ) : (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
        </>
      )}
    </Stack.Navigator>
  );
};

export default RootNavigator;

