import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Server,
  Settings,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import { MapView } from './components/MapView';
import { DeviceCard } from './components/DeviceCard';
import { TimelineScrubber } from './components/TimelineScrubber';
import { AddDeviceModal } from './components/AddDeviceModal';
import { EditDeviceModal } from './components/EditDeviceModal';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { MobileBottomSheet, type SheetSnap } from './components/MobileBottomSheet';
import {
  fetchReportsForDevices,
  formatRelativeTime,
  reverseGeocode,
} from './lib/api';
import {
  fetchCloudVault,
  getCurrentUser,
  saveCloudVault,
  type AuthUser,
} from './lib/cloud';
import {
  DEFAULT_PREFERENCES,
  loadDevices,
  loadEndpointConfig,
  loadPreferences,
  loadReports,
  mergeReports,
  saveDevices,
  saveEndpointConfig,
  savePreferences,
  saveReports,
} from './lib/storage';
import type {
  AppPreferences,
  Device,
  EndpointConfig,
  LocationReport,
  UserCoordinates,
} from './types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function mergeDeviceLists(primary: Device[], secondary: Device[]): Device[] {
  const seen = new Set<string>();
  const merged: Device[] = [];
  for (const d of [...primary, ...secondary]) {
    if (seen.has(d.privateKey)) continue;
    seen.add(d.privateKey);
    merged.push(d);
  }
  return merged;
}

