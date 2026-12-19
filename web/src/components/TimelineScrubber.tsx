import { useEffect, useState } from 'react';
import { Clock, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { formatRelativeTime } from '../lib/api';
import type { Device, LocationReport } from '../types';

interface TimelineScrubberProps {
  device: Device;
  history: LocationReport[]; // newest first (index 0 = latest)
  selectedIndex: number;
  onChangeIndex: (idx: number) => void;
}

export function TimelineScrubber({
  device,
  history,
  selectedIndex,
  onChangeIndex,
}: TimelineScrubberProps) {
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    setIsPlaying(false);
  }, [device.id, history.length]);

  useEffect(() => {
    if (!isPlaying || history.length <= 1) return;
    const timer = window.setInterval(() => {
      onChangeIndex(selectedIndex > 0 ? selectedIndex - 1 : history.length - 1);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [isPlaying, selectedIndex, history.length, onChangeIndex]);

  if (history.length <= 1) return null;

  const maxIdx = history.length - 1;
  const sliderVal = maxIdx - Math.min(selectedIndex, maxIdx);
  const current = history[Math.min(selectedIndex, maxIdx)];

  return (
    <div className="glass-panel rounded-2xl px-4 py-3.5 w-full max-w-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: device.color }}
          />
          <span className="text-sm font-semibold text-white truncate">
            {device.name}
          </span>
          <span className="text-xs font-mono text-slate-300 shrink-0">
            {sliderVal + 1} / {history.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-200 font-mono shrink-0">
          <Clock className="w-3.5 h-3.5 text-emerald-400" />
          <span>{new Date(current.timestamp).toLocaleString()}</span>
          <span className="hidden sm:inline text-emerald-400 font-semibold">
            ({formatRelativeTime(current.timestamp)})
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            onChangeIndex(maxIdx);
          }}
          title="Oldest sighting"
          aria-label="Oldest sighting"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-200 hover:text-white hover:bg-slate-700/70 transition-colors cursor-pointer"
        >
          <SkipBack className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (!isPlaying && selectedIndex === 0) {
              onChangeIndex(maxIdx);
            }
            setIsPlaying((p) => !p);
          }}
          title={isPlaying ? 'Pause route playback' : 'Play route history'}
          aria-label={isPlaying ? 'Pause route playback' : 'Play route history'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>

        <input
          type="range"
          min={0}
          max={maxIdx}
          value={sliderVal}
          onChange={(e) => {
            setIsPlaying(false);
            onChangeIndex(maxIdx - Number(e.target.value));
          }}
          aria-label="Location history timeline"
          className="flex-1 accent-emerald-500 h-2 bg-slate-700 rounded-lg cursor-pointer"
        />

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            onChangeIndex(0);
          }}
          title="Latest sighting"
          aria-label="Latest sighting"
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-200 hover:text-white hover:bg-slate-700/70 transition-colors cursor-pointer"
        >
          <SkipForward className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
