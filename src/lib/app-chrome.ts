import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface AppChromePlugin {
  setTheme(options: { dark: boolean }): Promise<void>;
  hasFirebaseMessaging(): Promise<{
    available: boolean;
    supportsChannels: boolean;
    supportsPrivatePreview?: boolean;
  }>;
  addListener(
    event: "startupNotificationGrant",
    listener: () => void,
  ): Promise<PluginListenerHandle>;
  readStartupNotificationGrant(): Promise<{ pending: boolean }>;
  consumeStartupNotificationGrant(): Promise<void>;
  prepareNotificationPreview(options: { userId: string }): Promise<{ audience: string }>;
  clearNotificationPreview(): Promise<void>;
}

export const AppChrome = registerPlugin<AppChromePlugin>("AppChrome");
