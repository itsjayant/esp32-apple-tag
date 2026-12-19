import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTagRadarServer } from './server.mjs';

describe('TagRadar Auth & Encrypted Vault API', () => {
  let server;
  let baseUrl;
  let tmpDir;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tagradar-test-'));
    const created = createTagRadarServer({ dataDir: tmpDir });
    server = created.server;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves /health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok\n');
  });

  it('registers, persists encrypted vault, isolates users, and logs out cleanly', async () => {
    // Register User A
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'jayant', password: 'secret-password-1' }),
    });
    expect(regA.status).toBe(201);
    const cookieA = regA.headers.get('set-cookie').split(';')[0];
    expect(cookieA).toContain('tagradar_session=');

    // Duplicate registration fails with 409
    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'JAYANT', password: 'secret-password-1' }),
    });
    expect(dup.status).toBe(409);

    // Save vault for User A
    const sampleVault = {
      devices: [{ id: 'd1', name: 'ESP32C3', privateKey: 'AAAABBBB' }],
      endpoint: { url: 'https://demo.up.railway.app', username: 'u', password: 'p' },
      preferences: { mapStyle: 'dark', historyDays: 7 },
    };
    const putA = await fetch(`${baseUrl}/api/vault`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify(sampleVault),
    });
    expect(putA.status).toBe(200);

    // Read back decrypted vault for User A
    const getA = await fetch(`${baseUrl}/api/vault`, {
      headers: { Cookie: cookieA },
    });
    expect(getA.status).toBe(200);
    const bodyA = await getA.json();
    expect(bodyA.vault.devices[0].name).toBe('ESP32C3');
    expect(bodyA.vault.endpoint.url).toBe('https://demo.up.railway.app');

    // Register User B and verify complete vault isolation
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'friend@example.com', password: 'another-password' }),
    });
    expect(regB.status).toBe(201);
    const cookieB = regB.headers.get('set-cookie').split(';')[0];

    const getB = await fetch(`${baseUrl}/api/vault`, {
      headers: { Cookie: cookieB },
    });
    expect(getB.status).toBe(200);
    const bodyB = await getB.json();
    expect(bodyB.vault).toBeNull();

    // Logout User A invalidates session
    const logoutA = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieA },
    });
    expect(logoutA.status).toBe(200);

    const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieA },
    });
    expect((await meAfterLogout.json()).user).toBeNull();
  });
});
