import { useEffect, useRef, useState } from "react";

/** A remounted image owns its load/error state, so late events cannot affect the next photo. */
export default function LocalPhotoPreview({
  src,
  name,
  zoom,
  rotation,
  actualSize = false,
}: {
  src: string;
  name: string;
  zoom: number;
  rotation: number;
  actualSize?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const update = () =>
      setBounds({ width: element.clientWidth, height: element.clientHeight });
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    drag.current = null;
  }, [zoom, rotation, actualSize]);
  const sideways = rotation % 180 !== 0;
  const fit = actualSize
    ? 1
    : size.width && bounds.width
      ? Math.min(
          bounds.width / (sideways ? size.height : size.width),
          bounds.height / (sideways ? size.width : size.height),
        )
      : 0;
  const limitX = Math.max(
    0,
    ((sideways ? size.height : size.width) * fit * zoom - bounds.width) / 2,
  );
  const limitY = Math.max(
    0,
    ((sideways ? size.width : size.height) * fit * zoom - bounds.height) / 2,
  );
  const canPan = limitX > 0 || limitY > 0;
  const x = Math.max(-limitX, Math.min(limitX, pan.x));
  const y = Math.max(-limitY, Math.min(limitY, pan.y));
  return (
    <div
      ref={frame}
      className="local-preview-image"
      aria-busy={state === "loading"}
      style={{
        cursor: state === "ready" && canPan ? "grab" : "default",
        touchAction: canPan ? "none" : "auto",
      }}
      onPointerDown={(event) => {
        if (state !== "ready" || !canPan || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, left: x, top: y };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (start)
          setPan({
            x: Math.max(
              -limitX,
              Math.min(limitX, start.left + event.clientX - start.x),
            ),
            y: Math.max(
              -limitY,
              Math.min(limitY, start.top + event.clientY - start.y),
            ),
          });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      {state !== "error" && (
        <img
          key={attempt}
          src={src}
          alt={name}
          draggable={false}
          decoding="async"
          style={{
            width: size.width * fit || undefined,
            height: size.height * fit || undefined,
            visibility: state === "ready" ? "visible" : "hidden",
            transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${zoom})`,
          }}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (!image.naturalWidth || !image.naturalHeight) {
              setState("error");
              return;
            }
            setSize({ width: image.naturalWidth, height: image.naturalHeight });
            setState("ready");
          }}
          onError={() => setState("error")}
        />
      )}
      {state === "ready" && (
        <span className="local-image-dimensions">
          {size.width} x {size.height} px{actualSize ? " / 100%" : ""}
        </span>
      )}
      {state === "loading" && (
        <div className="local-preview-status" role="status">
          Memuat foto...
        </div>
      )}
      {state === "error" && (
        <div className="local-preview-status" role="alert">
          <p>Foto tidak dapat dibuka.</p>
          <p className="helper">
            Pastikan JPEG masih ada, tidak rusak, dan folder dapat diakses.
          </p>
          <button
            className="button"
            onClick={() => {
              setState("loading");
              setAttempt((old) => old + 1);
            }}
          >
            Coba lagi
          </button>
        </div>
      )}
    </div>
  );
}

export function LocalPhotoThumbnail({
  src,
  name,
}: {
  src: string;
  name: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && !failed && (
        <span className="local-thumbnail-status">Memuat...</span>
      )}
      {failed ? (
        <span className="local-thumbnail-status">
          Preview gagal. Buka foto untuk mencoba lagi.
        </span>
      ) : (
        <img
          src={src}
          loading="lazy"
          alt={name}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
    </>
  );
}
