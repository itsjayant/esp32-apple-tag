import { colorComponentsToHex, deriveKeyInfo, deviceToMaclessDTO } from './crypto';
import type {
  AppPreferences,
  Device,
  DeviceIconName,
  EndpointConfig,
  LocationReport,
  MaclessDeviceDTO,
} from '../types';

const DEVICES_KEY = 'tagradar_devices_v1';
const ENDPOINT_KEY = 'tagradar_endpoint_v1';
const REPORTS_KEY = 'tagradar_reports_v1';
const PREFS_KEY = 'tagradar_prefs_v1';

const VALID_ICONS: DeviceIconName[] = [
  'tag',
  'key',
  'backpack',
  'bike',
  'car',
  'wallet',
  'luggage',
  'laptop',
  'pet',
  'watch',
  'camera',
  'headphones',
];

export const DEFAULT_PREFERENCES: AppPreferences = {
  mapStyle: 'dark',
  historyDays: 7,
  autoRefreshMinutes: 5,
  showAccuracyCircle: true,
  showTrail: true,
};

export const DEFAULT_ENDPOINT: EndpointConfig = {
  url: '',
  username: '',
  password: '',
};

export function loadDevices(): Device[] {
  try {
    const raw = localStorage.getItem(DEVICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDevices(devices: Device[]) {
  localStorage.setItem(DEVICES_KEY, JSON.stringify(devices));
}

export function loadEndpointConfig(): EndpointConfig {
  try {
    const raw = localStorage.getItem(ENDPOINT_KEY);
    if (!raw) return DEFAULT_ENDPOINT;
    return { ...DEFAULT_ENDPOINT, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_ENDPOINT;
  }
}

export function saveEndpointConfig(config: EndpointConfig) {
  localStorage.setItem(ENDPOINT_KEY, JSON.stringify(config));
}

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: AppPreferences) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function loadReports(): LocationReport[] {
  try {
    const raw = localStorage.getItem(REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReports(reports: LocationReport[]) {
  // Retain last 7 days max and deduplicate by hash+deviceId
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const deduped = mergeReports([], reports).filter((r) => r.timestamp >= cutoff);
  try {
    localStorage.setItem(REPORTS_KEY, JSON.stringify(deduped));
  } catch {
    // Trim oldest if storage quota exceeded
    localStorage.setItem(REPORTS_KEY, JSON.stringify(deduped.slice(0, 1500)));
  }
}

export function mergeReports(
  existing: LocationReport[],
  incoming: LocationReport[]
): LocationReport[] {
  const byKey = new Map<string, LocationReport>();
  for (const r of [...existing, ...incoming]) {
    byKey.set(`${r.deviceId}:${r.hash}`, r);
  }
  return Array.from(byKey.values()).sort((a, b) => b.timestamp - a.timestamp);
}

export function parseMaclessDevicesJson(jsonText: string): Device[] {
  const parsed = JSON.parse(jsonText) as MaclessDeviceDTO | MaclessDeviceDTO[];
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const devices: Device[] = [];

  for (const item of list) {
    if (!item || typeof item.privateKey !== 'string' || !item.privateKey.trim()) {
      continue;
    }
    // Validate P-224 key derivation immediately
    deriveKeyInfo(item.privateKey);
    const additional = Array.isArray(item.additionalKeys)
      ? item.additionalKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
      : [];
    additional.forEach((k) => deriveKeyInfo(k));

    const iconCandidate = (item.icon || '').toLowerCase() as DeviceIconName;
    const icon: DeviceIconName = VALID_ICONS.includes(iconCandidate) ? iconCandidate : 'tag';

    devices.push({
      id: crypto.randomUUID(),
      numericId: typeof item.id === 'number' ? item.id : Math.floor(Math.random() * 10_000_000),
      name: (item.name || 'Imported Tag').trim(),
      privateKey: item.privateKey.trim(),
      additionalKeys: additional,
      color: colorComponentsToHex(item.colorComponents),
      icon,
      isActive: item.isActive ?? item.isDeployed ?? true,
      createdAt: Date.now(),
    });
  }

  if (devices.length === 0) {
    throw new Error('No valid Find My devices found in JSON file.');
  }
  return devices;
}

export function exportDevicesToMaclessJson(devices: Device[]): string {
  return JSON.stringify(devices.map(deviceToMaclessDTO), null, 2);
}

export function triggerFileDownload(filename: string, content: string | Uint8Array, mime: string) {
  const part: BlobPart =
    typeof content === 'string' ? content : (content as unknown as BlobPart);
  const blob = new Blob([part], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
