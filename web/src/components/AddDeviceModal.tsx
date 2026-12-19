import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  FileJson,
  KeyRound,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { DEVICE_COLORS, DEVICE_ICON_OPTIONS, DeviceIcon } from './DeviceIcons';
import { deriveKeyInfo, generateFindMyKeys } from '../lib/crypto';
import { parseMaclessDevicesJson, triggerFileDownload } from '../lib/storage';
import type { Device, DeviceIconName, GeneratedKeyBundle } from '../types';

type TabMode = 'generate' | 'import' | 'manual';

interface AddDeviceModalProps {
  onClose: () => void;
  onAddDevices: (devices: Device[]) => void;
}

export function AddDeviceModal({ onClose, onAddDevices }: AddDeviceModalProps) {
  const [tab, setTab] = useState<TabMode>('import');

  // Shared metadata for Generate / Manual
  const [name, setName] = useState('ESP32C3_Tag');
  const [color, setColor] = useState(DEVICE_COLORS[0].value);
  const [icon, setIcon] = useState<DeviceIconName>('tag');

  // Generate tab state
  const [keyCount, setKeyCount] = useState(1);
  const [generated, setGenerated] = useState<GeneratedKeyBundle | null>(null);
  const [addedGenerated, setAddedGenerated] = useState(false);

  // Import tab state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // Manual key tab state
  const [manualPrivKey, setManualPrivKey] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const manualPreview = useMemo(() => {
    if (!manualPrivKey.trim()) return null;
    try {
      return deriveKeyInfo(manualPrivKey.trim());
    } catch {
      return null;
    }
  }, [manualPrivKey]);

  const handleGenerate = () => {
    const bundle = generateFindMyKeys(name, keyCount, color, icon);
    setGenerated(bundle);
    setAddedGenerated(false);
  };

  const handleAddGenerated = () => {
    if (!generated) return;
    onAddDevices([generated.device]);
    setAddedGenerated(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setJsonText(content);
      try {
        const imported = parseMaclessDevicesJson(content);
        onAddDevices(imported);
        onClose();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Invalid JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const handleImportPaste = () => {
    setImportError(null);
    try {
      const imported = parseMaclessDevicesJson(jsonText);
      onAddDevices(imported);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Invalid JSON format.');
    }
  };

  const handleAddManual = () => {
    setManualError(null);
    try {
      const info = deriveKeyInfo(manualPrivKey.trim());
      const device: Device = {
        id: crypto.randomUUID(),
        numericId: Math.floor(Math.random() * 10_000_000),
        name: name.trim() || 'Custom Tag',
        privateKey: info.privateKeyBase64,
        additionalKeys: [],
        color,
        icon,
        isActive: true,
        createdAt: Date.now(),
      };
      onAddDevices([device]);
      onClose();
    } catch {
      setManualError('Enter a valid base64-encoded 28-byte P-224 private key.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Add Find My Tracker"
    >
      <div className="glass-panel w-full sm:max-w-xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col pb-[env(safe-area-inset-bottom)]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/70">
          <div>
            <h2 className="text-lg font-bold text-white tracking-[-0.02em]">
              Add Find My Tracker
            </h2>
            <p className="text-sm text-slate-300 mt-0.5">
              All cryptographic keys stay encrypted and private.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-2 px-6 pt-4">
          {[
            { id: 'import' as TabMode, label: 'Import', Icon: FileJson },
            { id: 'generate' as TabMode, label: 'Generate', Icon: Sparkles },
            { id: 'manual' as TabMode, label: 'Key', Icon: KeyRound },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[42px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-200 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {tab === 'import' && (
            <>
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-600/80 hover:border-emerald-400/70 rounded-2xl p-6 text-center transition-colors cursor-pointer bg-slate-900/40"
              >
                <Upload className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-white">
                  Click to upload <code className="text-emerald-300">*_devices.json</code>
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Compatible with Macless-Haystack &amp; OpenHaystack JSON exports
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Or paste JSON directly
                </label>
                <textarea
                  rows={4}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder='[{"id": 12345, "name": "ESP32C3", "privateKey": "...", "colorComponents": [0,1,0,1], "icon": "", "isActive": true}]'
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3 py-2.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>

              {importError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                  {importError}
                </p>
              )}

              <button
                type="button"
                disabled={!jsonText.trim()}
                onClick={handleImportPaste}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 disabled:opacity-40 transition-colors cursor-pointer"
              >
                Import Devices
              </button>
            </>
          )}

          {(tab === 'generate' || tab === 'manual') && (
            <>
              {/* Shared Name / Color / Icon picker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Device Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Backpack ESP32"
                    className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400"
                  />
                </div>

                {tab === 'generate' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Rotating Keys (1–50)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={keyCount}
                      onChange={(e) =>
                        setKeyCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                      }
                      className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                )}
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
                      title={c.name}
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
                <label className="block text-sm font-medium text-slate-200 mb-1.5">
                  Icon
                </label>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {DEVICE_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setIcon(opt.id)}
                      title={opt.label}
                      className={`min-h-[54px] flex flex-col items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                        icon === opt.id
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-slate-900/75 border-slate-700/80 text-slate-300 hover:text-white'
                      }`}
                    >
                      <DeviceIcon icon={opt.id} className="w-4 h-4" />
                      <span className="truncate max-w-full px-1">{opt.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'generate' && (
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleGenerate}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {generated ? 'Regenerate P-224 Keypair' : 'Generate P-224 Keypair in Browser'}
              </button>

              {generated && (
                <div className="rounded-2xl bg-slate-900/90 border border-emerald-500/30 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                      <Cpu className="w-4 h-4" />
                      Ready to flash ({generated.keyfileBytes.length} bytes,{' '}
                      {generated.keyInfos.length}{' '}
                      {generated.keyInfos.length === 1 ? 'key' : 'keys'})
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      BLE MAC: {generated.keyInfos[generated.keyInfos.length - 1].bleMac}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          `${generated.device.name.replace(/\s+/g, '_')}_keyfile`,
                          generated.keyfileBytes,
                          'application/octet-stream'
                        )
                      }
                      className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400" />
                      _keyfile (ESP32)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          `${generated.device.name.replace(/\s+/g, '_')}_devices.json`,
                          generated.devicesJson,
                          'application/json'
                        )
                      }
                      className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-400" />
                      _devices.json
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          `${generated.device.name.replace(/\s+/g, '_')}.keys`,
                          generated.keysTxt,
                          'text/plain'
                        )
                      }
                      className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" />
                      .keys Backup
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 text-[11px] font-mono text-slate-300 overflow-x-auto">
                    <div className="text-slate-500 mb-1"># ESP32-C3 (4MB) flash command:</div>
                    esptool --chip esp32c3 write-flash --flash-mode dio --flash-size 4MB 0x0
                    bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin 0x110000{' '}
                    {generated.device.name.replace(/\s+/g, '_')}_keyfile
                  </div>

                  <button
                    type="button"
                    disabled={addedGenerated}
                    onClick={handleAddGenerated}
                    className={`w-full py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      addedGenerated
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-white text-slate-950 hover:bg-slate-200'
                    }`}
                  >
                    {addedGenerated ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" /> Added to My Trackers
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" /> Add Directly to My Trackers
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'manual' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Private Key (Base64, 28-byte P-224)
                </label>
                <input
                  type="text"
                  value={manualPrivKey}
                  onChange={(e) => setManualPrivKey(e.target.value)}
                  placeholder="Paste base64 private key from .keys or _devices.json"
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700 px-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              {manualPreview && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-[11px] font-mono text-emerald-200 space-y-1">
                  <div>Valid P-224 key detected</div>
                  <div className="text-slate-300">BLE MAC: {manualPreview.bleMac}</div>
                  <div className="text-slate-400 truncate">
                    Hashed ID: {manualPreview.hashedAdvKeyBase64}
                  </div>
                </div>
              )}

              {manualError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                  {manualError}
                </p>
              )}

              <button
                type="button"
                disabled={!manualPreview}
                onClick={handleAddManual}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400 disabled:opacity-40 transition-colors cursor-pointer"
              >
                Save Tracker
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
