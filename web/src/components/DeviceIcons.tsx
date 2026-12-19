import {
  Backpack,
  Bike,
  Briefcase,
  Camera,
  Car,
  Cpu,
  Headphones,
  KeyRound,
  Laptop,
  PawPrint,
  Wallet,
  Watch,
} from 'lucide-react';
import type { DeviceIconName } from '../types';

export const DEVICE_COLORS = [
  { name: 'Emerald', value: '#22c55e' },
  { name: 'Sky', value: '#38bdf8' },
  { name: 'Violet', value: '#a855f7' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Rose', value: '#f43f5e' },
  { name: 'Cyan', value: '#06b6d4' },
  { name: 'Orange', value: '#f97316' },
  { name: 'Indigo', value: '#6366f1' },
];

export const DEVICE_ICON_OPTIONS: { id: DeviceIconName; label: string }[] = [
  { id: 'tag', label: 'Tag / ESP32' },
  { id: 'key', label: 'Keys' },
  { id: 'backpack', label: 'Backpack' },
  { id: 'bike', label: 'Bike' },
  { id: 'car', label: 'Car' },
  { id: 'wallet', label: 'Wallet' },
  { id: 'luggage', label: 'Luggage' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'pet', label: 'Pet' },
  { id: 'watch', label: 'Watch' },
  { id: 'camera', label: 'Camera' },
  { id: 'headphones', label: 'Audio' },
];

export function DeviceIcon({
  icon,
  className = 'w-4 h-4',
}: {
  icon: DeviceIconName;
  className?: string;
}) {
  switch (icon) {
    case 'key':
      return <KeyRound className={className} />;
    case 'backpack':
      return <Backpack className={className} />;
    case 'bike':
      return <Bike className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'luggage':
      return <Briefcase className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'pet':
      return <PawPrint className={className} />;
    case 'watch':
      return <Watch className={className} />;
    case 'camera':
      return <Camera className={className} />;
    case 'headphones':
      return <Headphones className={className} />;
    case 'tag':
    default:
      return <Cpu className={className} />;
  }
}

// Crisp minimal SVG paths for Leaflet HTML divIcon markers
export function getMarkerSvgPath(icon: DeviceIconName): string {
  switch (icon) {
    case 'key':
      return '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8"/><path d="m15 8 2 2"/><path d="m18 5 2 2"/>';
    case 'backpack':
      return '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M8 21v-5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v5"/>';
    case 'bike':
      return '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>';
    case 'car':
      return '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>';
    case 'wallet':
      return '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>';
    case 'luggage':
      return '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>';
    case 'laptop':
      return '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>';
    case 'pet':
      return '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>';
    case 'watch':
      return '<circle cx="12" cy="12" r="6"/><polyline points="12 10 12 12 13 13"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/>';
    case 'camera':
      return '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>';
    case 'headphones':
      return '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>';
    case 'tag':
    default:
      return '<rect width="14" height="14" x="5" y="5" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v3"/><path d="M15 19v3"/><path d="M9 2v3"/><path d="M9 19v3"/><path d="M2 15h3"/><path d="M19 15h3"/><path d="M2 9h3"/><path d="M19 9h3"/>';
  }
}
