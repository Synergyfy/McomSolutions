import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Cropper from 'react-easy-crop';
import { motion, AnimatePresence } from 'motion/react';
import { Crop, ImageIcon, RotateCcw, ZoomIn, ZoomOut, X } from 'lucide-react';

interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ImageCropModalProps {
  open: boolean;
  imageSrc: string;
  /**
   * Legacy initial aspect. Used when it matches a preset or as a free-form
   * starting ratio. Omit to start on the image's original ratio.
   */
  aspect?: number;
  title?: string;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
  /** Upload/use the file exactly as selected. */
  onSkip: () => void;
}

const RATIOS: Array<{ key: string; label: string; value: number | null }> = [
  { key: 'original', label: 'Original', value: null },
  { key: '1:1', label: '1:1', value: 1 },
  { key: '4:3', label: '4:3', value: 4 / 3 },
  { key: '16:9', label: '16:9', value: 16 / 9 },
  { key: '3:2', label: '3:2', value: 3 / 2 },
];

/** Load an image and return its natural dimensions. */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read this image.'));
    image.src = src;
  });
}

/**
 * Renders the rotated image to a canvas and cuts out the selected crop.
 * `pixelCrop` comes from react-easy-crop and is already in rotated space.
 */
async function getCroppedImg(
  imageSrc: string,
  pixelCrop: CropArea,
  rotation = 0,
): Promise<string> {
  const image = await loadImage(imageSrc);
  const radians = (rotation * Math.PI) / 180;
  const sin = Math.abs(Math.sin(radians));
  const cos = Math.abs(Math.cos(radians));

  const rotatedWidth = image.width * cos + image.height * sin;
  const rotatedHeight = image.width * sin + image.height * cos;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rotatedWidth));
  canvas.height = Math.max(1, Math.round(rotatedHeight));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(radians);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);

  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(pixelCrop.width));
  out.height = Math.max(1, Math.round(pixelCrop.height));
  const outCtx = out.getContext('2d');
  if (!outCtx) throw new Error('Canvas is not available in this browser.');

  outCtx.drawImage(
    canvas,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    out.width,
    out.height,
  );

  return out.toDataURL('image/jpeg', 0.92);
}

/** Convert a crop result (data URL) into a File ready for upload. */
export function dataUrlToFile(
  dataUrl: string,
  filename = `image-${Date.now()}.jpg`,
): File {
  const [header, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(header)?.[1] || 'image/jpeg';
  const binary = atob(body ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}

export default function ImageCropModal({
  open,
  imageSrc,
  aspect,
  title = 'Crop image',
  onCancel,
  onApply,
  onSkip,
}: ImageCropModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<CropArea | null>(null);
  const [naturalAspect, setNaturalAspect] = useState<number | null>(null);
  const [customAspect, setCustomAspect] = useState<number | null>(aspect ?? null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset state whenever a new image is opened.
  useEffect(() => {
    if (!open) return;
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
    setCroppedAreaPixels(null);
    setError(null);
    setWorking(false);
    setCustomAspect(aspect ?? null);
  }, [open, imageSrc, aspect]);

  useEffect(() => {
    if (!open || !imageSrc) return;
    let cancelled = false;
    loadImage(imageSrc)
      .then((image) => {
        if (!cancelled && image.height > 0) {
          setNaturalAspect(image.width / image.height);
        }
      })
      .catch(() => {
        if (!cancelled) setNaturalAspect(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, imageSrc]);

  const effectiveAspect = useMemo(() => {
    if (customAspect) return customAspect;
    if (naturalAspect && Number.isFinite(naturalAspect) && naturalAspect > 0) {
      return naturalAspect;
    }
    return 1;
  }, [customAspect, naturalAspect]);

  const onCropComplete = useCallback((_: unknown, pixels: CropArea) => {
    setCroppedAreaPixels(pixels);
  }, []);

  const handleApply = async () => {
    if (!croppedAreaPixels || working) return;
    setWorking(true);
    setError(null);
    try {
      const dataUrl = await getCroppedImg(imageSrc, croppedAreaPixels, rotation);
      onApply(dataUrl);
    } catch (err: any) {
      setError(err?.message || 'Could not crop this image.');
    } finally {
      setWorking(false);
    }
  };

  const reset = () => {
    setZoom(1);
    setRotation(0);
    setCrop({ x: 0, y: 0 });
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ scale: 0.96, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, y: 16, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 200 }}
            className="relative z-10 flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-none bg-white shadow-2xl sm:rounded-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-orange-50 text-orange-600">
                  <Crop className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-gray-900">{title}</h3>
                  <p className="text-xs text-gray-500">Choose a ratio or keep the full image.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-full p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Crop area */}
            <div className="relative h-[46vh] min-h-[260px] w-full bg-gray-900 sm:h-[360px]">
              {imageSrc ? (
                <Cropper
                  image={imageSrc}
                  crop={crop}
                  zoom={zoom}
                  rotation={rotation}
                  aspect={effectiveAspect}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                  cropShape="rect"
                  showGrid
                  objectFit="contain"
                  style={{
                    containerStyle: { background: '#111827' },
                    cropAreaStyle: {
                      border: '2px solid rgba(255,255,255,0.9)',
                      boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)',
                    },
                  }}
                />
              ) : null}
            </div>

            {/* Ratio + zoom controls */}
            <div className="space-y-3 border-t border-gray-100 px-5 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Ratio
                </span>
                {RATIOS.map((ratio) => {
                  const selected = ratio.value === null ? !customAspect : customAspect === ratio.value;
                  return (
                    <button
                      key={ratio.key}
                      type="button"
                      onClick={() => {
                        setCustomAspect(ratio.value);
                        setCrop({ x: 0, y: 0 });
                      }}
                      className={
                        selected
                          ? 'rounded-full bg-orange-500 px-3 py-1 text-[11px] font-bold text-white'
                          : 'rounded-full bg-gray-100 px-3 py-1 text-[11px] font-bold text-gray-600 hover:bg-gray-200'
                      }
                    >
                      {ratio.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.1).toFixed(2))))}
                  className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.01}
                  value={zoom}
                  onChange={(event) => setZoom(Number(event.target.value))}
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-gray-200 accent-orange-500"
                  aria-label="Zoom"
                />
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.1).toFixed(2))))}
                  className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="ml-1 rounded-full p-1.5 text-gray-500 hover:bg-gray-100"
                  aria-label="Rotate 90 degrees"
                  title="Rotate 90°"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>

              {error ? (
                <p className="text-[11px] font-medium text-rose-600">{error}</p>
              ) : (
                <p className="text-center text-[10px] text-gray-400">
                  Drag to reposition, pinch or use the slider to zoom
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 bg-gray-50/60 px-5 py-3">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-9 rounded-lg border border-gray-200 bg-white px-4 text-xs font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onSkip}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 text-xs font-bold text-gray-600 hover:bg-gray-50"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Keep original
              </button>
              <button
                type="button"
                onClick={handleApply}
                disabled={working || !croppedAreaPixels}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-orange-600 px-4 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                <Crop className="h-3.5 w-3.5" />
                {working ? 'Cropping…' : 'Crop & use'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
