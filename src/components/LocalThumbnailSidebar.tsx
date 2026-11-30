import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { LocalPhoto } from "../types/index";
import { LocalPhotoThumbnail } from "./LocalPhotoPreview";

const ROW_HEIGHT = 84;
export default function LocalThumbnailSidebar({
  files,
  activeIndex,
  selected,
  onOpen,
  onToggle,
}: {
  files: LocalPhoto[];
  activeIndex: number;
  selected: Set<string>;
  onOpen: (index: number) => void;
  onToggle: (name: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(500);
  const activePath = files[activeIndex]?.path;
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const update = () => setHeight(element.clientHeight || 500);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const top = activeIndex * ROW_HEIGHT;
    const visibleHeight = element.clientHeight || height;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + ROW_HEIGHT > element.scrollTop + visibleHeight)
      element.scrollTop = top + ROW_HEIGHT - visibleHeight;
    setScrollTop(element.scrollTop);
  }, [activeIndex, activePath, files.length, height]);
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 3);
  const end = Math.min(
    files.length,
    Math.ceil((scrollTop + height) / ROW_HEIGHT) + 3,
  );
  return (
    <aside
      className="local-thumbnail-sidebar"
      aria-label="Urutan thumbnail foto"
    >
      <header>
        <strong>Urutan foto</strong>
        <span>
          {activeIndex + 1} / {files.length}
        </span>
      </header>
      <div
        ref={viewport}
        className="local-thumbnail-scroll"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div
          className="local-thumbnail-spacer"
          style={{ height: files.length * ROW_HEIGHT }}
        >
          {files.slice(start, end).map((file, offset) => {
            const position = start + offset;
            return (
              <div
                key={`${file.path}/${file.modified}`}
                className={`local-thumbnail-row ${position === activeIndex ? "is-active" : ""}`}
                style={{ top: position * ROW_HEIGHT, height: ROW_HEIGHT }}
              >
                <button
                  className="local-thumbnail-open"
                  aria-label={`Preview foto ${position + 1}: ${file.name}`}
                  aria-current={position === activeIndex ? "true" : undefined}
                  onClick={() => onOpen(position)}
                >
                  <span className="local-thumbnail-picture">
                    <LocalPhotoThumbnail
                      key={`${file.thumbnailUrl || file.url}/${file.modified}`}
                      src={file.thumbnailUrl || file.url}
                      name={file.name}
                    />
                  </span>
                  <span className="local-thumbnail-name">
                    <small>{position + 1}</small>
                    <span>{file.name}</span>
                  </span>
                </button>
                <button
                  className={`local-thumbnail-select ${selected.has(file.name) ? "is-selected" : ""}`}
                  aria-label={`Tandai ${file.name}`}
                  aria-pressed={selected.has(file.name)}
                  onClick={() => onToggle(file.name)}
                >
                  <Check size={15} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <p>Klik thumbnail untuk membuka. Centang untuk memilih.</p>
    </aside>
  );
}
