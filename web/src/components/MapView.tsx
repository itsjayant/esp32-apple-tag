import { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Radio,
  Route,
} from 'lucide-react';
import { getMarkerSvgPath } from './DeviceIcons';
import { formatRelativeTime, getFreshnessLevel } from '../lib/api';
import type {
  AppPreferences,
  Device,
  LocationReport,
  MapStyle,
  UserCoordinates,
} from '../types';

const TILE_LAYERS: Record<
  MapStyle,
  {
    url: string;
    overlays?: string[];
    attribution: string;
    label: string;
    maxZoom: number;
  }
> = {
  dark: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    label: 'Dark',
    maxZoom: 19,
  },
  light: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    label: 'Light',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    overlays: [
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    ],
    attribution: 'Tiles &copy; Esri',
    label: 'Satellite',
    maxZoom: 19,
  },
};

interface MapViewProps {
  devices: Device[];
  reportsByDevice: Record<string, LocationReport[]>;
  selectedDeviceId: string | null;
  selectedReportIndex: number; // 0 = latest report for selected device
  onSelectDevice: (id: string) => void;
  onSelectReportIndex: (index: number) => void;
  userCoords: UserCoordinates | null;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  flyToTrigger: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function MapView({
  devices,
  reportsByDevice,
  selectedDeviceId,
  selectedReportIndex,
  onSelectDevice,
  onSelectReportIndex,
  userCoords,
  preferences,
  onUpdatePreferences,
  flyToTrigger,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayersRef = useRef<L.TileLayer[]>([]);
  const overlaysRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const hasAutoFittedRef = useRef(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: false,
      attributionControl: true,
    });

    overlaysRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayersRef.current = [];
      overlaysRef.current = null;
      userLayerRef.current = null;
    };
  }, []);

  // Swap basemap tiles (and label overlays) when mapStyle changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const layer of tileLayersRef.current) {
      map.removeLayer(layer);
    }
    tileLayersRef.current = [];

    const cfg = TILE_LAYERS[preferences.mapStyle];
    const base = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    base.bringToBack();
    tileLayersRef.current.push(base);

    if (cfg.overlays) {
      for (const overlayUrl of cfg.overlays) {
        const labelLayer = L.tileLayer(overlayUrl, {
          maxZoom: cfg.maxZoom,
          opacity: 0.92,
        }).addTo(map);
        tileLayersRef.current.push(labelLayer);
      }
    }
  }, [preferences.mapStyle]);

  // Render user GPS location marker
  useEffect(() => {
    const group = userLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (!userCoords) return;

    if (userCoords.accuracy && userCoords.accuracy < 5000) {
      L.circle([userCoords.latitude, userCoords.longitude], {
        radius: userCoords.accuracy,
        color: '#38bdf8',
        weight: 1,
        opacity: 0.35,
        fillColor: '#38bdf8',
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(group);
    }

    const userIcon = L.divIcon({
      className: '',
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `
        <div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
          <span class="marker-pulse" style="position:absolute;inset:0;border-radius:9999px;background:rgba(56,189,248,0.45);"></span>
          <span style="position:relative;width:13px;height:13px;border-radius:9999px;background:#38bdf8;border:2.5px solid #ffffff;box-shadow:0 2px 10px rgba(56,189,248,0.8);"></span>
        </div>
      `,
    });

    L.marker([userCoords.latitude, userCoords.longitude], {
      icon: userIcon,
      zIndexOffset: -50,
    })
      .bindTooltip('Your Location', { direction: 'top', offset: [0, -10] })
      .addTo(group);
  }, [userCoords]);

  // Render device markers, accuracy circles, and movement trails
  useEffect(() => {
    const group = overlaysRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    const boundsPoints: L.LatLngExpression[] = [];

    for (const device of devices) {
      if (!device.isActive) continue;
      const history = reportsByDevice[device.id] || [];
      if (history.length === 0) continue;

      const isSelected = device.id === selectedDeviceId;
      const activeIdx = isSelected
        ? Math.min(selectedReportIndex, history.length - 1)
        : 0;
      const activeReport = history[activeIdx];
      boundsPoints.push([activeReport.latitude, activeReport.longitude]);

      // Movement trail for selected device (or subtle trail if only 1 device)
      if (preferences.showTrail && isSelected && history.length > 1) {
        const chronological = [...history].reverse();
        const coords: L.LatLngExpression[] = chronological.map((r) => [
          r.latitude,
          r.longitude,
        ]);

        // Outer glow
        L.polyline(coords, {
          color: device.color,
          weight: 6,
          opacity: 0.22,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        // Crisp core path
        L.polyline(coords, {
          color: device.color,
          weight: 2.5,
          opacity: 0.85,
          dashArray: '6 6',
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        // Waypoint dots along history
        history.forEach((pt, idx) => {
          if (idx === activeIdx) return;
          const dot = L.circleMarker([pt.latitude, pt.longitude], {
            radius: 4.5,
            color: '#0f172a',
            weight: 1.5,
            fillColor: device.color,
            fillOpacity: idx === 0 ? 0.95 : 0.6,
          });
          dot.bindTooltip(
            `<div style="font-family:Fira Sans,sans-serif;font-size:11px;">
              <strong>${escapeHtml(device.name)}</strong><br/>
              ${new Date(pt.timestamp).toLocaleString()}<br/>
              ±${pt.accuracy}m accuracy
            </div>`,
            { direction: 'top', offset: [0, -6] }
          );
          dot.on('click', () => onSelectReportIndex(idx));
          dot.addTo(group);
        });
      }

      // Accuracy radius circle
      if (preferences.showAccuracyCircle && activeReport.accuracy > 0) {
        L.circle([activeReport.latitude, activeReport.longitude], {
          radius: Math.max(10, activeReport.accuracy),
          color: device.color,
          weight: isSelected ? 1.5 : 1,
          opacity: isSelected ? 0.6 : 0.3,
          fillColor: device.color,
          fillOpacity: isSelected ? 0.14 : 0.06,
          interactive: false,
        }).addTo(group);
      }

      // Main marker pin
      const freshness = getFreshnessLevel(activeReport.timestamp);
      const showPulse = isSelected || freshness === 'live';
      const svgInner = getMarkerSvgPath(device.icon);

      const icon = L.divIcon({
        className: '',
        iconSize: [44, 58],
        iconAnchor: [22, 22],
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;cursor:pointer;">
            <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
              ${
                showPulse
                  ? `<span class="marker-pulse" style="position:absolute;inset:2px;border-radius:9999px;background:${device.color};opacity:0.45;"></span>`
                  : ''
              }
              <div style="
                position:relative;
                width:${isSelected ? '40px' : '34px'};
                height:${isSelected ? '40px' : '34px'};
                border-radius:9999px;
                background:${device.color};
                border:${isSelected ? '3px solid #ffffff' : '2.5px solid rgba(255,255,255,0.9)'};
                box-shadow:0 6px 20px rgba(0,0,0,0.55), 0 0 18px ${device.color}66;
                display:flex;
                align-items:center;
                justify-content:center;
                transition:transform 0.2s ease;
              ">
                <svg xmlns="http://www.w3.org/2000/svg" width="${isSelected ? '19' : '16'}" height="${isSelected ? '19' : '16'}" viewBox="0 0 24 24" fill="none" stroke="#0b1120" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                  ${svgInner}
                </svg>
              </div>
            </div>
            <div style="
              margin-top:4px;
              padding:3px 10px;
              border-radius:9999px;
              background:rgba(11,17,32,0.95);
              border:1.5px solid ${isSelected ? device.color : 'rgba(148,163,184,0.45)'};
              color:#ffffff;
              font-size:13px;
              font-weight:700;
              letter-spacing:-0.01em;
              white-space:nowrap;
              box-shadow:0 4px 14px rgba(0,0,0,0.55);
            ">
              ${escapeHtml(device.name)}
            </div>
          </div>
        `,
      });

      const marker = L.marker([activeReport.latitude, activeReport.longitude], {
        icon,
        zIndexOffset: isSelected ? 500 : 100,
      });

      marker.bindPopup(
        `
          <div style="min-width:210px;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;">
              <span style="font-weight:700;font-size:16px;color:#ffffff;">${escapeHtml(device.name)}</span>
              <span style="font-size:12px;padding:3px 8px;border-radius:999px;background:${device.color}28;color:${device.color};font-weight:700;">
                ${formatRelativeTime(activeReport.timestamp)}
              </span>
            </div>
            <div style="font-family:'SF Mono','JetBrains Mono',monospace;font-size:13px;color:#e2e8f0;margin-bottom:6px;">
              ${activeReport.latitude.toFixed(5)}, ${activeReport.longitude.toFixed(5)}
            </div>
            <div style="font-size:13px;color:#cbd5e1;line-height:1.5;margin-bottom:10px;">
              Seen: ${new Date(activeReport.timestamp).toLocaleString()}<br/>
              Accuracy: ±${activeReport.accuracy}m • Confidence: ${activeReport.confidence}
            </div>
            <a href="https://www.google.com/maps/dir/?api=1&destination=${activeReport.latitude},${activeReport.longitude}" target="_blank" rel="noopener noreferrer"
              style="display:inline-flex;align-items:center;gap:4px;font-size:14px;font-weight:700;color:#4ade80;text-decoration:none;">
              Open Directions ↗
            </a>
          </div>
        `,
        { offset: [0, -18] }
      );

      marker.on('click', () => onSelectDevice(device.id));
      marker.addTo(group);
    }

    // Auto-fit once on initial data load
    if (!hasAutoFittedRef.current && boundsPoints.length > 0) {
      hasAutoFittedRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 16, { animate: true });
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [90, 90], maxZoom: 16 });
      }
    } else if (!hasAutoFittedRef.current && userCoords) {
      map.setView([userCoords.latitude, userCoords.longitude], 14, { animate: true });
    }
  }, [
    devices,
    reportsByDevice,
    selectedDeviceId,
    selectedReportIndex,
    preferences.showAccuracyCircle,
    preferences.showTrail,
    userCoords,
    onSelectDevice,
    onSelectReportIndex,
  ]);

  // Smooth flyTo when selecting a device or scrubbing timeline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedDeviceId) return;
    const history = reportsByDevice[selectedDeviceId] || [];
    if (history.length === 0) return;
    const target = history[Math.min(selectedReportIndex, history.length - 1)];
    if (!target) return;
    map.flyTo([target.latitude, target.longitude], Math.max(map.getZoom(), 15), {
      duration: 0.65,
    });
  }, [selectedDeviceId, selectedReportIndex, flyToTrigger]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = [];
    for (const d of devices) {
      const latest = reportsByDevice[d.id]?.[0];
      if (d.isActive && latest) pts.push([latest.latitude, latest.longitude]);
    }
    if (userCoords) pts.push([userCoords.latitude, userCoords.longitude]);
    if (pts.length === 1) {
      map.flyTo(pts[0], 16, { duration: 0.6 });
    } else if (pts.length > 1) {
      map.flyToBounds(L.latLngBounds(pts), { padding: [90, 90], maxZoom: 16, duration: 0.6 });
    }
  };

  const handleLocateMe = () => {
    const map = mapRef.current;
    if (!map || !userCoords) return;
    map.flyTo([userCoords.latitude, userCoords.longitude], 16, { duration: 0.6 });
  };

  return (
    <div
      className={`relative w-full h-full ${
        preferences.mapStyle === 'dark' ? 'map-dark-tiles' : ''
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-right basemap style switcher (compact on mobile so it never collides with top-left TagRadar pill) */}
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 sm:top-4 sm:right-4 z-[450] flex items-center gap-0.5 sm:gap-1 p-1 rounded-2xl glass-panel">
        <span className="hidden md:flex items-center px-2 text-slate-300">
          <Layers className="w-4 h-4" />
        </span>
        {(['dark', 'light', 'satellite'] as MapStyle[]).map((style) => {
          const active = preferences.mapStyle === style;
          const shortLabel = style === 'satellite' ? 'Sat' : TILE_LAYERS[style].label;
          return (
            <button
              key={style}
              type="button"
              onClick={() => onUpdatePreferences({ mapStyle: style })}
              className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-200 hover:text-white hover:bg-slate-700/70'
              }`}
            >
              <span className="sm:hidden">{shortLabel}</span>
              <span className="hidden sm:inline">{TILE_LAYERS[style].label}</span>
            </button>
          );
        })}
      </div>

      {/* Right-side floating map controls (compact stack on mobile so they stay cleanly above the half sheet) */}
      <div className="absolute top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] right-3 sm:top-20 sm:right-4 z-[450] flex flex-col gap-2">
        <div className="flex flex-col rounded-2xl glass-panel overflow-hidden divide-y divide-slate-700/70">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="Zoom in"
            aria-label="Zoom in"
            className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center text-slate-100 hover:bg-slate-700/70 hover:text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="Zoom out"
            aria-label="Zoom out"
            className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center text-slate-100 hover:bg-slate-700/70 hover:text-white transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="flex flex-col rounded-2xl glass-panel overflow-hidden divide-y divide-slate-700/70">
          <button
            type="button"
            onClick={handleFitAll}
            title="Fit all trackers"
            aria-label="Fit all trackers"
            className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center text-slate-100 hover:bg-slate-700/70 hover:text-white transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={!userCoords}
            title={userCoords ? 'Center on your location' : 'Location unavailable'}
            aria-label="Center on your location"
            className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center text-slate-100 hover:bg-slate-700/70 hover:text-sky-400 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Crosshair className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdatePreferences({ showTrail: !preferences.showTrail })
            }
            title="Toggle movement trail"
            aria-label="Toggle movement trail"
            className={`hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center transition-colors cursor-pointer ${
              preferences.showTrail
                ? 'text-emerald-400 bg-emerald-500/20'
                : 'text-slate-300 hover:text-white hover:bg-slate-700/70'
            }`}
          >
            <Route className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdatePreferences({
                showAccuracyCircle: !preferences.showAccuracyCircle,
              })
            }
            title="Toggle accuracy radius"
            aria-label="Toggle accuracy radius"
            className={`hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center transition-colors cursor-pointer ${
              preferences.showAccuracyCircle
                ? 'text-emerald-400 bg-emerald-500/20'
                : 'text-slate-300 hover:text-white hover:bg-slate-700/70'
            }`}
          >
            <Radio className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
