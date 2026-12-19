import React, { useCallback, useEffect, useRef, useState } from 'react';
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

const SHEET_VH = 0.86; // Total sheet height = 86% of viewport height (anchored to bottom: 0)

function getSnapTranslateY(snap: SheetSnap, vh: number): number {
  const sheetHeight = Math.round(vh * SHEET_VH);
  const tabBarReserve = 76; // Bottom tab bar height
  const peekVisible = 74 + tabBarReserve; // Drag handle + title bar above tab bar
  const halfVisible = Math.round(vh * 0.44) + tabBarReserve;

  switch (snap) {
    case 'full':
      return 0;
    case 'half':
      return Math.max(0, sheetHeight - halfVisible);
    case 'peek':
    default:
      return Math.max(0, sheetHeight - peekVisible);
  }
}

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
  const [viewportH, setViewportH] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 844
  );
  const [isDragging, setIsDragging] = useState(false);
  const [dragY, setDragY] = useState<number | null>(null);

  const dragStateRef = useRef<{
    startY: number;
    startTranslate: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const snapFullY = getSnapTranslateY('full', viewportH);
  const snapHalfY = getSnapTranslateY('half', viewportH);
  const snapPeekY = getSnapTranslateY('peek', viewportH);
  const restTranslateY = getSnapTranslateY(snap, viewportH);
  const currentTranslateY = dragY !== null ? dragY : restTranslateY;

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const y = e.touches[0].clientY;
      dragStateRef.current = {
        startY: y,
        startTranslate: restTranslateY,
        lastY: y,
        lastTime: performance.now(),
        velocity: 0,
        moved: false,
      };
      setIsDragging(true);
    },
    [restTranslateY]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const st = dragStateRef.current;
      if (!st) return;

      const y = e.touches[0].clientY;
      const now = performance.now();
      const dt = Math.max(1, now - st.lastTime);
      st.velocity = (y - st.lastY) / dt; // px per ms
      st.lastY = y;
      st.lastTime = now;

      const delta = y - st.startY;
      if (Math.abs(delta) > 4) {
        st.moved = true;
      }

      let nextY = st.startTranslate + delta;
      // Gentle rubber-band resistance beyond full (top) or peek (bottom)
      if (nextY < snapFullY) {
        nextY = snapFullY + (nextY - snapFullY) * 0.2;
      } else if (nextY > snapPeekY) {
        nextY = snapPeekY + (nextY - snapPeekY) * 0.2;
      }
      setDragY(nextY);
    },
    [snapFullY, snapPeekY]
  );

  const handleTouchEnd = useCallback(() => {
    const st = dragStateRef.current;
    if (!st) return;
    const finalY = dragY !== null ? dragY : st.startTranslate;
    const velocity = st.velocity;
    const moved = st.moved;

    dragStateRef.current = null;
    setIsDragging(false);
    setDragY(null);

    if (!moved) {
      // Tap on handle cycles cleanly: peek -> half -> full -> peek
      if (snap === 'peek') onChangeSnap('half');
      else if (snap === 'half') onChangeSnap('full');
      else onChangeSnap('peek');
      return;
    }

    // Flick velocity threshold (0.45 px/ms) for crisp native iOS feel
    if (velocity < -0.45) {
      onChangeSnap(snap === 'peek' ? 'half' : 'full');
      return;
    }
    if (velocity > 0.45) {
      onChangeSnap(snap === 'full' ? 'half' : 'peek');
      return;
    }

    // Otherwise snap to nearest detent
    const candidates: { key: SheetSnap; y: number }[] = [
      { key: 'full', y: snapFullY },
      { key: 'half', y: snapHalfY },
      { key: 'peek', y: snapPeekY },
    ];
    candidates.sort((a, b) => Math.abs(a.y - finalY) - Math.abs(b.y - finalY));
    onChangeSnap(candidates[0].key);
  }, [dragY, snap, snapFullY, snapHalfY, snapPeekY, onChangeSnap]);

  return (
    <div className="md:hidden">
      {/* Compact top-left brand + account pill (never collides with top-right map switcher!) */}
      <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-[500]">
        <button
          type="button"
          onClick={onOpenAuth}
          aria-label={user ? `Account: ${user.username}` : 'Sign in for cloud sync'}
          className="glass-panel min-h-[42px] px-3 py-1.5 rounded-2xl flex items-center gap-2 text-sm font-bold text-white active:scale-95 transition-transform cursor-pointer"
        >
          <Radar className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="tracking-[-0.01em]">TagRadar</span>
          {user ? (
            <span
              className="w-5 h-5 rounded-full bg-emerald-500/25 border border-emerald-400/60 flex items-center justify-center text-[11px] font-bold text-emerald-300 uppercase shrink-0"
              title={`Synced as ${user.username}`}
            >
              {user.username.slice(0, 1)}
            </span>
          ) : (
            <Cloud className="w-4 h-4 text-amber-300 shrink-0" />
          )}
        </button>
      </div>

      {/* Install PWA Banner */}
      {(canInstallPwa || showIosInstallHint) && (
        <div className="fixed top-[calc(max(0.75rem,env(safe-area-inset-top))+3.6rem)] left-3 right-3 z-[510] glass-panel rounded-2xl px-4 py-3 flex items-center justify-between gap-3 border-emerald-500/40">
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

      {/* True 60fps GPU-translated Bottom Sheet (anchored all the way to bottom: 0 — zero gap!) */}
      <div
        className="fixed left-0 right-0 bottom-0 z-[520] glass-panel rounded-t-3xl border-b-0 flex flex-col overflow-hidden will-change-transform"
        style={{
          height: `${Math.round(SHEET_VH * 100)}dvh`,
          transform: `translate3d(0, ${currentTranslateY}px, 0)`,
          transition: isDragging
            ? 'none'
            : 'transform 340ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
      >
        {/* Smooth touch-drag header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="pt-3 pb-3 px-4 flex flex-col items-center shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div className="w-11 h-1.5 rounded-full bg-slate-500/85 mb-2.5" />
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
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeSnap(snap === 'full' ? 'half' : snap === 'half' ? 'peek' : 'half');
              }}
              className="text-xs font-semibold text-slate-300 px-2 py-1 rounded-lg bg-slate-800/70"
            >
              {snap === 'peek' ? 'Expand' : snap === 'full' ? 'Minimize' : 'Map'}
            </button>
          </div>
        </div>

        {/* Scrollable sheet body with extra bottom padding so last item clears the tab bar */}
        <div className="flex-1 overflow-y-auto px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] space-y-3 overscroll-contain">
          {children}
        </div>
      </div>

      {/* Native iOS/Android Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-[550] bg-[#0B1120]/98 backdrop-blur-xl border-t border-slate-700/80 px-3 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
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
