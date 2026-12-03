import type { CapacitorConfig } from '@capacitor/cli';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// ⚠️ process.cwd(), not import.meta.url: Capacitor's CLI loads this file without ESM support.
// Every caller runs from the repo root.
const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf-8'));

// Shared with the app (startupHealth.ts): its safety-net delay must fire before appReadyTimeout.
const otaTiming = JSON.parse(readFileSync(join(process.cwd(), 'ota-timing.json'), 'utf-8'));

const config: CapacitorConfig = {
  appId: 'com.appgyver.i360',
  appName: 'i360إ',
  webDir: 'dist',
  plugins: {
    SplashScreen: {
      launchShowDuration: 3000,
      launchAutoHide: true,
      backgroundColor: '#FAF7F2',
      showSpinner: false,
    },
    // OtaKit: the plugin's recommended policies. appReadyTimeout must outlast one full data load
    // (dataSource.ts's fetchWithRetry); App.tsx's notifyAppReady() pairs with it.
    // ⚠️ `channel` only when OTA_CHANNEL is set (test builds: docs/CONTRIBUTING.md, Test builds); a
    // real build omits the key — never the string "base". runtimeVersion: ARCHITECTURE.md §10.
    OtaKit: {
      appId: '423c89c7-e4c3-40e9-891a-e9f6bfe27386',
      ...(process.env.OTA_CHANNEL ? { channel: process.env.OTA_CHANNEL } : {}),
      runtimeVersion: pkg.version,
      appReadyTimeout: otaTiming.appReadyTimeoutMs,
      launchPolicy: 'apply-staged',
      resumePolicy: 'shadow',
      runtimePolicy: 'immediate',
    },
  },
};

export default config;
