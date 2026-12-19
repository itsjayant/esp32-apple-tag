import { describe, it, expect } from 'vitest';
import { sha256 } from '@noble/hashes/sha2';
import {
  base64ToBytes,
  bytesToBase64,
  decryptFindMyReport,
  deriveKeyInfo,
  generateFindMyKeys,
  p224,
} from './crypto';

async function buildSyntheticFindMyPayload(
  advPrivBase64: string,
  lat: number,
  lon: number,
  accuracy: number,
  status: number,
  timestampSec: number,
  confidence: number,
  extraByte = false
): Promise<string> {
  const privBytes = base64ToBytes(advPrivBase64);
  const advPubUncompressed = p224.getPublicKey(privBytes, false);

  const ephPriv = p224.utils.randomPrivateKey();
  const ephPubUncompressed = p224.getPublicKey(ephPriv, false); // 57 bytes

  const shared = p224.getSharedSecret(ephPriv, advPubUncompressed, true).slice(1, 29);
  const counter = new Uint8Array([0, 0, 0, 1]);
  const kdfInput = new Uint8Array(shared.length + 4 + ephPubUncompressed.length);
  kdfInput.set(shared, 0);
  kdfInput.set(counter, shared.length);
  kdfInput.set(ephPubUncompressed, shared.length + 4);
  const derived = sha256(kdfInput);

  const aesKey = await crypto.subtle.importKey(
    'raw',
    derived.slice(0, 16),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const plain = new Uint8Array(10);
  const pv = new DataView(plain.buffer);
  pv.setInt32(0, Math.round(lat * 10_000_000), false);
  pv.setInt32(4, Math.round(lon * 10_000_000), false);
  pv.setUint8(8, accuracy);
  pv.setUint8(9, status);

  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: derived.slice(16, 32), tagLength: 128 },
      aesKey,
      plain
    )
  );

  const appleTime = timestampSec - 978307200;
  const header = new Uint8Array(extraByte ? 6 : 5);
  const hv = new DataView(header.buffer);
  hv.setInt32(0, appleTime, false);
  if (extraByte) {
    hv.setUint8(4, 0x01); // extra byte stripped when length > 88
    hv.setUint8(5, confidence);
  } else {
    hv.setUint8(4, confidence);
  }

  const payload = new Uint8Array(header.length + ephPubUncompressed.length + encrypted.length);
  payload.set(header, 0);
  payload.set(ephPubUncompressed, header.length);
  payload.set(encrypted, header.length + ephPubUncompressed.length);

  return bytesToBase64(payload);
}

describe('Find My P-224 crypto', () => {
  it('generates valid keyfile binary, _devices.json, and avoids "/" in hashed key prefix', () => {
    const bundle = generateFindMyKeys('TestTag', 3, '#22c55e', 'tag');
    expect(bundle.keyInfos).toHaveLength(3);
    expect(bundle.keyfileBytes.length).toBe(1 + 3 * 28);
    expect(bundle.keyfileBytes[0]).toBe(3);

    for (const info of bundle.keyInfos) {
      expect(info.advKeyBytes.length).toBe(28);
      expect(info.hashedAdvKeyBase64.slice(0, 7)).not.toContain('/');
      expect(info.bleMac).toMatch(/^[C-F][0-9A-F](:[0-9A-F]{2}){5}$/);
    }

    const parsed = JSON.parse(bundle.devicesJson);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('TestTag');
    expect(parsed[0].additionalKeys).toHaveLength(2);
  });

  it('decrypts standard 88-byte and extended 89-byte Find My reports accurately', async () => {
    const bundle = generateFindMyKeys('BenchTag', 1, '#3b82f6', 'key');
    const priv = bundle.device.privateKey;
    const keyInfo = deriveKeyInfo(priv);
    expect(keyInfo.advKeyBytes.length).toBe(28);

    const ts = 1797668220; // Dec 19, 2026
    for (const extraByte of [false, true]) {
      const payload = await buildSyntheticFindMyPayload(
        priv,
        12.9146,
        77.6115,
        24,
        0x20, // battery ok flag
        ts,
        3,
        extraByte
      );

      const report = await decryptFindMyReport(payload, priv, bundle.device.id);
      expect(report.latitude).toBeCloseTo(12.9146, 5);
      expect(report.longitude).toBeCloseTo(77.6115, 5);
      expect(report.accuracy).toBe(24);
      expect(report.confidence).toBe(3);
      expect(report.timestamp).toBe(ts * 1000);
      expect(report.batteryStatus).toBe('ok');
    }
  });
});
