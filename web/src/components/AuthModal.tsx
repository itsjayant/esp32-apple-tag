import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  loginAccount,
  logoutAccount,
  registerAccount,
  type AuthUser,
} from '../lib/cloud';
import { formatRelativeTime } from '../lib/api';

interface AuthModalProps {
  user: AuthUser | null;
  cloudSyncedAt: number | null;
  isCloudSyncing: boolean;
  onClose: () => void;
  onAuthSuccess: (user: AuthUser) => Promise<void>;
  onLogoutSuccess: () => void;
  onForceCloudSync: () => Promise<void>;
}

export function AuthModal({
  user,
  cloudSyncedAt,
  isCloudSyncing,
  onClose,
  onAuthSuccess,
  onLogoutSuccess,
  onForceCloudSync,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const authed =
        mode === 'register'
          ? await registerAccount(username, password)
          : await loginAccount(username, password);
      await onAuthSuccess(authed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await logoutAccount();
      onLogoutSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account & Cloud Sync"
    >
      <div className="glass-panel w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/60">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-bold text-white">
              {user ? 'Account & Cloud Sync' : 'Sync Across Devices'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {user ? (
            <>
              <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-slate-900/80 border border-slate-700/70">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 font-bold text-lg uppercase">
                  {user.username.slice(0, 1)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">
                    {user.username}
                  </div>
                  <div className="text-xs text-emerald-400 flex items-center gap-1 mt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isCloudSyncing
                      ? 'Syncing vault…'
                      : cloudSyncedAt
                        ? `Synced ${formatRelativeTime(cloudSyncedAt)}`
                        : 'Cloud sync active'}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 flex items-start gap-2.5 text-xs text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Your devices, custom icons, colors, and Railway backend settings are
                  encrypted with AES-256-GCM on your server and synced automatically to
                  your phone and desktop.
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isCloudSyncing}
                  onClick={onForceCloudSync}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCloudSyncing ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleLogout}
                  className="py-2.5 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sign in once to sync your Find My trackers and backend endpoint across your
                iPhone, Android, and desktop — no re-importing JSON on each device.
              </p>

              {/* Mode toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/80 border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Username or Email
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      placeholder="e.g. jayant"
                      className="w-full rounded-xl bg-slate-900/80 border border-slate-700 pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={
                        mode === 'register' ? 'new-password' : 'current-password'
                      }
                      placeholder="At least 6 characters"
                      className="w-full rounded-xl bg-slate-900/80 border border-slate-700 pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {mode === 'register' ? 'Create Account & Sync' : 'Sign In & Load Trackers'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
