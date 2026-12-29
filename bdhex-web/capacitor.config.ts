import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Same applicationId as the legacy Kotlin app so a signed web APK can
  // install over it as an update (signing key handled in CI).
  appId: 'com.bdhex.game',
  appName: 'BD Hex',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    // Edge-to-edge: the WebView draws behind system bars; CSS
    // env(safe-area-inset-*) keeps controls/content clear of them.
    backgroundColor: '#0b1d26',
  },
};

export default config;
