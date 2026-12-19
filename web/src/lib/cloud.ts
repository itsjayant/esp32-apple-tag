import type { AppPreferences, Device, EndpointConfig } from '../types';

export interface AuthUser {
  id: string;
  username: string;
}

export interface CloudVault {
  devices: Device[];
  endpoint: EndpointConfig;
  preferences: Partial<AppPreferences>;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const data = await apiJson<{ user: AuthUser | null }>('/api/auth/me', {
      method: 'GET',
    });
    return data.user;
  } catch {
    return null;
  }
}

export async function registerAccount(
  username: string,
  password: string
): Promise<AuthUser> {
  const data = await apiJson<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function loginAccount(
  username: string,
  password: string
): Promise<AuthUser> {
  const data = await apiJson<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function fetchCloudVault(): Promise<{
  vault: CloudVault | null;
  updatedAt: number | null;
}> {
  return apiJson('/api/vault', { method: 'GET' });
}

export async function saveCloudVault(
  vault: CloudVault
): Promise<{ ok: boolean; updatedAt: number }> {
  return apiJson('/api/vault', {
    method: 'PUT',
    body: JSON.stringify(vault),
  });
}
