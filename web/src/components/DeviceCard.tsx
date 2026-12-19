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
      className={`inline-flex items-center gap-1 text-[11px] font-mono ${color}`}
      title={`Battery: ${label}`}
    >
      <Icon className="w-3.5 h-3.5" />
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
          ? 'bg-slate-500'
          : 'bg-slate-600';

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
      className={`group rounded-2xl p-3.5 transition-all duration-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
        isSelected
          ? 'glass-card-active'
          : 'glass-card hover:bg-slate-800/80 hover:border-slate-600/60'
      } ${!device.isActive ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start gap-3">
        {/* Colored device icon */}
        <div className="relative shrink-0 mt-0.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-950 shadow-md"
            style={{
              backgroundColor: device.color,
              boxShadow: `0 4px 14px ${device.color}44`,
            }}
          >
            <DeviceIcon icon={device.icon} className="w-5 h-5" />
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${freshnessColor}`}
            title={`Status: ${freshness}`}
          />
        </div>

        {/* Main details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white truncate">
              {device.name}
            </h3>
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              {latestReport ? formatRelativeTime(latestReport.timestamp) : 'No signal'}
            </span>
          </div>

          <p className="text-xs text-slate-300 mt-0.5 truncate flex items-center gap-1">
            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
            {latestReport
              ? address ||
                `${latestReport.latitude.toFixed(4)}, ${latestReport.longitude.toFixed(4)}`
              : device.isActive
                ? 'Waiting for Apple Find My report…'
                : 'Paused'}
          </p>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-2 text-[11px] text-slate-400">
            {distanceText && (
              <span className="text-emerald-300 font-medium">{distanceText}</span>
            )}
            {latestReport && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Radio className="w-3 h-3 text-slate-500" />±{latestReport.accuracy}m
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

      {/* Expanded quick actions when selected */}
      {isSelected && (
        <div className="mt-3 pt-2.5 border-t border-slate-700/60 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            {latestReport && (
              <>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${latestReport.latitude},${latestReport.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 transition-colors cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Directions
                </a>
                <button
                  type="button"
                  onClick={handleCopyCoords}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800/90 text-slate-200 hover:bg-slate-700 text-xs transition-colors cursor-pointer"
                  title="Copy coordinates"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copied ? 'Copied' : 'Coords'}
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              title="Edit tracker"
              aria-label="Edit tracker"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              title="Delete tracker"
              aria-label="Delete tracker"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
