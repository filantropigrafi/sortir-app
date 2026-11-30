import { useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DriveFile } from "../types/index";
import { getDriveImageUrl } from "../utils/imageLoader";

export default function PhotoPreviewStage({
  file,
  zoom,
  direction,
  hasPrevious,
  hasNext,
  onNavigate,
  onClose,
}: {
  file: DriveFile;
  zoom: number;
  direction: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onNavigate: (direction: number) => void;
  onClose: () => void;
}) {
  const [image, setImage] = useState({ id: "", state: "loading" });
  const [retry, setRetry] = useState(0);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    axis: "x" | "y" | null;
  } | null>(null);
  const loading = image.id !== file.fileId || image.state === "loading";
  const failed = image.id === file.fileId && image.state === "error";
  const reset = () => {
    gesture.current = null;
    setDrag({ x: 0, y: 0 });
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (
      zoom !== 1 ||
      event.pointerType === "mouse" ||
      (event.target as HTMLElement).closest("button, a")
    )
      return;
    if (!event.isPrimary) {
      reset();
      return;
    }
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      axis: null,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    const x = event.clientX - current.x,
      y = event.clientY - current.y;
    if (!current.axis && Math.max(Math.abs(x), Math.abs(y)) > 10)
      current.axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
    if (current.axis === "x")
      setDrag({
        x: x * ((x > 0 && !hasPrevious) || (x < 0 && !hasNext) ? 0.2 : 1),
        y: 0,
      });
    else if (current.axis === "y") setDrag({ x: 0, y: Math.max(0, y) });
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    const x = event.clientX - current.x,
      y = event.clientY - current.y;
    reset();
    if (current.axis === "y" && y > 90 && y > Math.abs(x) * 1.2) onClose();
    else if (
      current.axis === "x" &&
      Math.abs(x) > 55 &&
      Math.abs(x) > Math.abs(y) * 1.2
    ) {
      if (x < 0 && hasNext) onNavigate(1);
      else if (x > 0 && hasPrevious) onNavigate(-1);
    }
  };
  return (
    <>
      <div
        className={`preview-stage touch-preview ${zoom > 1 ? "is-zoomed" : ""}`}
        aria-label="Preview foto, geser kiri atau kanan untuk berpindah dan geser ke bawah untuk menutup"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={reset}
        onLostPointerCapture={reset}
      >
        <div
          className="preview-drag-layer"
          style={{
            transform: `translate3d(${drag.x}px, ${drag.y}px, 0)`,
            opacity: Math.max(0.35, 1 - drag.y / 500),
            transition: gesture.current ? "none" : undefined,
          }}
        >
          <div
            key={file.fileId}
            className={`preview-slide ${direction > 0 ? "from-right" : direction < 0 ? "from-left" : ""}`}
          >
            {(loading || failed) && (
              <img
                className="preview-blur-image"
                src={getDriveImageUrl(file.fileId, 600)}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                draggable={false}
              />
            )}
            <img
              key={`${file.fileId}:${retry}`}
              className={`preview-full-image ${loading || failed ? "not-ready" : ""}`}
              src={getDriveImageUrl(file.fileId, 2000)}
              alt={file.name}
              referrerPolicy="no-referrer"
              draggable={false}
              style={{ transform: `scale(${zoom})` }}
              onLoad={() => setImage({ id: file.fileId, state: "ready" })}
              onError={() => setImage({ id: file.fileId, state: "error" })}
            />
          </div>
        </div>
        {loading && (
          <div className="preview-load-indicator" role="status">
            <span className="loader" />
            Memuat foto...
          </div>
        )}
        {failed && (
          <div className="preview-load-indicator" role="alert">
            <p>Foto belum berhasil dimuat.</p>
            <button
              className="button"
              onClick={() => {
                setImage({ id: file.fileId, state: "loading" });
                setRetry((value) => value + 1);
              }}
            >
              Coba lagi
            </button>
          </div>
        )}
        <button
          className="preview-prev icon-button"
          disabled={!hasPrevious}
          onClick={() => onNavigate(-1)}
          aria-label="Foto sebelumnya"
        >
          <ChevronLeft />
        </button>
        <button
          className="preview-next icon-button"
          disabled={!hasNext}
          onClick={() => onNavigate(1)}
          aria-label="Foto berikutnya"
        >
          <ChevronRight />
        </button>
      </div>
      <p className="preview-gesture-hint">
        {zoom === 1
          ? "Geser kiri/kanan untuk berpindah. Geser ke bawah untuk menutup."
          : "Perkecil ke 100% untuk menggunakan gestur geser."}
      </p>
    </>
  );
}
