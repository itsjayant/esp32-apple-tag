import { createCurve } from '@noble/curves/_shortw_utils';
import { Field } from '@noble/curves/abstract/modular';
import { sha224, sha256 } from '@noble/hashes/sha2';
import type {
  BatteryStatus,
  DerivedKeyInfo,
  Device,
  DeviceIconName,
  GeneratedKeyBundle,
  LocationReport,
  MaclessDeviceDTO,
} from '../types';

// NIST P-224 (secp224r1) — FIPS 186-4 / SEC 2 domain parameters
const P224_CURVE = {
  p: BigInt('0xffffffffffffffffffffffffffffffff000000000000000000000001'),
  n: BigInt('0xffffffffffffffffffffffffffff16a2e0b8f03e13dd29455c5c2a3d'),
  h: BigInt(1),
  a: BigInt('0xfffffffffffffffffffffffffffffffefffffffffffffffffffffffe'),
  b: BigInt('0xb4050a850c04b3abf54132565044b0b7d7bfd8ba270b39432355ffb4'),
  Gx: BigInt('0xb70e0cbd6bb4bf7f321390b94a03c1d356c21122343280d6115c1d21'),
  Gy: BigInt('0xbd376388b5f723fb4c22dfe6cd4375a05a07476444d5819985007e34'),
};

export const p224 = createCurve(
  { ...P224_CURVE, Fp: Field(P224_CURVE.p), lowS: false },
  sha224
);

const APPLE_EPOCH_OFFSET_SEC = 978307200; // 2001-01-01T00:00:00Z
const POINT_CORRECTION = 0xffffffff / 10000000;

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function padLeftBytes(bytes: Uint8Array, length: number): Uint8Array {
  if (bytes.length === length) return bytes;
  if (bytes.length > length) return bytes.slice(bytes.length - length);
  const out = new Uint8Array(length);
  out.set(bytes, length - bytes.length);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function deriveKeyInfo(privateKeyBase64: string): DerivedKeyInfo {
  const rawPriv = padLeftBytes(base64ToBytes(privateKeyBase64), 28);
  // Compressed P-224 public key is 29 bytes: [0x02|0x03, ...x(28)]
  const compressedPub = p224.getPublicKey(rawPriv, true);
  const advKeyBytes = compressedPub.slice(1, 29);
  const advKeyBase64 = bytesToBase64(advKeyBytes);
  const hashedAdvKeyBase64 = bytesToBase64(sha256(advKeyBytes));

  const macBytes = new Uint8Array(6);
  macBytes[0] = advKeyBytes[0] | 0xc0;
  macBytes.set(advKeyBytes.slice(1, 6), 1);
  const bleMac = Array.from(macBytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');

  return {
    privateKeyBase64: bytesToBase64(rawPriv),
    advKeyBytes,
    advKeyBase64,
    hashedAdvKeyBase64,
    bleMac,
  };
}

export function getAllDeviceKeys(device: Device): DerivedKeyInfo[] {
  const keys = [device.privateKey, ...(device.additionalKeys || [])].filter(Boolean);
  const unique = Array.from(new Set(keys));
  return unique.map(deriveKeyInfo);
}

function ansiX963Kdf(sharedSecret: Uint8Array, ephemeralKey: Uint8Array): Uint8Array {
  const counter = new Uint8Array([0x00, 0x00, 0x00, 0x01]);
  return sha256(concatBytes(sharedSecret, counter, ephemeralKey));
}

function correctCoordinate(coord: number, threshold: number): number {
  let c = coord;
  if (c > threshold) c -= POINT_CORRECTION;
  if (c < -threshold) c += POINT_CORRECTION;
  return c;
}

function parseBatteryStatus(status: number): BatteryStatus {
  // Matches Macless-Haystack's accessory_battery / decrypt_reports decoding
  if ((status & 0x20) !== 0 || status > 0) {
    switch (status >> 6) {
      case 0:
        return 'ok';
      case 1:
        return 'medium';
      case 2:
        return 'low';
      case 3:
        return 'criticalLow';
      default:
        return 'unknown';
    }
  }
  return 'unknown';
}

export async function decryptFindMyReport(
  payloadBase64: string,
  privateKeyBase64: string,
  deviceId: string
): Promise<LocationReport> {
  let payloadData = base64ToBytes(payloadBase64);

  // Older/extended Apple reports (>88 bytes) insert an extra byte at index 4
  if (payloadData.length > 88) {
    payloadData = concatBytes(payloadData.slice(0, 4), payloadData.slice(5));
  }

  if (payloadData.length < 88) {
    throw new Error(`Invalid Find My payload length: ${payloadData.length}`);
  }

  const headerView = new DataView(
    payloadData.buffer,
    payloadData.byteOffset,
    payloadData.byteLength
  );
  const seenSeconds = headerView.getInt32(0, false);
  const timestamp = (seenSeconds + APPLE_EPOCH_OFFSET_SEC) * 1000;
  const confidence = payloadData[4];

  const ephemeralKeyBytes = payloadData.slice(5, 62); // 57-byte uncompressed P-224 point
  const encData = payloadData.slice(62, 72); // 10-byte ciphertext
  const tag = payloadData.slice(72); // 16-byte AES-GCM tag

  const privBytes = padLeftBytes(base64ToBytes(privateKeyBase64), 28);
  // getSharedSecret with compressed=true returns [prefix, ...x(28)]
  const sharedPoint = p224.getSharedSecret(privBytes, ephemeralKeyBytes, true);
  const sharedSecretX = sharedPoint.slice(1, 29);

  const derivedKey = ansiX963Kdf(sharedSecretX, ephemeralKeyBytes);
  const aesKeyBytes = derivedKey.slice(0, 16);
  const ivBytes = derivedKey.slice(16, 32);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    aesKeyBytes as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  const cipherWithTag = concatBytes(encData, tag);
  const plainBuffer = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: ivBytes as BufferSource,
      tagLength: tag.length * 8,
    },
    cryptoKey,
    cipherWithTag as BufferSource
  );

  const plain = new Uint8Array(plainBuffer);
  const plainView = new DataView(plain.buffer, plain.byteOffset, plain.byteLength);

  const rawLat = plainView.getInt32(0, false) / 10000000.0;
  const rawLon = plainView.getInt32(4, false) / 10000000.0;
  const accuracy = plainView.getUint8(8);
  const status = plainView.getUint8(9);

  const latitude = correctCoordinate(rawLat, 90);
  const longitude = correctCoordinate(rawLon, 180);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    throw new Error('Decrypted coordinates out of valid range');
  }

  return {
    hash: payloadBase64,
    deviceId,
    latitude,
    longitude,
    accuracy,
    confidence,
    timestamp,
    batteryStatus: parseBatteryStatus(status),
  };
}

