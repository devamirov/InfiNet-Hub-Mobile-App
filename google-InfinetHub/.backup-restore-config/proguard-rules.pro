# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# React Native Core
-keep,allowobfuscation @interface com.facebook.proguard.annotations.DoNotStrip
-keep,allowobfuscation @interface com.facebook.proguard.annotations.KeepGettersAndSetters
-keep,allowobfuscation @interface com.facebook.common.internal.DoNotStrip
-keep,allowobfuscation @interface com.facebook.jni.annotations.DoNotStrip
-keep @com.facebook.proguard.annotations.DoNotStrip class *
-keep @com.facebook.common.internal.DoNotStrip class *
-keep @com.facebook.jni.annotations.DoNotStrip class *
-keepclassmembers class * {
    @com.facebook.proguard.annotations.DoNotStrip *;
    @com.facebook.common.internal.DoNotStrip *;
    @com.facebook.jni.annotations.DoNotStrip *;
}
-keepclassmembers @com.facebook.proguard.annotations.KeepGettersAndSetters class * {
  void set*(***);
  *** get*();
}

# React Native
-keep class com.facebook.react.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.react.bridge.** { *; }
-keep class com.facebook.react.uimanager.** { *; }
-keep class com.facebook.react.views.** { *; }
-keep class com.facebook.react.modules.** { *; }

# React Native TurboModules
-keep class com.facebook.react.turbomodule.** { *; }
-keep interface com.facebook.react.turbomodule.core.interfaces.** { *; }

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep interface com.swmansion.reanimated.** { *; }

# Expo Core
-keepclassmembers class * {
  @expo.modules.core.interfaces.DoNotStrip *;
  @expo.modules.core.interfaces.ExpoProp *;
}
-keep @expo.modules.core.interfaces.DoNotStrip class *
-keep @expo.modules.core.interfaces.ExpoProp class *
-keep class expo.modules.** { *; }
-keep interface expo.modules.** { *; }

# Expo SplashScreen
-keep class expo.modules.splashscreen.** { *; }
-keep class expo.modules.splashscreen.SplashScreenManager { *; }

# All Expo modules (comprehensive list)
-keep class expo.modules.av.** { *; }
-keep class expo.modules.clipboard.** { *; }
-keep class expo.modules.constants.** { *; }
-keep class expo.modules.device.** { *; }
-keep class expo.modules.documentpicker.** { *; }
-keep class expo.modules.filesystem.** { *; }
-keep class expo.modules.imagemanipulator.** { *; }
-keep class expo.modules.imagepicker.** { *; }
-keep class expo.modules.medialibrary.** { *; }
-keep class expo.modules.notifications.** { *; }
-keep class expo.modules.print.** { *; }
-keep class expo.modules.sharing.** { *; }
-keep class expo.modules.video.** { *; }

# Keep native methods (critical for JNI)
-keepclasseswithmembernames class * {
    native <methods>;
}

# Keep classes that are accessed via reflection
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Hermes JavaScript Engine
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.hermes.reactexecutor.** { *; }
-keep class com.facebook.jni.** { *; }

# Main application classes
-keep class services.infinet.hub.MainActivity { *; }
-keep class services.infinet.hub.MainApplication { *; }
-keep class services.infinet.hub.** { *; }

# React Native View Managers
-keep class * extends com.facebook.react.uimanager.ViewManager {
    <init>(...);
}
-keep class * extends com.facebook.react.uimanager.SimpleViewManager {
    <init>(...);
}

# React Native Native Modules
-keep class * implements com.facebook.react.bridge.NativeModule {
    <init>(...);
}

# Keep ReactPackage implementations
-keep class * implements com.facebook.react.ReactPackage {
    <init>(...);
}

# Keep method names for JavaScript bridge
-keepclassmembers class * {
    @com.facebook.react.bridge.ReactMethod *;
}

# Keep annotations
-keepattributes *Annotation*
-keepattributes Signature
-keepattributes Exceptions
-keepattributes InnerClasses
-keepattributes EnclosingMethod

# Keep source file names and line numbers for crash reports
-keepattributes SourceFile,LineNumberTable

# Keep custom view constructors
-keepclasseswithmembers class * {
    public <init>(android.content.Context, android.util.AttributeSet);
}

-keepclasseswithmembers class * {
    public <init>(android.content.Context, android.util.AttributeSet, int);
}

# OkHttp (used by various libraries)
-keep class okhttp3.** { *; }
-keep interface okhttp3.** { *; }
-dontwarn okhttp3.**

# Gson (if used)
-keepattributes Signature
-keepattributes *Annotation*
-dontwarn sun.misc.**
-keep class com.google.gson.** { *; }
-keep class * implements com.google.gson.TypeAdapter
-keep class * implements com.google.gson.TypeAdapterFactory
-keep class * implements com.google.gson.JsonSerializer
-keep class * implements com.google.gson.JsonDeserializer

# React Native Gesture Handler
-keep class com.swmansion.gesturehandler.** { *; }

# React Native Safe Area Context
-keep class com.th3rdwave.safeareacontext.** { *; }

# React Native Screens
-keep class com.swmansion.rnscreens.** { *; }

# React Native SVG
-keep class com.horcrux.svg.** { *; }

# React Native Async Storage
-keep class com.reactnativecommunity.asyncstorage.** { *; }

# React Native View Shot
-keep class fr.greweb.reactnativeviewshot.** { *; }

# React Native Get Random Values
-keep class org.linusu.** { *; }

# React Native QR Code SVG
-keep class svg.** { *; }

# React Native Community DateTimePicker
-keep class com.reactcommunity.rndatetimepicker.** { *; }

# Keep enums
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}

# Prevent obfuscation of classes with native methods
-keepclasseswithmembernames,includedescriptorclasses class * {
    native <methods>;
}

# Keep JavaScript interface for WebView
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Add any project specific keep options here:












