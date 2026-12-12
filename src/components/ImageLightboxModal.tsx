import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Maximize2, Minimize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatBytes } from '../lib/media';

export interface LightboxImageData {
  url: string;
  name: string;
  size?: number;
  senderName?: string;
  timestampLabel?: string;
}

interface ImageLightboxModalProps {
  image: LightboxImageData | null;
  onClose: () => void;
}

export function ImageLightboxModal({ image, onClose }: ImageLightboxModalProps) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [image?.url]);

  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [image, onClose]);

  return (
    <AnimatePresence>
      {image && (
        <motion.div
          key="pulse-image-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-xl flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={`Image preview: ${image.name}`}
        >
          {/* Top Cinema Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-16 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/10 bg-black/45 shrink-0 text-white"
          >
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold truncate">{image.name}</p>
              <p className="text-[11px] text-white/60 font-mono-tabular truncate">
                {[
                  image.senderName,
                  image.timestampLabel,
                  typeof image.size === 'number' && image.size > 0 ? formatBytes(image.size) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Reset zoom' : 'Zoom image'}
                title={zoomed ? 'Fit to screen' : 'Zoom in'}
                className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                <span className="hidden sm:inline">{zoomed ? 'Fit' : 'Zoom'}</span>
              </button>

              <a
                href={image.url}
                download={image.name}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#6c5ef9] hover:bg-[#7c6ffc] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Download</span>
              </a>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close image preview"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Stage */}
          <div className="flex-1 overflow-auto flex items-center justify-center p-4 sm:p-8">
            <motion.img
              src={image.url}
              alt={image.name}
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: zoomed ? 1.55 : 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => {
                e.stopPropagation();
                setZoomed((z) => !z);
              }}
              className={`max-h-full max-w-full rounded-2xl shadow-2xl select-none transition-transform duration-200 ${
                zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
              } object-contain`}
            />
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="pb-4 px-4 flex justify-center text-[11px] text-white/55 pointer-events-none"
          >
            <span className="inline-flex items-center gap-1.5">
              {zoomed ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              Click image to {zoomed ? 'fit screen' : 'zoom'} · Press Esc to close
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
