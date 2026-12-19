import React, { useState } from 'react';
import {
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  Check,
  Copy,
  Edit3,
  MapPin,
  Navigation,
  Radio,
  Trash2,
} from 'lucide-react';
import { DeviceIcon } from './DeviceIcons';
import {
  formatDistance,
  formatRelativeTime,
  getFreshnessLevel,
  haversineMeters,
} from '../lib/api';
import type { BatteryStatus, Device, LocationReport, UserCoordinates } from '../types';

interface DeviceCardProps {
  device: Device;
  latestReport?: LocationReport;
  historyCount: number;
  address?: string;
  userCoords: UserCoordinates | null;
  isSelected: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function BatteryBadge({ status }: { status?: BatteryStatus }) {
  if (!status || status === 'unknown') return null;
  const config: Record<
    Exclude<BatteryStatus, 'unknown'>,
    { label: string; color: string; Icon: typeof BatteryFull }
  > = {
    ok: { label: 'OK', color: 'text-emerald-400', Icon: BatteryFull },
    medium: { label: 'Med', color: 'text-amber-400', Icon: BatteryMedium },
    low: { label: 'Low', color: 'text-orange-400', Icon: BatteryLow },
    criticalLow: { label: 'Crit', color: 'text-rose-400', Icon: BatteryWarning },
  };
  const { label, color, Icon } = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold font-mono ${color}`}
      title={`Battery: ${label}`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </span>
  );
}

export function DeviceCard({
  device,
  latestReport,
  historyCount,
  address,
  userCoords,
  isSelected,
  onSelect,
  onEdit,
  onDelete,
}: DeviceCardProps) {
  const [copied, setCopied] = useState(false);

  const freshness = getFreshnessLevel(latestReport?.timestamp);
  const freshnessColor =
    freshness === 'live'
      ? 'bg-emerald-400'
      : freshness === 'recent'
        ? 'bg-amber-400'
        : freshness === 'stale'
          ? 'bg-slate-400'
          : 'bg-slate-500';

  const distanceText =
    latestReport && userCoords
      ? formatDistance(
          haversineMeters(
            userCoords.latitude,
            userCoords.longitude,
            latestReport.latitude,
            latestReport.longitude
          )
        )
      : null;

  const handleCopyCoords = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!latestReport) return;
    navigator.clipboard.writeText(
      `${latestReport.latitude.toFixed(6)}, ${latestReport.longitude.toFixed(6)}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group rounded-2xl p-4 transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
        isSelected
          ? 'glass-card-active'
          : 'glass-card hover:bg-slate-800/95 hover:border-slate-500/60'
      } ${!device.isActive ? 'opacity-65' : ''}`}
    >
      <div className="flex items-start gap-3.5">
        {/* Colored device icon (48px native iOS list avatar size) */}
        <div className="relative shrink-0">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-slate-950 shadow-md"
            style={{
              backgroundColor: device.color,
              boxShadow: `0 6px 16px ${device.color}40`,
            }}
          >
            <DeviceIcon icon={device.icon} className="w-6 h-6" />
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#111a2e] ${freshnessColor}`}
            title={`Status: ${freshness}`}
          />
        </div>

        {/* Crisp typography hierarchy (16px title / 14px location / 13px telemetry) */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-white tracking-[-0.01em] truncate">
              {device.name}
            </h3>
            <span className="text-xs font-medium font-mono text-slate-300 shrink-0">
              {latestReport ? formatRelativeTime(latestReport.timestamp) : 'No signal'}
            </span>
          </div>

          <p className="text-sm text-slate-200 mt-1 truncate flex items-center gap-1.5 leading-snug">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            {latestReport
              ? address ||
                `${latestReport.latitude.toFixed(4)}, ${latestReport.longitude.toFixed(4)}`
              : device.isActive
                ? 'Waiting for Apple Find My report…'
                : 'Tracking paused'}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[13px] text-slate-300">
            {distanceText && (
              <span className="text-emerald-300 font-semibold">{distanceText}</span>
            )}
            {latestReport && (
              <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                <Radio className="w-3.5 h-3.5 text-slate-400" />±{latestReport.accuracy}m
              </span>
            )}
            {historyCount > 0 && (
              <span className="font-mono text-slate-400">
                {historyCount} {historyCount === 1 ? 'ping' : 'pings'}
              </span>
            )}
            <BatteryBadge status={latestReport?.batteryStatus} />
          </div>
        </div>
      </div>

      {/* Expanded touch-friendly action bar (44px min height on mobile) */}
      {isSelected && (
        <div className="mt-3.5 pt-3 border-t border-slate-700/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {latestReport && (
              <>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${latestReport.latitude},${latestReport.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-sm font-semibold hover:bg-emerald-400 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Navigation className="w-4 h-4" />
                  Directions
                </a>
                <button
                  type="button"
                  onClick={handleCopyCoords}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 text-slate-100 hover:bg-slate-700 text-sm font-medium transition-colors cursor-pointer"
                  title="Copy coordinates"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              title="Edit tracker"
              aria-label="Edit tracker"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-200 bg-slate-800/80 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              title="Delete tracker"
              aria-label="Delete tracker"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rose-300 bg-rose-500/15 hover:text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
