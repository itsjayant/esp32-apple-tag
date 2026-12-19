import { useMemo, useState } from 'react';
import { Download, Save, Trash2, X } from 'lucide-react';
import { DEVICE_COLORS, DEVICE_ICON_OPTIONS, DeviceIcon } from './DeviceIcons';
import { deriveKeyInfo } from '../lib/crypto';
import { exportDevicesToMaclessJson, triggerFileDownload } from '../lib/storage';
import type { Device, DeviceIconName } from '../types';

interface EditDeviceModalProps {
  device: Device;
  onClose: () => void;
  onSave: (updated: Device) => void;
  onDelete: () => void;
}

export function EditDeviceModal({
  device,
  onClose,
  onSave,
  onDelete,
}: EditDeviceModalProps) {
  const [name, setName] = useState(device.name);
  const [color, setColor] = useState(device.color);
  const [icon, setIcon] = useState<DeviceIconName>(device.icon);
  const [isActive, setIsActive] = useState(device.isActive);

  const keyInfo = useMemo(() => {
    try {
      return deriveKeyInfo(device.privateKey);
    } catch {
      return null;
    }
  }, [device.privateKey]);

  const handleSave = () => {
    onSave({
      ...device,
      name: name.trim() || device.name,
      color,
      icon,
      isActive,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Tracker"
    >
      <div className="glass-panel w-full sm:max-w-md max-h-[92dvh] rounded-t-3xl sm:rounded-3xl overflow-hidden overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/60">
          <h2 className="text-base font-bold text-white">Edit Tracker</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Tracker Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Pin Color
            </label>
            <div className="flex flex-wrap gap-2">
              {DEVICE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setColor(c.value)}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    color === c.value
                      ? 'ring-2 ring-white scale-110'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Icon
            </label>
            <div className="grid grid-cols-6 gap-1.5">
              {DEVICE_ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  title={opt.label}
                  className={`flex items-center justify-center py-2.5 rounded-xl border transition-colors cursor-pointer ${
                    icon === opt.id
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-slate-900/60 border-slate-700/70 text-slate-400 hover:text-white'
                  }`}
                >
                  <DeviceIcon icon={opt.id} className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900/60 border border-slate-800 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-white">Active Tracking</div>
              <div className="text-[11px] text-slate-400">
                Include this tag in Find My queries &amp; map view
              </div>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 cursor-pointer"
            />
          </label>

          {keyInfo && (
            <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-[11px] font-mono text-slate-400 space-y-1">
              <div>
                BLE MAC: <span className="text-slate-200">{keyInfo.bleMac}</span>
              </div>
              <div className="truncate">
                Hashed ID: <span className="text-slate-200">{keyInfo.hashedAdvKeyBase64}</span>
              </div>
              <div>
                Keys: <span className="text-slate-200">{1 + device.additionalKeys.length}</span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    `${name.replace(/\s+/g, '_')}_devices.json`,
                    exportDevicesToMaclessJson([device]),
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete();
                  onClose();
                }}
                className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                title="Delete tracker"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
