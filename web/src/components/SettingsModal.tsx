import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Server,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { testEndpointConnection, type EndpointStatusResult } from '../lib/api';
import { exportDevicesToMaclessJson, triggerFileDownload } from '../lib/storage';
import type { AppPreferences, Device, EndpointConfig } from '../types';

interface SettingsModalProps {
  endpoint: EndpointConfig;
  preferences: AppPreferences;
  devices: Device[];
  onClose: () => void;
  onSaveEndpoint: (config: EndpointConfig) => void;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  onClearHistory: () => void;
}

export function SettingsModal({
  endpoint,
  preferences,
  devices,
  onClose,
  onSaveEndpoint,
  onUpdatePreferences,
  onClearHistory,
}: SettingsModalProps) {
  const [url, setUrl] = useState(endpoint.url);
  const [username, setUsername] = useState(endpoint.username);
  const [password, setPassword] = useState(endpoint.password);
  const [showPass, setShowPass] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<EndpointStatusResult | null>(null);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testEndpointConnection({ url, username, password });
    setTestResult(res);
    setTesting(false);
  };

  const handleSave = () => {
    onSaveEndpoint({
      url: url.trim().replace(/\/+$/, ''),
      username: username.trim(),
      password,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Backend & App Settings"
    >
      <div className="glass-panel w-full sm:max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/70">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-bold text-white tracking-[-0.02em]">
              Endpoint &amp; Preferences
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Privacy assurance */}
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 p-4">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-sm text-slate-200 leading-relaxed">
              <strong className="text-emerald-300">End-to-End Browser Decryption:</strong>{' '}
              Only SHA-256 hashed advertisement IDs are sent to your Macless-Haystack backend.
              Your P-224 private keys decrypt locations locally in this browser.
            </div>
          </div>

          {/* Endpoint config */}
          <div className="space-y-3.5">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Macless-Haystack Backend URL
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://your-backend.up.railway.app"
                className="w-full min-h-[46px] rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-base font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1.5">
                  Endpoint Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ENDPOINT_USER"
                  autoComplete="username"
                  className="w-full min-h-[46px] rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-base text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1.5">
                  Endpoint Password
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="ENDPOINT_PASS"
                    autoComplete="current-password"
                    className="w-full min-h-[46px] rounded-xl bg-slate-900 border border-slate-700 pl-3.5 pr-11 py-2.5 text-base text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !url.trim()}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white disabled:opacity-40 transition-colors cursor-pointer"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Server className="w-4 h-4 text-emerald-400" />
              )}
              Test Connection
            </button>

            {testResult && (
              <div
                className={`rounded-xl p-3 text-xs border ${
                  testResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold mb-1">
                  {testResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400" />
                  )}
                  {testResult.ok ? 'Backend Connected' : 'Connection Failed'}
                </div>
                <pre className="text-[11px] font-mono whitespace-pre-wrap opacity-90 max-h-28 overflow-y-auto">
                  {testResult.message}
                </pre>
              </div>
            )}
          </div>

          {/* Tracking Preferences */}
          <div className="pt-4 border-t border-slate-700/70 grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                History Window
              </label>
              <select
                value={preferences.historyDays}
                onChange={(e) =>
                  onUpdatePreferences({ historyDays: Number(e.target.value) })
                }
                className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-base text-white focus:outline-none focus:border-emerald-400 cursor-pointer"
              >
                {[1, 2, 3, 5, 7].map((d) => (
                  <option key={d} value={d}>
                    Last {d} {d === 1 ? 'day' : 'days'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Auto-Refresh
              </label>
              <select
                value={preferences.autoRefreshMinutes}
                onChange={(e) =>
                  onUpdatePreferences({ autoRefreshMinutes: Number(e.target.value) })
                }
                className="w-full min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-base text-white focus:outline-none focus:border-emerald-400 cursor-pointer"
              >
                <option value={0}>Manual only</option>
                <option value={1}>Every 1 min</option>
                <option value={5}>Every 5 min</option>
                <option value={15}>Every 15 min</option>
              </select>
            </div>
          </div>

          {/* Data management */}
          <div className="pt-4 border-t border-slate-700/70 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={devices.length === 0}
                onClick={() =>
                  triggerFileDownload(
                    'tagradar_devices.json',
                    exportDevicesToMaclessJson(devices),
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-100 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Backup ({devices.length})
              </button>
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-sm font-medium text-slate-200 hover:text-rose-200 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Clear
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              Save &amp; Sync
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
