import { decryptFindMyReport, getAllDeviceKeys } from './crypto';
import type { Device, EndpointConfig, LocationReport } from '../types';

export interface EndpointStatusResult {
  ok: boolean;
  statusCode: number;
  message: string;
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function buildAuthHeader(config: EndpointConfig): string | null {
  const user = config.username.trim();
  const pass = config.password.trim();
  if (!user && !pass) return null;
  const bytes = new TextEncoder().encode(`${user}:${pass}`);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `Basic ${btoa(bin)}`;
}

export async function testEndpointConnection(
  config: EndpointConfig
): Promise<EndpointStatusResult> {
  const url = normalizeUrl(config.url);
  if (!url) {
    return { ok: false, statusCode: 0, message: 'Enter your Railway/Docker endpoint URL.' };
  }

  const headers: Record<string, string> = {};
  const auth = buildAuthHeader(config);
  if (auth) headers['Authorization'] = auth;

  try {
    const res = await fetch(`${url}/`, { method: 'GET', headers });
    if (res.status === 401) {
      return {
        ok: false,
        statusCode: 401,
        message: 'Authentication failed (401). Check your endpoint username & password.',
      };
    }
    const text = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        message: `Endpoint returned HTTP ${res.status}: ${text.slice(0, 140)}`,
      };
    }
    return { ok: true, statusCode: res.status, message: text.trim() || 'Connected!' };
  } catch (err) {
    return {
      ok: false,
      statusCode: 0,
      message: `Network / CORS error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

interface RawBackendReport {
  id: string;
  payload: string;
  statusCode?: number;
}

export interface FetchReportsResult {
  reports: LocationReport[];
  rawCount: number;
  failedDecryptCount: number;
}

export async function fetchReportsForDevices(
  devices: Device[],
  days: number,
  config: EndpointConfig
): Promise<FetchReportsResult> {
  const url = normalizeUrl(config.url);
  if (!url) throw new Error('Endpoint URL is not configured. Open Settings to connect your backend.');

  const activeDevices = devices.filter((d) => d.isActive);
  if (activeDevices.length === 0) {
    return { reports: [], rawCount: 0, failedDecryptCount: 0 };
  }

  // Map hashedAdvKey -> { deviceId, privateKey }
  const hashLookup = new Map<string, { deviceId: string; privateKey: string }>();
  for (const device of activeDevices) {
    for (const keyInfo of getAllDeviceKeys(device)) {
      hashLookup.set(keyInfo.hashedAdvKeyBase64, {
        deviceId: device.id,
        privateKey: keyInfo.privateKeyBase64,
      });
    }
  }

  const ids = Array.from(hashLookup.keys());
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const auth = buildAuthHeader(config);
  if (auth) headers['Authorization'] = auth;

  const res = await fetch(`${url}/`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids, days }),
  });

  if (res.status === 401) {
    throw new Error('Authentication failed (401). Verify your endpoint username and password in Settings.');
  }
  if (!res.ok) {
    throw new Error(`Backend request failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { results?: RawBackendReport[] };
  const rawResults = Array.isArray(data.results) ? data.results : [];

  const reports: LocationReport[] = [];
  let failedDecryptCount = 0;

  await Promise.all(
    rawResults.map(async (entry) => {
      const owner = hashLookup.get(entry.id);
      if (!owner || !entry.payload) return;
      try {
        const decrypted = await decryptFindMyReport(
          entry.payload,
          owner.privateKey,
          owner.deviceId
        );
        reports.push(decrypted);
      } catch {
        failedDecryptCount++;
      }
    })
  );

  return {
    reports,
    rawCount: rawResults.length,
    failedDecryptCount,
  };
}

// Polite cached reverse-geocoding via OpenStreetMap Nominatim
const GEOCODE_CACHE_KEY = 'tagradar_geocode_cache_v1';
let lastGeocodeRequestAt = 0;

function loadGeocodeCache(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(GEOCODE_CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveGeocodeCache(cache: Record<string, string>) {
  try {
    const entries = Object.entries(cache).slice(-250);
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota errors
  }
}

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cache = loadGeocodeCache();
  if (cache[key]) return cache[key];

  // Respect Nominatim 1 req/sec rate limit
  const now = Date.now();
  const waitMs = Math.max(0, 1100 - (now - lastGeocodeRequestAt));
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
  lastGeocodeRequestAt = Date.now();

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=17`,
      {
        headers: {
          Accept: 'application/json',
        },
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      display_name?: string;
      address?: {
        road?: string;
        neighbourhood?: string;
        suburb?: string;
        city?: string;
        town?: string;
        village?: string;
        state?: string;
      };
    };
    const a = json.address;
    const parts = [
      a?.road,
      a?.neighbourhood || a?.suburb,
      a?.city || a?.town || a?.village,
    ].filter(Boolean);
    const label = parts.length > 0 ? parts.join(', ') : json.display_name?.split(',').slice(0, 3).join(', ') || null;
    if (label) {
      cache[key] = label;
      saveGeocodeCache(cache);
    }
    return label;
  } catch {
    return null;
  }
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters: number): string {
  if (meters < 50) return 'Right here';
  if (meters < 1000) return `${Math.round(meters)} m away`;
  if (meters < 10000) return `${(meters / 1000).toFixed(2)} km away`;
  return `${(meters / 1000).toFixed(1)} km away`;
}

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function getFreshnessLevel(timestampMs?: number): 'live' | 'recent' | 'stale' | 'unknown' {
  if (!timestampMs) return 'unknown';
  const ageMin = (Date.now() - timestampMs) / 60000;
  if (ageMin <= 30) return 'live';
  if (ageMin <= 180) return 'recent';
  return 'stale';
}
