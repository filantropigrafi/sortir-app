import { useEffect, useRef, useState, type DragEvent } from "react";
import type { DriveFile } from "../types/index";
import { getDriveImageUrl } from "../utils/imageLoader";
import type { AlbumPage, AlbumPaper, AlbumPlacement, AlbumSlot } from "./types";
import { captionLines, cropGeometry, clamp } from "./model";
const dimensions = new Map<string, { width: number; height: number }>();
function PlacedPhoto({
  file,
  photo,
  width,
  height,
}: {
  file: DriveFile;
  photo: AlbumPlacement;
  width: number;
  height: number;
}) {
  const [size, setSize] = useState(
    dimensions.get(file.fileId) || { width: width * 10, height: height * 10 },
  );
  useEffect(() => {
    if (dimensions.has(file.fileId)) {
      setSize(dimensions.get(file.fileId)!);
      return;
    }
    let active = true;
    const image = new Image();
    image.onload = () => {
      const next = { width: image.naturalWidth, height: image.naturalHeight };
      dimensions.set(file.fileId, next);
      if (active) setSize(next);
    };
    image.src = getDriveImageUrl(file.fileId, 1200);
    return () => {
      active = false;
      image.onload = null;
    };
  }, [file.fileId]);
  const geometry = cropGeometry(size.width, size.height, width, height, photo);
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      overflow="hidden"
    >
      <g
        transform={`translate(${geometry.centerX} ${geometry.centerY}) rotate(${photo.rotation})`}
      >
        <image
          href={getDriveImageUrl(file.fileId, 1200)}
          x={-geometry.width / 2}
          y={-geometry.height / 2}
          width={geometry.width}
          height={geometry.height}
          preserveAspectRatio="none"
        />
      </g>
    </svg>
  );
}
export default function AlbumCanvas({
  page,
  paper,
  files,
  selectedSlot,
  onSlot,
  onDropPhoto,
  onMoveSlot,
  showGuides = true,
  layoutMode = false,
  mini = false,
}: {
  page: AlbumPage;
  paper: AlbumPaper;
  files: DriveFile[];
  selectedSlot?: string;
  onSlot?: (id: string) => void;
  onDropPhoto?: (slotId: string, photoId: string) => void;
  onMoveSlot?: (id: string, x: number, y: number) => void;
  showGuides?: boolean;
  layoutMode?: boolean;
  mini?: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null),
    start = useRef<{
      id: string;
      x: number;
      y: number;
      slot: AlbumSlot;
    } | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );
  const width = paper.width_mm,
    height = paper.height_mm;
  const drop = (event: DragEvent<SVGGElement>, id: string) => {
    event.preventDefault();
    const photoId = event.dataTransfer.getData("application/x-sortir-photo");
    if (photoId) onDropPhoto?.(id, photoId);
  };
  return (
    <svg
      ref={svg}
      className={`album-canvas ${mini ? "album-mini" : ""}`}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        aspectRatio: `${width}/${height}`,
        maxHeight: mini ? undefined : "none",
        touchAction: layoutMode ? "none" : undefined,
      }}
      role={mini ? "img" : "group"}
      aria-label={`Halaman album ${page.template.name}`}
      onPointerMove={(event) => {
        const current = start.current,
          rect = svg.current?.getBoundingClientRect();
        if (!current || !rect?.width || !rect.height) return;
        setDrag({
          id: current.id,
          x: clamp(
            current.slot.x + (event.clientX - current.x) / rect.width,
            0,
            1 - current.slot.width,
          ),
          y: clamp(
            current.slot.y + (event.clientY - current.y) / rect.height,
            0,
            1 - current.slot.height,
          ),
        });
      }}
      onPointerUp={() => {
        const current = start.current;
        if (current && drag) onMoveSlot?.(current.id, drag.x, drag.y);
        start.current = null;
        setDrag(null);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      <rect width={width} height={height} fill={page.template.background} />
      {page.template.slots.map((original, index) => {
        const slot =
          drag?.id === original.id
            ? { ...original, x: drag.x, y: drag.y }
            : original;
        const photo = page.placements[slot.id],
          file = files.find((file) => file.fileId === photo?.photo_id);
        return (
          <g
            key={slot.id}
            transform={`translate(${slot.x * width} ${slot.y * height})`}
            role={mini ? undefined : "button"}
            tabIndex={mini ? undefined : 0}
            aria-label={`Bingkai ${index + 1}${file ? `: ${file.name}` : ": kosong"}`}
            onClick={() => onSlot?.(slot.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSlot?.(slot.id);
              }
            }}
            onDragOver={(event) => {
              if (onDropPhoto) event.preventDefault();
            }}
            onDrop={(event) => drop(event, slot.id)}
            onPointerDown={(event) => {
              if (!layoutMode || !onMoveSlot) return;
              event.preventDefault();
              start.current = {
                id: slot.id,
                x: event.clientX,
                y: event.clientY,
                slot: original,
              };
              svg.current?.setPointerCapture?.(event.pointerId);
              onSlot?.(slot.id);
            }}
          >
            <rect
              width={slot.width * width}
              height={slot.height * height}
              fill="#e9e0d4"
            />
            {photo && file ? (
              <PlacedPhoto
                file={file}
                photo={photo}
                width={slot.width * width}
                height={slot.height * height}
              />
            ) : (
              !mini && (
                <text
                  x={(slot.width * width) / 2}
                  y={(slot.height * height) / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={Math.min(width, height) * 0.035}
                  fill="#947c64"
                >
                  {index + 1}
                </text>
              )
            )}
            {!mini && (
              <rect
                width={slot.width * width}
                height={slot.height * height}
                fill="transparent"
                stroke={selectedSlot === slot.id ? "#79583f" : "transparent"}
                strokeWidth={Math.min(width, height) * 0.006}
                strokeDasharray={
                  selectedSlot === slot.id
                    ? `${width * 0.015} ${width * 0.008}`
                    : undefined
                }
              />
            )}
          </g>
        );
      })}
      {page.template.caption && (
        <svg
          x={page.template.caption.x * width}
          y={page.template.caption.y * height}
          width={page.template.caption.width * width}
          height={page.template.caption.height * height}
          overflow="hidden"
        >
          <text
            fill={page.template.text_color}
            fontFamily="Georgia, serif"
            fontSize={(page.template.font_size * 25.4) / 72}
            textAnchor={
              page.template.caption.align === "left"
                ? "start"
                : page.template.caption.align === "right"
                  ? "end"
                  : "middle"
            }
          >
            {captionLines(
              page.caption,
              page.template.caption.width * width,
              page.template.font_size,
            ).map((line, index) => (
              <tspan
                key={index}
                x={
                  page.template.caption!.align === "left"
                    ? 0
                    : page.template.caption!.align === "right"
                      ? page.template.caption!.width * width
                      : (page.template.caption!.width * width) / 2
                }
                y={(((index + 1) * page.template.font_size * 25.4) / 72) * 1.3}
              >
                {line}
              </tspan>
            ))}
          </text>
        </svg>
      )}
      {showGuides && !mini && (
        <rect
          x={paper.safe_mm}
          y={paper.safe_mm}
          width={width - paper.safe_mm * 2}
          height={height - paper.safe_mm * 2}
          fill="none"
          stroke="#ad8563"
          strokeWidth={0.3}
          strokeDasharray="2 2"
          pointerEvents="none"
        />
      )}
    </svg>
  );
}