export function hexToColorComponents(hex: string): number[] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [Number(r.toFixed(3)), Number(g.toFixed(3)), Number(b.toFixed(3)), 1];
}

export function colorComponentsToHex(components?: number[]): string {
  if (!components || components.length < 3) return '#22c55e';
  const toHex = (v: number) => {
    const clamped = Math.max(0, Math.min(255, Math.round((v <= 1 ? v * 255 : v))));
    return clamped.toString(16).padStart(2, '0');
  };
  return `#${toHex(components[0])}${toHex(components[1])}${toHex(components[2])}`;
}

export function deviceToMaclessDTO(device: Device): MaclessDeviceDTO {
  return {
    id: device.numericId,
    colorComponents: hexToColorComponents(device.color),
    name: device.name,
    privateKey: device.privateKey,
    icon: device.icon,
    isActive: device.isActive,
    additionalKeys: device.additionalKeys,
  };
}

export function generateFindMyKeys(
  name: string,
  count: number,
  color: string,
  icon: DeviceIconName
): GeneratedKeyBundle {
  const clampedCount = Math.max(1, Math.min(50, Math.floor(count)));
  const keyInfos: DerivedKeyInfo[] = [];

  while (keyInfos.length < clampedCount) {
    const priv = p224.utils.randomPrivateKey();
    const info = deriveKeyInfo(bytesToBase64(priv));
    // Same constraint as generate_keys.py: avoid '/' in first 7 base64 chars of hashed pubkey
    if (info.hashedAdvKeyBase64.slice(0, 7).includes('/')) {
      continue;
    }
    keyInfos.push(info);
  }

  // Binary keyfile: 1-byte count + N * 28-byte advertisement keys
  const keyfileBytes = new Uint8Array(1 + clampedCount * 28);
  keyfileBytes[0] = clampedCount;
  keyInfos.forEach((info, idx) => {
    keyfileBytes.set(info.advKeyBytes, 1 + idx * 28);
  });

  // Matches generate_keys.py convention: last key is leading privateKey, earlier ones are additionalKeys
  const leadingKey = keyInfos[keyInfos.length - 1].privateKeyBase64;
  const additionalKeys = keyInfos.slice(0, -1).map((k) => k.privateKeyBase64);
  const numericId = Math.floor(Math.random() * 10_000_000);

  const device: Device = {
    id: crypto.randomUUID(),
    numericId,
    name: name.trim() || 'ESP32C3_Tag',
    privateKey: leadingKey,
    additionalKeys,
    color,
    icon,
    isActive: true,
    createdAt: Date.now(),
  };

  const dto = deviceToMaclessDTO(device);
  const devicesJson = JSON.stringify([dto], null, 2);

  const keysTxt = keyInfos
    .map(
      (k) =>
        `Private key: ${k.privateKeyBase64}\nAdvertisement key: ${k.advKeyBase64}\nHashed adv key: ${k.hashedAdvKeyBase64}\n`
    )
    .join('\n');

  return {
    device,
    keyInfos,
    keyfileBytes,
    devicesJson,
    keysTxt,
  };
}
