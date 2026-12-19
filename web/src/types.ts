export type BatteryStatus = 'ok' | 'medium' | 'low' | 'criticalLow' | 'unknown';

export type MapStyle = 'dark' | 'light' | 'satellite';

export type DeviceIconName =
  | 'tag'
  | 'key'
  | 'backpack'
  | 'bike'
  | 'car'
  | 'wallet'
  | 'luggage'
  | 'laptop'
  | 'pet'
  | 'watch'
  | 'camera'
  | 'headphones';

export interface Device {
  id: string;
  numericId: number;
  name: string;
  privateKey: string; // base64 28-byte P-224 private scalar
  additionalKeys: string[]; // optional rolling P-224 private keys
  color: string; // hex color, e.g. '#22c55e'
  icon: DeviceIconName;
  isActive: boolean;
  createdAt: number;
}

export interface LocationReport {
  hash: string; // deduplication key (raw payload base64)
  deviceId: string;
  latitude: number;
  longitude: number;
  accuracy: number; // horizontal accuracy in meters
  confidence: number;
  timestamp: number; // Unix ms
  batteryStatus: BatteryStatus;
}

export interface EndpointConfig {
  url: string;
  username: string;
  password: string;
}

export interface AppPreferences {
  mapStyle: MapStyle;
  historyDays: number; // 1..7
  autoRefreshMinutes: number; // 0 (off), 1, 5, 15
  showAccuracyCircle: boolean;
  showTrail: boolean;
}

export interface MaclessDeviceDTO {
  id: number;
  colorComponents: number[];
  name: string;
  privateKey: string;
  icon: string;
  isActive?: boolean;
  isDeployed?: boolean;
  additionalKeys?: string[];
}

export interface DerivedKeyInfo {
  privateKeyBase64: string;
  advKeyBytes: Uint8Array;
  advKeyBase64: string;
  hashedAdvKeyBase64: string;
  bleMac: string;
}

export interface GeneratedKeyBundle {
  device: Device;
  keyInfos: DerivedKeyInfo[];
  keyfileBytes: Uint8Array;
  devicesJson: string;
  keysTxt: string;
}

export interface UserCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}
