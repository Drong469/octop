import { request } from "../request";

export interface StorageBucket {
  key: string;
  bytes: number;
}

export interface StorageSettings {
  total_bytes: number;
  buckets: StorageBucket[];
  disk_total_bytes: number;
  disk_used_bytes: number;
  disk_free_bytes: number;
  default_root: string | null;
  effective_default_root: string;
  is_desktop: boolean;
}

export type ProxyMode = "direct" | "system" | "manual";

export interface NetworkSettings {
  mode: ProxyMode;
  url: string;
  env: Record<string, string>;
  is_desktop: boolean;
}

export const appSettingsApi = {
  getNetwork: () => request<NetworkSettings>("/settings/network"),
  putNetwork: (mode: ProxyMode, url: string) =>
    request<NetworkSettings>("/settings/network", {
      method: "PUT",
      body: JSON.stringify({ mode, url }),
    }),
  getStorage: () => request<StorageSettings>("/settings/storage"),
  putStorage: (defaultRoot: string | null) =>
    request<StorageSettings>("/settings/storage", {
      method: "PUT",
      body: JSON.stringify({ default_root: defaultRoot }),
    }),
  openStorage: (target: "app" | "workspace_root") =>
    request<{ ok: boolean }>("/settings/storage/open", {
      method: "POST",
      body: JSON.stringify({ target }),
    }),
};
