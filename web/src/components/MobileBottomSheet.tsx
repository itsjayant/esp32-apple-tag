import React, { useRef, useState } from 'react';
import {
  Cloud,
  Download,
  Plus,
  Radar,
  RefreshCw,
  Settings,
  User,
  X,
} from 'lucide-react';
import type { AuthUser } from '../lib/cloud';

export type SheetSnap = 'peek' | 'half' | 'full';

interface MobileBottomSheetProps {
  snap: SheetSnap;
  onChangeSnap: (snap: SheetSnap) => void;
  deviceCount: number;
  liveCount: number;
  user: AuthUser | null;
  isSyncing: boolean;
  canInstallPwa: boolean;
  showIosInstallHint: boolean;
  onInstallPwa: () => void;
  onDismissIosHint: () => void;
  onOpenAdd: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  onRefresh: () => void;
  children: React.ReactNode;
}

const SNAP_HEIGHTS: Record<SheetSnap, string> = {
  peek: '156px',
  half: '48dvh',
  full: '84dvh',
};

export function MobileBottomSheet({
  snap,
  onChangeSnap,
  deviceCount,
  liveCount,
  user,
  isSyncing,
  canInstallPwa,
  showIosInstallHint,
  onInstallPwa,
  onDismissIosHint,
  onOpenAdd,
  onOpenSettings,
  onOpenAuth,
  onRefresh,
  children,
}: MobileBottomSheetProps) {
  const dragStartY = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    dragStartY.current = e.touches[0].clientY;
    setDragOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (dragStartY.current === null) return;
    const dy = e.touches[0].clientY - dragStartY.current;
    setDragOffset(Math.max(-180, Math.min(180, dy)));
  };

  const handleTouchEnd = () => {
    if (dragStartY.current === null) return;
    const dy = dragOffset;
    dragStartY.current = null;
    setDragOffset(0);

    if (dy < -45) {
      onChangeSnap(snap === 'peek' ? 'half' : 'full');
    } else if (dy > 45) {
      onChangeSnap(snap === 'full' ? 'half' : 'peek');
    }
  };

  const cycleSnap = () => {
    if (snap === 'peek') onChangeSnap('half');
    else if (snap === 'half') onChangeSnap('full');
    else onChangeSnap('peek');
  };

  return (
    <div className="md:hidden">
      {/* Top floating app/account pill (44px min height, iOS notch safe-area) */}
      <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-[500] flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenAuth}
          className="glass-panel min-h-[44px] pl-3 pr-3.5 py-2 rounded-2xl flex items-center gap-2 text-sm font-semibold text-white active:scale-95 transition-transform cursor-pointer"
        >
          <Radar className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="tracking-[-0.01em]">TagRadar</span>
          {user ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-medium">
              <Cloud className="w-3 h-3" />
              {user.username.slice(0, 10)}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-200 text-xs font-semibold">
              Sign in
            </span>
          )}
        </button>
      </div>

      {/* Install PWA Banner */}
      {(canInstallPwa || showIosInstallHint) && (
        <div className="fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] left-3 right-3 z-[510] glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-3 border-emerald-500/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <Download className="w-5 h-5 text-emerald-400 shrink-0" />
            <p className="text-[13px] font-medium text-slate-100 leading-snug">
              {canInstallPwa
                ? 'Install TagRadar on your home screen.'
                : 'Install App: tap Safari Share (↑) → Add to Home Screen.'}
            </p>
          </div>
          {canInstallPwa ? (
            <button
              type="button"
              onClick={onInstallPwa}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm shrink-0 cursor-pointer"
            >
              Install
            </button>
          ) : (
            <button
              type="button"
              onClick={onDismissIosHint}
              aria-label="Dismiss install tip"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {/* Draggable Native Bottom Sheet */}
      <div
        className="fixed left-0 right-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[520] glass-panel rounded-t-3xl border-b-0 flex flex-col overflow-hidden"
        style={{
          height: SNAP_HEIGHTS[snap],
          transform: dragOffset ? `translateY(${dragOffset}px)` : undefined,
          transition: dragOffset ? 'none' : 'height 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Drag handle header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onClick={cycleSnap}
          className="pt-3 pb-2.5 px-4 flex flex-col items-center shrink-0 touch-none cursor-pointer"
        >
          <div className="w-11 h-1.5 rounded-full bg-slate-500/80 mb-2.5" />
          <div className="w-full flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="text-lg font-bold text-white tracking-[-0.02em]">
                Trackers
              </span>
              <span className="text-xs font-semibold font-mono px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700">
                {deviceCount}
              </span>
              {liveCount > 0 && (
                <span className="text-xs font-semibold font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                  {liveCount} live
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-slate-300">
              {snap === 'peek' ? 'Swipe up' : snap === 'full' ? 'Swipe down' : 'Drag'}
            </span>
          </div>
        </div>

        {/* Scrollable sheet body */}
        <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-3 overscroll-contain">
          {children}
        </div>
      </div>

      {/* Native iOS/Android Bottom Tab Bar (72px + safe-area, 48px touch buttons, 12px labels) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-[550] bg-[#0B1120]/96 backdrop-blur-xl border-t border-slate-700/70 px-3 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-4 gap-2 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => onChangeSnap(snap === 'peek' ? 'half' : 'peek')}
            className={`min-h-[48px] flex flex-col items-center justify-center rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              snap !== 'peek' ? 'text-emerald-400' : 'text-slate-300'
            }`}
          >
            <Radar className="w-5 h-5 mb-1" />
            Trackers
          </button>

          <button
            type="button"
            onClick={onOpenAdd}
            className="min-h-[48px] flex flex-col items-center justify-center rounded-xl text-xs font-semibold text-slate-200 active:text-emerald-400 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5 mb-1" />
            Add Tag
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isSyncing}
            className="min-h-[48px] flex flex-col items-center justify-center rounded-xl text-xs font-semibold text-slate-200 active:text-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-5 h-5 mb-1 ${isSyncing ? 'animate-spin text-emerald-400' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={user ? onOpenSettings : onOpenAuth}
            className="min-h-[48px] flex flex-col items-center justify-center rounded-xl text-xs font-semibold text-slate-200 active:text-emerald-400 transition-colors cursor-pointer"
          >
            {user ? (
              <Settings className="w-5 h-5 mb-1" />
            ) : (
              <User className="w-5 h-5 mb-1 text-amber-300" />
            )}
            {user ? 'Settings' : 'Sign In'}
          </button>
        </div>
      </nav>
    </div>
  );
}