export default function App() {
  const [devices, setDevices] = useState<Device[]>(() => loadDevices());
  const [endpoint, setEndpoint] = useState<EndpointConfig>(() => loadEndpointConfig());
  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());
  const [reports, setReports] = useState<LocationReport[]>(() => loadReports());

  // User account & cloud sync state
  const [user, setUser] = useState<AuthUser | null>(null);
  const [vaultHydrated, setVaultHydrated] = useState(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [cloudSyncedAt, setCloudSyncedAt] = useState<number | null>(null);

  // Selection & map state
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(
    () => loadDevices()[0]?.id ?? null
  );
  const [selectedReportIndex, setSelectedReportIndex] = useState(0);
  const [flyToTrigger, setFlyToTrigger] = useState(0);

  const [userCoords, setUserCoords] = useState<UserCoordinates | null>(null);
  const [addresses, setAddresses] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');

  // Find My sync status
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // UI & modals
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSnap, setMobileSnap] = useState<SheetSnap>('half');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosInstallHint, setShowIosInstallHint] = useState(false);

  const isSyncingRef = useRef(false);
  const skipNextCloudSaveRef = useRef(false);

  // Persist local mirror in localStorage for instant cold boot
  useEffect(() => {
    saveDevices(devices);
  }, [devices]);

  useEffect(() => {
    saveEndpointConfig(endpoint);
  }, [endpoint]);

  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    saveReports(reports);
  }, [reports]);

  // Detect PWA install prompt (Android/Desktop Chrome) or iOS Safari standalone hint
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    const dismissed = localStorage.getItem('tagradar_ios_install_dismissed') === '1';
    if (isIos && !isStandalone && !dismissed) {
      setShowIosInstallHint(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleDismissIosHint = () => {
    setShowIosInstallHint(false);
    localStorage.setItem('tagradar_ios_install_dismissed', '1');
  };

  // Browser geolocation for user dot & distance
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setUserCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      () => undefined,
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  const syncReports = useCallback(
    async (overrideEndpoint?: EndpointConfig, overrideDevices?: Device[], overrideDays?: number) => {
      const cfg = overrideEndpoint ?? endpoint;
      const list = overrideDevices ?? devices;
      const days = overrideDays ?? preferences.historyDays;
      if (!cfg.url.trim() || list.length === 0 || isSyncingRef.current) return;

      isSyncingRef.current = true;
      setIsSyncing(true);
      setSyncError(null);
      setStatusBanner(null);

      try {
        const result = await fetchReportsForDevices(list, days, cfg);
        setReports((prev) => mergeReports(prev, result.reports));
        setLastSyncAt(Date.now());
        if (result.rawCount === 0) {
          setStatusBanner('Connected — waiting for Apple Find My sightings.');
        } else {
          setStatusBanner(
            `Synced ${result.reports.length} ${result.reports.length === 1 ? 'report' : 'reports'}`
          );
        }
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to fetch reports.');
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [endpoint, devices, preferences.historyDays]
  );

  // Pull & merge cloud vault for a signed-in user
  const hydrateFromCloud = useCallback(
    async (authedUser: AuthUser, localDevices: Device[], localEndpoint: EndpointConfig, localPrefs: AppPreferences) => {
      setIsCloudSyncing(true);
      try {
        const { vault, updatedAt } = await fetchCloudVault();
        let nextDevices = localDevices;
        let nextEndpoint = localEndpoint;
        let nextPrefs = localPrefs;

        if (vault) {
          const cloudDevices = Array.isArray(vault.devices) ? vault.devices : [];
          nextDevices = mergeDeviceLists(cloudDevices, localDevices);
          nextEndpoint = vault.endpoint?.url?.trim()
            ? vault.endpoint
            : localEndpoint;
          nextPrefs = { ...DEFAULT_PREFERENCES, ...localPrefs, ...(vault.preferences || {}) };

          skipNextCloudSaveRef.current = true;
          setDevices(nextDevices);
          setEndpoint(nextEndpoint);
          setPreferences(nextPrefs);
          if (nextDevices.length > 0) {
            setSelectedDeviceId((prev) =>
              prev && nextDevices.some((d) => d.id === prev) ? prev : nextDevices[0].id
            );
          }

          // If local had additional devices/endpoint not yet in cloud, push the merged vault up
          if (
            nextDevices.length > cloudDevices.length ||
            (!vault.endpoint?.url?.trim() && nextEndpoint.url.trim())
          ) {
            const saved = await saveCloudVault({
              devices: nextDevices,
              endpoint: nextEndpoint,
              preferences: nextPrefs,
            });
            setCloudSyncedAt(saved.updatedAt);
          } else {
            setCloudSyncedAt(updatedAt);
          }
        } else {
          // Brand new account: push any existing local setup straight into the cloud vault
          if (localDevices.length > 0 || localEndpoint.url.trim()) {
            const saved = await saveCloudVault({
              devices: localDevices,
              endpoint: localEndpoint,
              preferences: localPrefs,
            });
            setCloudSyncedAt(saved.updatedAt);
          }
        }

        setUser(authedUser);
        setVaultHydrated(true);

        if (nextEndpoint.url.trim() && nextDevices.length > 0) {
          setTimeout(() => syncReports(nextEndpoint, nextDevices, nextPrefs.historyDays), 60);
        }
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
        setUser(authedUser);
        setVaultHydrated(true);
      } finally {
        setIsCloudSyncing(false);
      }
    },
    [syncReports]
  );

  // Check existing session on app startup
  useEffect(() => {
    let active = true;
    (async () => {
      const me = await getCurrentUser();
      if (!active) return;
      if (me) {
        await hydrateFromCloud(me, loadDevices(), loadEndpointConfig(), loadPreferences());
      } else {
        setVaultHydrated(true);
        const ep = loadEndpointConfig();
        const devs = loadDevices();
        if (ep.url.trim() && devs.length > 0) {
          syncReports(ep, devs, loadPreferences().historyDays);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced auto-save to cloud vault whenever signed-in user modifies devices, endpoint, or prefs
  useEffect(() => {
    if (!user || !vaultHydrated) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsCloudSyncing(true);
      try {
        const saved = await saveCloudVault({ devices, endpoint, preferences });
        setCloudSyncedAt(saved.updatedAt);
      } catch {
        // non-blocking; local mirror still persisted
      } finally {
        setIsCloudSyncing(false);
      }
    }, 700);

    return () => window.clearTimeout(timer);
  }, [user, vaultHydrated, devices, endpoint, preferences]);

  // Group reports by deviceId, newest first
  const reportsByDevice = useMemo(() => {
    const cutoff = Date.now() - preferences.historyDays * 24 * 60 * 60 * 1000;
    const map: Record<string, LocationReport[]> = {};
    for (const r of reports) {
      if (r.timestamp < cutoff) continue;
      if (!map[r.deviceId]) map[r.deviceId] = [];
      map[r.deviceId].push(r);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => b.timestamp - a.timestamp);
    }
    return map;
  }, [reports, preferences.historyDays]);

  // Reverse-geocode latest coordinate per device
  useEffect(() => {
    let cancelled = false;
    const resolveMissing = async () => {
      for (const device of devices) {
        if (cancelled) return;
        const latest = reportsByDevice[device.id]?.[0];
        if (!latest) continue;
        const coordKey = `${latest.latitude.toFixed(4)},${latest.longitude.toFixed(4)}`;
        if (addresses[coordKey]) continue;
        const label = await reverseGeocode(latest.latitude, latest.longitude);
        if (!cancelled && label) {
          setAddresses((prev) => ({ ...prev, [coordKey]: label }));
        }
      }
    };
    resolveMissing();
    return () => {
      cancelled = true;
    };
  }, [devices, reportsByDevice, addresses]);

  // Auto-refresh Find My sightings (pauses when tab is hidden)
  useEffect(() => {
    if (!preferences.autoRefreshMinutes || !endpoint.url.trim() || devices.length === 0) {
      return;
    }
    const ms = preferences.autoRefreshMinutes * 60 * 1000;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncReports();
      }
    }, ms);
    return () => window.clearInterval(id);
  }, [preferences.autoRefreshMinutes, endpoint.url, devices.length, syncReports]);

  const handleSelectDevice = useCallback((id: string) => {
    setSelectedDeviceId(id);
    setSelectedReportIndex(0);
    setFlyToTrigger((n) => n + 1);
    setMobileSnap((prev) => (prev === 'full' ? 'half' : prev));
  }, []);

  const handleAddDevices = (incoming: Device[]) => {
    setDevices((prev) => {
      const merged = mergeDeviceLists(incoming, prev);
      if (incoming.length > 0) {
        setSelectedDeviceId(incoming[0].id);
        setSelectedReportIndex(0);
        if (endpoint.url.trim()) {
          setTimeout(() => syncReports(endpoint, merged), 50);
        }
      }
      return merged;
    });
  };

  const handleSaveDevice = (updated: Device) => {
    setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  };

  const handleDeleteDevice = (id: string) => {
    setDevices((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (selectedDeviceId === id) {
        setSelectedDeviceId(remaining[0]?.id ?? null);
        setSelectedReportIndex(0);
      }
      return remaining;
    });
    setReports((prev) => prev.filter((r) => r.deviceId !== id));
  };

  const handleUpdatePreferences = (patch: Partial<AppPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveEndpoint = (nextEndpoint: EndpointConfig) => {
    setEndpoint(nextEndpoint);
    if (nextEndpoint.url.trim() && devices.length > 0) {
      setTimeout(() => syncReports(nextEndpoint, devices), 50);
    }
  };

  const handleForceCloudSync = async () => {
    if (!user) return;
    setIsCloudSyncing(true);
    try {
      const saved = await saveCloudVault({ devices, endpoint, preferences });
      setCloudSyncedAt(saved.updatedAt);
      setStatusBanner('Cloud vault synced.');
    } finally {
      setIsCloudSyncing(false);
    }
  };

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter((d) => d.name.toLowerCase().includes(q));
  }, [devices, searchQuery]);

  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) ?? null;
  const selectedHistory = selectedDevice ? reportsByDevice[selectedDevice.id] || [] : [];

  const liveCount = useMemo(() => {
    return devices.filter((d) => {
      const latest = reportsByDevice[d.id]?.[0];
      return latest && Date.now() - latest.timestamp <= 30 * 60 * 1000;
    }).length;
  }, [devices, reportsByDevice]);

  // Shared device list / onboarding body (used in both desktop sidebar & mobile bottom sheet)
  const renderDeviceListBody = () => (
    <>
      {syncError && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span className="leading-snug">{syncError}</span>
        </div>
      )}
      {!syncError && statusBanner && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 text-[11px] text-emerald-300 font-medium">
          {statusBanner}
        </div>
      )}

      {!user && (
        <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 p-3 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-sky-400" />
              Sync across phone &amp; desktop
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Sign in so you never have to re-add your devices.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="px-3 py-1.5 rounded-lg bg-sky-400 text-slate-950 font-semibold text-xs hover:bg-sky-300 shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      {!endpoint.url && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <Server className="w-4 h-4" />
            Connect your Macless-Haystack backend
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Enter your Railway / Docker endpoint URL and credentials once.
          </p>
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold text-xs hover:bg-amber-300 transition-colors cursor-pointer"
          >
            Configure Endpoint
          </button>
        </div>
      )}

      {devices.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">No trackers added yet</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Import your <code className="text-emerald-300">*_devices.json</code> or
              generate a new ESP32-C3 Find My keypair in-browser.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
          >
            Import or Generate Tracker
          </button>
        </div>
      ) : (
        filteredDevices.map((device) => {
          const history = reportsByDevice[device.id] || [];
          const latest = history[0];
          const coordKey = latest
            ? `${latest.latitude.toFixed(4)},${latest.longitude.toFixed(4)}`
            : '';
          return (
            <DeviceCard
              key={device.id}
              device={device}
              latestReport={latest}
              historyCount={history.length}
              address={coordKey ? addresses[coordKey] : undefined}
              userCoords={userCoords}
              isSelected={device.id === selectedDeviceId}
              onSelect={() => handleSelectDevice(device.id)}
              onEdit={() => setEditingDevice(device)}
              onDelete={() => handleDeleteDevice(device.id)}
            />
          );
        })
      )}
    </>
  );

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#0B1120] select-none">
      {/* Full-bleed interactive map */}
      <MapView
        devices={devices}
        reportsByDevice={reportsByDevice}
        selectedDeviceId={selectedDeviceId}
        selectedReportIndex={selectedReportIndex}
        onSelectDevice={handleSelectDevice}
        onSelectReportIndex={setSelectedReportIndex}
        userCoords={userCoords}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        flyToTrigger={flyToTrigger}
      />

      {/* Desktop collapsed sidebar reopen pill */}
      {!sidebarOpen && (
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open trackers panel"
          className="hidden md:flex absolute top-4 left-4 z-[500] glass-panel px-3.5 py-2.5 rounded-2xl items-center gap-2 text-sm font-semibold text-white hover:bg-slate-800/90 transition-colors cursor-pointer"
        >
          <Radar className="w-4 h-4 text-emerald-400" />
          <span>TagRadar</span>
          <span className="text-xs font-mono px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
            {devices.length}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      )}

      {/* Desktop floating glassmorphic sidebar */}
      <aside
        className={`hidden md:flex absolute top-4 left-4 bottom-4 z-[500] w-[370px] flex-col glass-panel rounded-3xl overflow-hidden transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-[120%] pointer-events-none'
        }`}
      >
        <div className="px-4 pt-4 pb-3 border-b border-slate-700/60">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                <Radar className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-white tracking-tight flex items-center gap-1.5">
                  TagRadar
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-slate-800 text-emerald-400 border border-slate-700">
                    PWA
                  </span>
                </h1>
                <p className="text-[11px] text-slate-400 truncate">
                  {endpoint.url
                    ? lastSyncAt
                      ? `Synced ${formatRelativeTime(lastSyncAt)}`
                      : 'Backend connected'
                    : 'Endpoint not configured'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {installPrompt && (
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  title="Install TagRadar App"
                  className="p-2 rounded-xl text-emerald-400 bg-emerald-500/15 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => syncReports()}
                disabled={isSyncing || !endpoint.url || devices.length === 0}
                title="Refresh Find My locations"
                aria-label="Refresh Find My locations"
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-emerald-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                title={user ? `Signed in as ${user.username}` : 'Sign in for cloud sync'}
                aria-label="Account and cloud sync"
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  user
                    ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
                    : 'text-sky-300 bg-sky-500/15 hover:bg-sky-500/25'
                }`}
              >
                {user ? <Cloud className="w-4 h-4" /> : <User className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                title="Backend & Settings"
                aria-label="Backend & Settings"
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  !endpoint.url
                    ? 'text-amber-300 bg-amber-500/15 hover:bg-amber-500/25'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="Collapse panel"
                aria-label="Collapse panel"
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Metrics strip */}
          <div className="grid grid-cols-3 gap-2 mt-3">
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Tags</div>
              <div className="text-sm font-bold font-mono text-white">{devices.length}</div>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Live &lt;30m</div>
              <div className="text-sm font-bold font-mono text-emerald-400">{liveCount}</div>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Cloud</div>
              <div className="text-xs font-semibold font-mono text-sky-400 truncate mt-0.5">
                {user ? (isCloudSyncing ? 'Syncing' : user.username) : 'Local'}
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-emerald-500/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add / Generate Tracker
            </button>
          </div>

          {devices.length >= 3 && (
            <div className="relative mt-2.5">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter trackers..."
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700/70 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {renderDeviceListBody()}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-700/60 flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            Local P-224 decryption
          </span>
          <span className="font-mono text-slate-500">
            {preferences.autoRefreshMinutes > 0
              ? `Auto ${preferences.autoRefreshMinutes}m`
              : 'Manual'}
          </span>
        </div>
      </aside>

      {/* Mobile Native Bottom Sheet + Bottom Tab Bar */}
      <MobileBottomSheet
        snap={mobileSnap}
        onChangeSnap={setMobileSnap}
        deviceCount={devices.length}
        liveCount={liveCount}
        user={user}
        isSyncing={isSyncing}
        canInstallPwa={Boolean(installPrompt)}
        showIosInstallHint={showIosInstallHint}
        onInstallPwa={handleInstallPwa}
        onDismissIosHint={handleDismissIosHint}
        onOpenAdd={() => setShowAddModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenAuth={() => setShowAuthModal(true)}
        onRefresh={() => syncReports()}
      >
        {selectedDevice && selectedHistory.length > 1 && (
          <div className="mb-1">
            <TimelineScrubber
              device={selectedDevice}
              history={selectedHistory}
              selectedIndex={selectedReportIndex}
              onChangeIndex={setSelectedReportIndex}
            />
          </div>
        )}
        {renderDeviceListBody()}
      </MobileBottomSheet>

      {/* Desktop bottom-center timeline scrubber */}
      {selectedDevice && selectedHistory.length > 1 && (
        <div
          className={`hidden md:flex absolute bottom-5 z-[450] px-4 justify-center pointer-events-none transition-all duration-300 ${
            sidebarOpen ? 'left-[390px] right-0' : 'left-0 right-0'
          }`}
        >
          <div className="pointer-events-auto w-full max-w-xl">
            <TimelineScrubber
              device={selectedDevice}
              history={selectedHistory}
              selectedIndex={selectedReportIndex}
              onChangeIndex={setSelectedReportIndex}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      {showAddModal && (
        <AddDeviceModal
          onClose={() => setShowAddModal(false)}
          onAddDevices={handleAddDevices}
        />
      )}

      {editingDevice && (
        <EditDeviceModal
          device={editingDevice}
          onClose={() => setEditingDevice(null)}
          onSave={handleSaveDevice}
          onDelete={() => handleDeleteDevice(editingDevice.id)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          endpoint={endpoint}
          preferences={preferences}
          devices={devices}
          onClose={() => setShowSettingsModal(false)}
          onSaveEndpoint={handleSaveEndpoint}
          onUpdatePreferences={handleUpdatePreferences}
          onClearHistory={() => {
            setReports([]);
            setStatusBanner('Cleared cached location history.');
          }}
        />
      )}

      {showAuthModal && (
        <AuthModal
          user={user}
          cloudSyncedAt={cloudSyncedAt}
          isCloudSyncing={isCloudSyncing}
          onClose={() => setShowAuthModal(false)}
          onAuthSuccess={async (authed) => {
            await hydrateFromCloud(authed, devices, endpoint, preferences);
          }}
          onLogoutSuccess={() => {
            setUser(null);
            setCloudSyncedAt(null);
            setStatusBanner('Signed out. Devices remain cached locally on this browser.');
          }}
          onForceCloudSync={handleForceCloudSync}
        />
      )}
    </div>
  );
}
