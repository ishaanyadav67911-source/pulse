import { Users } from 'lucide-react';
import { AvatarPreset, UserStatus } from '../types/pulse';

export const AVATAR_PRESET_STYLES: Record<
  AvatarPreset,
  { bg: string; ring: string; label: string }
> = {
  violet: {
    bg: 'bg-gradient-to-br from-[#6D5EF9] to-[#4338CA] text-white',
    ring: 'ring-indigo-400/35',
    label: 'Electric Indigo',
  },
  cyan: {
    bg: 'bg-gradient-to-br from-[#22D3EE] to-[#0284C7] text-slate-950',
    ring: 'ring-cyan-400/35',
    label: 'Signal Cyan',
  },
  obsidian: {
    bg: 'bg-gradient-to-br from-slate-600 to-slate-900 text-slate-100',
    ring: 'ring-slate-400/25',
    label: 'Obsidian Slate',
  },
  emerald: {
    bg: 'bg-gradient-to-br from-[#34D399] to-[#0D9488] text-slate-950',
    ring: 'ring-emerald-400/35',
    label: 'Emerald',
  },
  amber: {
    bg: 'bg-gradient-to-br from-[#FBBF24] to-[#EA580C] text-slate-950',
    ring: 'ring-amber-400/35',
    label: 'Solar Amber',
  },
  rose: {
    bg: 'bg-gradient-to-br from-[#FB7185] to-[#BE185D] text-white',
    ring: 'ring-rose-400/35',
    label: 'Nova Rose',
  },
};

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface AvatarProps {
  name: string;
  preset?: AvatarPreset;
  photoDataUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: UserStatus;
  isGroup?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px] rounded-lg',
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-11 w-11 text-sm rounded-[14px]',
  lg: 'h-14 w-14 text-base rounded-2xl',
  xl: 'h-20 w-20 text-xl rounded-[20px]',
};

export function Avatar({
  name,
  preset = 'violet',
  photoDataUrl,
  size = 'md',
  status,
  isGroup = false,
  className = '',
}: AvatarProps) {
  const style = AVATAR_PRESET_STYLES[preset] || AVATAR_PRESET_STYLES.violet;

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {photoDataUrl && !isGroup ? (
        <img
          src={photoDataUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className={`${SIZE_CLASSES[size]} object-cover ring-1 ${style.ring} shadow-sm`}
        />
      ) : (
        <div
          className={`${SIZE_CLASSES[size]} ${style.bg} ring-1 ${style.ring} flex items-center justify-center font-display font-semibold tracking-tight select-none shadow-sm`}
        >
          {isGroup ? <Users className="w-1/2 h-1/2 stroke-[2]" /> : getInitials(name)}
        </div>
      )}
      {status && status !== 'offline' && (
        <span
          aria-label={status === 'online' ? 'Online' : 'Away'}
          title={status === 'online' ? 'Online' : 'Away'}
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--p-panel)] ${
            status === 'online' ? 'bg-emerald-400' : 'bg-amber-400'
          }`}
        />
      )}
    </div>
  );
}
