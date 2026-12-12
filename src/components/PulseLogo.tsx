interface PulseLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function PulseLogo({
  size = 'md',
  showWordmark = false,
  className = '',
}: PulseLogoProps) {
  const boxSize =
    size === 'sm' ? 'h-7 w-7 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-2xl' : 'h-9 w-9 rounded-xl';
  const svgSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-[18px] h-[18px]';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`${boxSize} relative inline-flex items-center justify-center bg-gradient-to-br from-[#635BFF] via-[#4F46E5] to-[#06B6D4] text-white shadow-[0_6px_18px_-4px_rgba(99,91,255,0.55)] ring-1 ring-white/20 shrink-0`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={svgSize}
        >
          <path
            d="M2.5 12.5H6.2L8.9 5.5L12.6 18.5L15.8 9.8L18.1 12.5H21.5"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {showWordmark && (
        <span className={`font-display ${textSize} font-bold tracking-[-0.02em] text-[var(--p-text)]`}>
          PULSE
        </span>
      )}
    </span>
  );
}
