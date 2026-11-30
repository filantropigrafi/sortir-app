import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ImagePlus,
  LayoutTemplate,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Send,
  Trash2,
  Undo2,
  Redo2,
} from "lucide-react";
import toast from "react-hot-toast";
import type { DriveFile, PhotoSession } from "../types/index";
import { firebaseService } from "../services/firebase";
import { getDriveImageUrl } from "../utils/imageLoader";
import { downloadBlob } from "../utils/export";
import Modal from "../components/ui/Modal";
import Brand from "../components/ui/Brand";
import AlbumCanvas from "./AlbumCanvas";
import {
  BASE_ALBUM_TEMPLATES,
  DEFAULT_ALBUM_SETTINGS,
  mergeAlbumTemplates,
} from "./templates";
import {
  albumWarnings,
  applyTemplate,
  autoLayout,
  clamp,
  newPage,
  newPlacement,
} from "./model";
import type {
  AlbumPage,
  AlbumPlacement,
  AlbumSettings,
  AlbumTemplate,
} from "./types";
import { useAlbumDraft } from "./useAlbumDraft";

export default function AlbumDesigner({
  session,
  initialPhotos = [],
  readOnly = false,
  onClose,
}: {
  session: PhotoSession;
  initialPhotos?: string[];
  readOnly?: boolean;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState(DEFAULT_ALBUM_SETTINGS),
    [templates, setTemplates] = useState(BASE_ALBUM_TEMPLATES),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const a = firebaseService.subscribeAlbumSettings(
      (value) => {
        setSettings(value);
        setReady(true);
      },
      (err) => {
        setError(err.message);
        setReady(true);
      },
    );
    const b = firebaseService.subscribeAlbumTemplates(
      (value) =>
        setTemplates(
          mergeAlbumTemplates(value).filter((template) => template.enabled),
        ),
      (err) => setError(err.message),
    );
    return () => {
      a();
      b();
    };
  }, []);
  if (!ready)
    return (
      <div className="empty" role="status">
        <span className="loader" />
        Memuat pengaturan album...
      </div>
    );
  return (
    <AlbumEditor
      session={session}
      initialPhotos={initialPhotos}
      settings={settings}
      templates={templates}
      readOnly={readOnly}
      onClose={onClose}
      settingsError={error}
    />
  );
}
function AlbumEditor({
  session,
  initialPhotos,
  settings,
  templates,
  readOnly,
  onClose,
  settingsError,
}: {
  session: PhotoSession;
  initialPhotos: string[];
  settings: AlbumSettings;
  templates: AlbumTemplate[];
  readOnly: boolean;
  onClose: () => void;
  settingsError: string;
}) {
  const album = useAlbumDraft(session, settings, initialPhotos, readOnly);
  const [pageIndex, setPageIndex] = useState(0),
    [panel, setPanel] = useState<"photos" | "templates" | "pages">("photos"),
    [selectedSlot, setSelectedSlot] = useState(""),
    [activePhoto, setActivePhoto] = useState("");
  const [query, setQuery] = useState(""),
    [photoFilter, setPhotoFilter] = useState("all"),
    [libraryPage, setLibraryPage] = useState(1),
    [layoutMode, setLayoutMode] = useState(false),
    [guides, setGuides] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [dialog, setDialog] = useState<
      "submit" | "auto" | "delete" | "exit" | "export" | "template" | null
    >(null),
    [pendingTemplate, setPendingTemplate] = useState<AlbumTemplate | null>(
      null,
    );
  const [exportProgress, setExportProgress] = useState(0),
    [exportMessage, setExportMessage] = useState(""),
    [revisionReason, setRevisionReason] = useState(""),
    [showSubmitted, setShowSubmitted] = useState(readOnly);
  const libraryRef = useRef<HTMLElement>(null),
    inspectorRef = useRef<HTMLElement>(null);
  const exportAbort = useRef<AbortController | null>(null);
  useEffect(() => () => exportAbort.current?.abort(), []);
  const closeDialog = useCallback(() => {
    if (!exportAbort.current || !busy) setDialog(null);
  }, [busy]);
  const files = useMemo(
    () => [
      ...new Map(
        [...session.drive_files, ...(session.edited_files || [])].map(
          (file) => [file.fileId, file],
        ),
      ).values(),
    ],
    [session.drive_files, session.edited_files],
  );
  const document =
    readOnly && showSubmitted && album.record?.submitted_document
      ? album.record.submitted_document
      : album.document;
  useEffect(() => {
    setPageIndex((index) => Math.min(index, document.pages.length - 1));
  }, [document.pages.length]);
  const page = document.pages[Math.min(pageIndex, document.pages.length - 1)];
  const slot = page.template.slots.find((item) => item.id === selectedSlot),
    placement = selectedSlot ? page.placements[selectedSlot] : undefined;
  const canEdit =
    !readOnly &&
    album.record?.status !== "submitted" &&
    session.expiry_date > Date.now() &&
    !busy;
  const warnings = useMemo(() => albumWarnings(document), [document]);
  useEffect(() => {
    setSelectedSlot("");
    setActivePhoto("");
  }, [page.id]);
  useEffect(() => setLibraryPage(1), [query, photoFilter]);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(
        (err as Error).message === "DRAFT_CONFLICT"
          ? "Desain berubah di perangkat lain. Tinjau draf terlebih dahulu."
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };
  const editPage = (transform: (value: AlbumPage) => AlbumPage) => {
    if (!canEdit) return;
    album.change((value) => ({
      ...value,
      pages: value.pages.map((item) =>
        item.id === page.id ? transform(item) : item,
      ),
    }));
  };
  const assign = (slotId: string, photoId: string) => {
    if (!canEdit) return;
    album.change((value) => ({
      ...value,
      photo_ids: value.photo_ids.includes(photoId)
        ? value.photo_ids
        : [...value.photo_ids, photoId],
      pages: value.pages.map((item) =>
        item.id === page.id
          ? {
              ...item,
              placements: {
                ...item.placements,
                [slotId]: newPlacement(photoId),
              },
            }
          : item,
      ),
    }));
    setSelectedSlot(slotId);
    setActivePhoto("");
  };
  const updatePlacement = (update: Partial<AlbumPlacement>) => {
    if (placement)
      editPage((value) => ({
        ...value,
        placements: {
          ...value.placements,
          [selectedSlot]: { ...placement, ...update },
        },
      }));
  };
  const changeTemplate = (template: AlbumTemplate) => {
    if (!canEdit) return;
    if (Object.keys(page.placements).length > template.slots.length) {
      setPendingTemplate(template);
      setDialog("template");
    } else editPage((value) => applyTemplate(value, template));
  };
  const used = new Map<string, number>();
  document.pages.forEach((item) =>
    Object.values(item.placements).forEach((photo) =>
      used.set(photo.photo_id, (used.get(photo.photo_id) || 0) + 1),
    ),
  );
  const library = (
    photoFilter === "chosen"
      ? document.photo_ids
          .map((id) => files.find((file) => file.fileId === id))
          .filter((file): file is DriveFile => !!file)
      : files
  ).filter(
    (file) =>
      file.name.toLowerCase().includes(query.toLowerCase()) &&
      (photoFilter !== "favorites" || initialPhotos.includes(file.fileId)),
  );
  const libraryPages = Math.max(1, Math.ceil(library.length / 80)),
    visiblePhotos = library.slice(
      (Math.min(libraryPage, libraryPages) - 1) * 80,
      Math.min(libraryPage, libraryPages) * 80,
    );
  const togglePhoto = (id: string) => {
    if (!canEdit) return;
    album.change((value) => {
      if (!value.photo_ids.includes(id))
        return { ...value, photo_ids: [...value.photo_ids, id] };
      return {
        ...value,
        photo_ids: value.photo_ids.filter((item) => item !== id),
        pages: value.pages.map((item) => ({
          ...item,
          placements: Object.fromEntries(
            Object.entries(item.placements).filter(
              ([, photo]) => photo.photo_id !== id,
            ),
          ),
        })),
      };
    });
  };
  const movePage = (delta: number) => {
    if (!canEdit) return;
    const at = document.pages.findIndex((item) => item.id === page.id),
      target = at + delta;
    if (target < 0 || target >= document.pages.length) return;
    album.change((value) => {
      [value.pages[at], value.pages[target]] = [
        value.pages[target],
        value.pages[at],
      ];
      return value;
    });
    setPageIndex(target);
  };
  const downloadDesign = () =>
    downloadBlob(
      new Blob(
        [JSON.stringify({ session_id: session.id, document }, null, 2)],
        { type: "application/json" },
      ),
      `desain-album-${session.access_code}.json`,
    );
  const importInput = useRef<HTMLInputElement>(null);
  const requestExport = async (format: "pdf" | "jpeg") =>
    act(async () => {
      setExportMessage("");
      setExportProgress(0);
      const controller = new AbortController();
      exportAbort.current = controller;
      try {
        const { exportAlbum } = await import("./exportAlbum");
        const result = await exportAlbum(
          document,
          files,
          format,
          controller.signal,
          setExportProgress,
        );
        downloadBlob(
          result.blob,
          `album-${session.access_code}.${format === "pdf" ? "pdf" : "zip"}`,
        );
        setExportMessage(
          result.warnings.length
            ? `Ekspor selesai dengan ${result.warnings.length} catatan resolusi. ${result.warnings.slice(0, 4).join(" ")}`
            : "Ekspor selesai. Periksa ukuran, crop, bleed dan warna sebelum produksi cetak.",
        );
      } catch (error) {
        if (controller.signal.aborted) throw new Error("Ekspor dibatalkan.");
        throw error;
      } finally {
        exportAbort.current = null;
      }
    });
  return (
    <div
      className={`studio-app album-designer ${readOnly ? "album-admin-review" : ""}`}
    >
      <header className="album-header">
        <div className="button-row">
          <button
            className="icon-button"
            aria-label="Kembali dari album"
            onClick={() =>
              album.dirty && !readOnly ? setDialog("exit") : onClose()
            }
          >
            <ArrowLeft size={19} />
          </button>
          <Brand
            subtitle={readOnly ? "Tinjauan album klien" : "Album cerita Anda"}
          />
        </div>
        <div className="album-header-actions">
          <span className="album-sync" role="status">
            {album.record?.status === "submitted"
              ? "Album terkirim"
              : album.conflict
                ? "Perlu tinjau konflik"
                : album.syncing
                  ? "Menyinkronkan..."
                  : album.dirty
                    ? album.online
                      ? "Draf di perangkat"
                      : "Offline - draf di perangkat"
                    : "Draf tersinkron"}
          </span>
          <button
            className="button"
            disabled={busy}
            onClick={() => setDialog("export")}
          >
            <Download size={17} />
            Unduh
          </button>
          {!readOnly && (
            <button
              className="button primary"
              disabled={
                !canEdit ||
                album.conflict ||
                !album.online ||
                !document.photo_ids.length
              }
              onClick={() => setDialog("submit")}
            >
              <Send size={16} />
              Kirim ke studio
            </button>
          )}
        </div>
      </header>
      {(settingsError || error || album.error || album.storageError) && (
        <div className="notice warning" role="alert">
          {error || album.storageError || album.error || settingsError}
          <button className="button small" onClick={downloadDesign}>
            Cadangkan desain JSON
          </button>
          {album.error && (
            <button
              className="button small"
              disabled={busy || readOnly}
              onClick={() => act(album.flush)}
            >
              Coba sinkronkan
            </button>
          )}
        </div>
      )}
      {album.conflict && (
        <div className="conflict-panel">
          <h3>Album berubah di perangkat lain</h3>
          <p>
            Draf perangkat ini tetap dipertahankan. Tinjau pilihan sebelum
            mengganti salah satu versi.
          </p>
          <div className="button-row">
            <button
              className="button"
              disabled={busy}
              onClick={() => act(() => album.resolve(false))}
            >
              Gunakan versi tersinkron
            </button>
            <button
              className="button primary"
              disabled={busy || album.record?.status === "submitted"}
              onClick={() => act(() => album.resolve(true))}
            >
              Pertahankan versi perangkat ini
            </button>
            <button className="button" onClick={downloadDesign}>
              Cadangkan draf
            </button>
          </div>
        </div>
      )}
      {album.record?.admin_note && (
        <div className="notice">
          Catatan revisi studio: {album.record.admin_note}
        </div>
      )}
      {readOnly && !album.record && album.loaded ? (
        <div className="empty">
          <h2>Klien belum membuat album</h2>
          <p>
            Desain dan kiriman album akan muncul di sini setelah klien
            menyimpannya.
          </p>
        </div>
      ) : (
        <>
          <div className="album-intro">
            <div>
              <p className="eyebrow">Foto pilihan menjadi cerita</p>
              <h1>{document.title}</h1>
              <p>
                1. Pilih foto &nbsp; 2. Pilih template &nbsp; 3. Susun halaman
                &nbsp; 4. Tinjau dan kirim
              </p>
            </div>
            {readOnly && album.record?.submitted_document && (
              <button
                className="button"
                onClick={() => setShowSubmitted(!showSubmitted)}
              >
                {showSubmitted
                  ? "Lihat draf terbaru"
                  : "Lihat kiriman terakhir"}
              </button>
            )}
          </div>
          <div className="album-workspace">
            <aside ref={libraryRef} className="album-library">
              <nav className="tabs" aria-label="Panel album">
                {[
                  ["photos", "Foto"],
                  ["templates", "Template"],
                  ["pages", "Halaman"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    aria-current={panel === id ? "page" : undefined}
                    onClick={() => setPanel(id as typeof panel)}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              {panel === "photos" && (
                <>
                  <label className="sr-only" htmlFor="album-photo-search">
                    Cari foto album
                  </label>
                  <input
                    id="album-photo-search"
                    value={query}
                    placeholder="Cari foto..."
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <label>
                    Daftar foto
                    <select
                      value={photoFilter}
                      onChange={(event) => setPhotoFilter(event.target.value)}
                    >
                      <option value="all">Semua foto galeri</option>
                      <option value="favorites">Pilihan retouch saya</option>
                      <option value="chosen">
                        Foto album ({document.photo_ids.length})
                      </option>
                    </select>
                  </label>
                  <p className="helper">
                    Centang foto untuk album. Klik foto lalu bingkai, atau seret
                    foto ke bingkai. Menghapus centang juga mengosongkan
                    pemakaian foto itu di halaman; gunakan Urungkan jika perlu.
                  </p>
                  {initialPhotos.length > 0 && (
                    <button
                      className="button small"
                      disabled={!canEdit}
                      onClick={() =>
                        album.change((value) => ({
                          ...value,
                          photo_ids: [
                            ...new Set([...value.photo_ids, ...initialPhotos]),
                          ],
                        }))
                      }
                    >
                      Tambahkan pilihan retouch ({initialPhotos.length})
                    </button>
                  )}
                  <div className="album-photo-library">
                    {visiblePhotos.map((file) => (
                      <article
                        className={activePhoto === file.fileId ? "active" : ""}
                        key={file.fileId}
                      >
                        <button
                          disabled={!canEdit}
                          onClick={() => {
                            if (selectedSlot && !layoutMode)
                              assign(selectedSlot, file.fileId);
                            else setActivePhoto(file.fileId);
                          }}
                          draggable={canEdit}
                          onDragStart={(event) =>
                            event.dataTransfer.setData(
                              "application/x-sortir-photo",
                              file.fileId,
                            )
                          }
                          aria-label={`Tempatkan ${file.name}`}
                        >
                          <img
                            loading="lazy"
                            src={getDriveImageUrl(file.fileId, 400)}
                            alt={file.name}
                            referrerPolicy="no-referrer"
                          />
                        </button>
                        <label>
                          <input
                            type="checkbox"
                            checked={document.photo_ids.includes(file.fileId)}
                            disabled={!canEdit}
                            onChange={() => togglePhoto(file.fileId)}
                          />
                          <span title={file.name}>{file.name}</span>
                        </label>
                        <small>
                          {used.get(file.fileId)
                            ? `${used.get(file.fileId)} bingkai`
                            : "Belum digunakan"}
                        </small>
                      </article>
                    ))}
                  </div>
                  {!library.length && (
                    <p className="helper">Tidak ada foto pada filter ini.</p>
                  )}
                  {libraryPages > 1 && (
                    <div className="button-row">
                      <button
                        className="button small"
                        disabled={libraryPage === 1}
                        onClick={() => setLibraryPage(libraryPage - 1)}
                      >
                        Sebelumnya
                      </button>
                      <small>
                        {libraryPage}/{libraryPages}
                      </small>
                      <button
                        className="button small"
                        disabled={libraryPage >= libraryPages}
                        onClick={() => setLibraryPage(libraryPage + 1)}
                      >
                        Berikutnya
                      </button>
                    </div>
                  )}
                </>
              )}
              {panel === "templates" && (
                <>
                  <p className="helper">
                    Template mengatur halaman aktif. Auto-layout menyusun ulang
                    seluruh album setelah konfirmasi.
                  </p>
                  <div className="album-template-list">
                    {templates.map((template) => (
                      <button
                        className={`album-template-card ${page.template.id === template.id ? "active" : ""}`}
                        key={template.id}
                        disabled={!canEdit}
                        onClick={() => changeTemplate(template)}
                      >
                        <AlbumCanvas
                          page={newPage(template)}
                          paper={document.paper}
                          files={[]}
                          mini
                        />
                        <span>{template.name}</span>
                        <small>
                          {template.slots.length} foto - {template.category}
                        </small>
                      </button>
                    ))}
                  </div>
                  {!templates.length && (
                    <p className="helper">
                      Studio belum mengaktifkan template.
                    </p>
                  )}
                </>
              )}
              {panel === "pages" && (
                <>
                  <div className="album-page-list">
                    {document.pages.map((item, index) => (
                      <button
                        key={item.id}
                        className={item.id === page.id ? "active" : ""}
                        onClick={() => setPageIndex(index)}
                      >
                        <AlbumCanvas
                          page={item}
                          paper={document.paper}
                          files={files}
                          mini
                        />
                        <span>Halaman {index + 1}</span>
                        <small>
                          {Object.keys(item.placements).length}/
                          {item.template.slots.length} foto
                        </small>
                      </button>
                    ))}
                  </div>
                  <button
                    className="button"
                    disabled={
                      !canEdit || document.pages.length >= settings.max_pages
                    }
                    onClick={() => {
                      album.change((value) => ({
                        ...value,
                        pages: [...value.pages, newPage(page.template)],
                      }));
                      setPageIndex(document.pages.length);
                    }}
                  >
                    <Plus size={16} />
                    Tambah halaman
                  </button>
                </>
              )}
            </aside>
            <main className="album-stage">
              <div className="album-stage-toolbar">
                <div className="button-row">
                  <button
                    className="icon-button"
                    aria-label="Urungkan perubahan album"
                    disabled={!canEdit || !album.canUndo}
                    onClick={album.undo}
                  >
                    <Undo2 size={17} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Ulangi perubahan album"
                    disabled={!canEdit || !album.canRedo}
                    onClick={album.redo}
                  >
                    <Redo2 size={17} />
                  </button>
                  <button
                    className="button small"
                    disabled={!canEdit || !document.photo_ids.length}
                    onClick={() => setDialog("auto")}
                  >
                    <LayoutTemplate size={16} />
                    Auto-layout
                  </button>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={guides}
                    onChange={(event) => setGuides(event.target.checked)}
                  />
                  Area aman
                </label>
              </div>
              <div
                className="album-paper-wrap"
                style={{
                  maxWidth: `min(700px, calc(70dvh * ${document.paper.width_mm / document.paper.height_mm}))`,
                }}
              >
                <AlbumCanvas
                  page={page}
                  paper={document.paper}
                  files={files}
                  selectedSlot={selectedSlot}
                  showGuides={guides}
                  layoutMode={layoutMode && canEdit}
                  onSlot={(id) => {
                    setSelectedSlot(id);
                    if (activePhoto && canEdit && !layoutMode)
                      assign(id, activePhoto);
                  }}
                  onDropPhoto={canEdit ? assign : undefined}
                  onMoveSlot={
                    canEdit
                      ? (id, x, y) =>
                          editPage((value) => ({
                            ...value,
                            template: {
                              ...value.template,
                              slots: value.template.slots.map((item) =>
                                item.id === id ? { ...item, x, y } : item,
                              ),
                            },
                          }))
                      : undefined
                  }
                />
              </div>
              <div className="album-page-navigation">
                <button
                  className="icon-button"
                  aria-label="Halaman album sebelumnya"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex(Math.max(0, pageIndex - 1))}
                >
                  <ChevronLeft />
                </button>
                <span>
                  Halaman {Math.min(pageIndex + 1, document.pages.length)} dari{" "}
                  {document.pages.length}
                </span>
                <button
                  className="icon-button"
                  aria-label="Halaman album berikutnya"
                  disabled={pageIndex >= document.pages.length - 1}
                  onClick={() =>
                    setPageIndex(
                      Math.min(document.pages.length - 1, pageIndex + 1),
                    )
                  }
                >
                  <ChevronRight />
                </button>
              </div>
              <p className="helper">
                {document.paper.width_mm} x {document.paper.height_mm} mm -
                bleed {document.paper.bleed_mm} mm - {page.template.name}
              </p>
              <div className="button-row">
                <button
                  className="button small"
                  disabled={
                    !canEdit || document.pages.length >= settings.max_pages
                  }
                  onClick={() => {
                    const copy = structuredClone(page);
                    copy.id = crypto.randomUUID();
                    album.change((value) => ({
                      ...value,
                      pages: [
                        ...value.pages.slice(0, pageIndex + 1),
                        copy,
                        ...value.pages.slice(pageIndex + 1),
                      ],
                    }));
                    setPageIndex(pageIndex + 1);
                  }}
                >
                  <Copy size={15} />
                  Duplikat
                </button>
                <button
                  className="button small"
                  disabled={!canEdit || pageIndex === 0}
                  onClick={() => movePage(-1)}
                >
                  <ArrowLeft size={15} />
                  Pindah kiri
                </button>
                <button
                  className="button small"
                  disabled={!canEdit || pageIndex >= document.pages.length - 1}
                  onClick={() => movePage(1)}
                >
                  Pindah kanan
                  <ArrowRight size={15} />
                </button>
                <button
                  className="button danger small"
                  disabled={!canEdit || document.pages.length === 1}
                  onClick={() => setDialog("delete")}
                >
                  <Trash2 size={15} />
                  Hapus halaman
                </button>
              </div>
            </main>
            <aside ref={inspectorRef} className="album-inspector">
              <h3>Pengaturan desain</h3>
              <fieldset disabled={!canEdit}>
                <div className="stack">
                  <label>
                    Judul album
                    <input
                      maxLength={200}
                      value={document.title}
                      onChange={(event) =>
                        album.change((value) => ({
                          ...value,
                          title: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label>
                    Ukuran kertas
                    <select
                      value={document.paper.id}
                      onChange={(event) => {
                        const paper = settings.papers.find(
                          (item) => item.id === event.target.value,
                        );
                        if (paper)
                          album.change((value) => ({
                            ...value,
                            paper: structuredClone(paper),
                          }));
                      }}
                    >
                      {!settings.papers.some(
                        (item) => item.id === document.paper.id,
                      ) && (
                        <option value={document.paper.id}>
                          {document.paper.name} (ukuran lama)
                        </option>
                      )}
                      {settings.papers.map((paper) => (
                        <option key={paper.id} value={paper.id}>
                          {paper.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Latar halaman
                    <input
                      type="color"
                      value={page.template.background}
                      onChange={(event) =>
                        editPage((value) => ({
                          ...value,
                          template: {
                            ...value.template,
                            background: event.target.value,
                          },
                        }))
                      }
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={layoutMode}
                      onChange={(event) => setLayoutMode(event.target.checked)}
                    />
                    Geser posisi bingkai
                  </label>
                  <label>
                    Teks halaman
                    <textarea
                      maxLength={2000}
                      value={page.caption}
                      onChange={(event) =>
                        editPage((value) => ({
                          ...value,
                          caption: event.target.value,
                        }))
                      }
                      placeholder="Tuliskan cerita halaman ini..."
                    />
                  </label>
                  {!page.template.caption && (
                    <button
                      className="button small"
                      onClick={() =>
                        editPage((value) => ({
                          ...value,
                          template: {
                            ...value.template,
                            caption: {
                              id: "caption",
                              x: 0.08,
                              y: 0.82,
                              width: 0.84,
                              height: 0.12,
                              align: "center",
                            },
                          },
                        }))
                      }
                    >
                      Tambahkan kotak teks
                    </button>
                  )}
                  {page.template.caption && (
                    <>
                      <div className="form-grid">
                        <label>
                          Ukuran teks (pt)
                          <input
                            type="number"
                            min={8}
                            max={72}
                            value={page.template.font_size}
                            onChange={(event) =>
                              editPage((value) => ({
                                ...value,
                                template: {
                                  ...value.template,
                                  font_size: clamp(
                                    Number(event.target.value),
                                    8,
                                    72,
                                  ),
                                },
                              }))
                            }
                          />
                        </label>
                        <label>
                          Warna teks
                          <input
                            type="color"
                            value={page.template.text_color}
                            onChange={(event) =>
                              editPage((value) => ({
                                ...value,
                                template: {
                                  ...value.template,
                                  text_color: event.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Perataan teks
                        <select
                          value={page.template.caption.align}
                          onChange={(event) =>
                            editPage((value) => ({
                              ...value,
                              template: {
                                ...value.template,
                                caption: {
                                  ...value.template.caption!,
                                  align: event.target.value as
                                    "left" | "center" | "right",
                                },
                              },
                            }))
                          }
                        >
                          <option value="left">Kiri</option>
                          <option value="center">Tengah</option>
                          <option value="right">Kanan</option>
                        </select>
                      </label>
                      <div className="form-grid">
                        {(["x", "y", "width", "height"] as const).map(
                          (field) => (
                            <label key={field}>
                              Kotak teks {field} (%)
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={Math.round(
                                  page.template.caption![field] * 100,
                                )}
                                onChange={(event) =>
                                  editPage((value) => {
                                    const box = {
                                      ...value.template.caption!,
                                      [field]: clamp(
                                        Number(event.target.value) / 100,
                                        field === "width" || field === "height"
                                          ? 0.02
                                          : 0,
                                        1,
                                      ),
                                    };
                                    box.x = Math.min(box.x, 1 - box.width);
                                    box.y = Math.min(box.y, 1 - box.height);
                                    return {
                                      ...value,
                                      template: {
                                        ...value.template,
                                        caption: box,
                                      },
                                    };
                                  })
                                }
                              />
                            </label>
                          ),
                        )}
                      </div>
                    </>
                  )}
                  {slot && (
                    <>
                      <h3>
                        Bingkai{" "}
                        {page.template.slots.findIndex(
                          (item) => item.id === slot.id,
                        ) + 1}
                      </h3>
                      <div className="form-grid">
                        {(["x", "y", "width", "height"] as const).map(
                          (field) => (
                            <label key={field}>
                              {
                                {
                                  x: "Kiri",
                                  y: "Atas",
                                  width: "Lebar",
                                  height: "Tinggi",
                                }[field]
                              }{" "}
                              (%)
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={1}
                                value={Math.round(slot[field] * 100)}
                                onChange={(event) => {
                                  const number =
                                    Number(event.target.value) / 100;
                                  const next = {
                                    ...slot,
                                    [field]: clamp(
                                      number,
                                      field === "width" || field === "height"
                                        ? 0.02
                                        : 0,
                                      1,
                                    ),
                                  };
                                  next.x = Math.min(next.x, 1 - next.width);
                                  next.y = Math.min(next.y, 1 - next.height);
                                  editPage((value) => ({
                                    ...value,
                                    template: {
                                      ...value.template,
                                      slots: value.template.slots.map((item) =>
                                        item.id === slot.id ? next : item,
                                      ),
                                    },
                                  }));
                                }}
                              />
                            </label>
                          ),
                        )}
                      </div>
                      {placement ? (
                        <>
                          <label>
                            Zoom foto {Math.round(placement.zoom * 100)}%
                            <input
                              type="range"
                              min={1}
                              max={4}
                              step={0.05}
                              value={placement.zoom}
                              onChange={(event) =>
                                updatePlacement({
                                  zoom: Number(event.target.value),
                                })
                              }
                            />
                          </label>
                          <label>
                            Posisi horizontal
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.02}
                              value={placement.offset_x}
                              onChange={(event) =>
                                updatePlacement({
                                  offset_x: Number(event.target.value),
                                })
                              }
                            />
                          </label>
                          <label>
                            Posisi vertikal
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.02}
                              value={placement.offset_y}
                              onChange={(event) =>
                                updatePlacement({
                                  offset_y: Number(event.target.value),
                                })
                              }
                            />
                          </label>
                          <div className="button-row">
                            <button
                              className="button small"
                              onClick={() =>
                                updatePlacement({
                                  rotation: (placement.rotation + 90) % 360,
                                })
                              }
                            >
                              <RotateCw size={15} />
                              Putar
                            </button>
                            <button
                              className="button small"
                              onClick={() =>
                                updatePlacement({
                                  zoom: 1,
                                  offset_x: 0,
                                  offset_y: 0,
                                  rotation: 0,
                                })
                              }
                            >
                              <RotateCcw size={15} />
                              Reset crop
                            </button>
                            <button
                              className="button small danger"
                              onClick={() =>
                                editPage((value) => {
                                  delete value.placements[selectedSlot];
                                  return value;
                                })
                              }
                            >
                              Kosongkan
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="helper">
                          Pilih foto pada panel Foto untuk mengisi bingkai ini.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </fieldset>
              <section className="album-preflight">
                <h3>Pemeriksaan album</h3>
                {warnings.length ? (
                  <ul>
                    {warnings.slice(0, 6).map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    <Check size={15} />
                    Semua bingkai terisi dan teks sesuai area.
                  </p>
                )}
                <small>
                  PDF/JPEG adalah proof visual sRGB. Resolusi sumber dan
                  spesifikasi percetakan tetap perlu diperiksa.
                </small>
              </section>
              {readOnly && album.record?.status === "submitted" && (
                <div className="stack">
                  <label>
                    Alasan revisi album
                    <textarea
                      value={revisionReason}
                      onChange={(event) =>
                        setRevisionReason(event.target.value)
                      }
                      maxLength={1000}
                    />
                  </label>
                  <button
                    className="button"
                    disabled={busy || !revisionReason.trim()}
                    onClick={() =>
                      act(() =>
                        firebaseService.reopenAlbum(session.id, revisionReason),
                      )
                    }
                  >
                    Buka revisi untuk klien
                  </button>
                </div>
              )}
              <button className="button" onClick={downloadDesign}>
                <Save size={16} />
                Simpan berkas desain
              </button>
              {canEdit && (
                <>
                  <input
                    ref={importInput}
                    type="file"
                    accept="application/json,.json"
                    hidden
                    aria-label="Impor desain album"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      await act(async () => {
                        if (file.size > 400000)
                          throw new Error("Berkas desain terlalu besar.");
                        const parsed = JSON.parse(await file.text());
                        if (
                          parsed.session_id &&
                          parsed.session_id !== session.id
                        )
                          throw new Error("Desain ini berasal dari sesi lain.");
                        const imported = parsed.document || parsed;
                        const { validateAlbum } = await import("./model");
                        validateAlbum(imported, files, settings.max_pages);
                        album.change(() => imported);
                        setPageIndex(0);
                        toast.success("Desain dipulihkan.");
                      });
                      event.target.value = "";
                    }}
                  />
                  <button
                    className="button subtle"
                    onClick={() => importInput.current?.click()}
                  >
                    <ImagePlus size={16} />
                    Pulihkan desain JSON
                  </button>
                </>
              )}
            </aside>
          </div>
        </>
      )}
      <nav className="album-mobile-nav" aria-label="Navigasi album ponsel">
        {[
          ["photos", "Foto"],
          ["templates", "Template"],
          ["pages", "Halaman"],
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              setPanel(id as typeof panel);
              libraryRef.current?.scrollIntoView({ block: "start" });
            }}
          >
            {label}
          </button>
        ))}
        <button
          onClick={() =>
            inspectorRef.current?.scrollIntoView({ block: "start" })
          }
        >
          Atur desain
        </button>
      </nav>
      {dialog === "submit" && (
        <Modal title="Kirim desain album ke studio?" onClose={closeDialog}>
          <div className="stack">
            <p>
              {document.pages.length} halaman dengan {document.photo_ids.length}{" "}
              foto album. Desain yang dikirim dikunci hingga admin membuka
              revisi.
            </p>
            {warnings.length ? (
              <div className="notice warning">{warnings[0]}</div>
            ) : (
              <p>Seluruh bingkai sudah terisi.</p>
            )}
            <div className="button-row end">
              <button className="button" disabled={busy} onClick={closeDialog}>
                Tinjau lagi
              </button>
              <button
                className="button primary"
                disabled={
                  busy || warnings.length > 0 || !album.online || album.conflict
                }
                onClick={() =>
                  act(async () => {
                    await album.submit();
                    setDialog(null);
                    toast.success("Album berhasil dikirim ke studio.");
                  })
                }
              >
                {busy ? "Mengirim..." : "Ya, kirim album"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "auto" && (
        <Modal title="Susun album otomatis?" onClose={closeDialog}>
          <div className="stack">
            <p>
              {document.photo_ids.length} foto album akan disusun sesuai urutan
              pilihan, memakai template {page.template.name}. Susunan halaman
              lama akan diganti; Anda dapat mengurungkannya.
            </p>
            <div className="button-row end">
              <button className="button" onClick={closeDialog}>
                Batal
              </button>
              <button
                className="button primary"
                onClick={() => {
                  try {
                    const next = autoLayout(
                      document,
                      page.template,
                      settings.max_pages,
                    );
                    album.change(() => next);
                    setPageIndex(0);
                    setDialog(null);
                  } catch (err) {
                    setError((err as Error).message);
                    setDialog(null);
                  }
                }}
              >
                Susun sekarang
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "delete" && (
        <Modal title="Hapus halaman ini?" onClose={closeDialog}>
          <p>
            Foto tetap tersedia dalam daftar album. Perubahan bisa diurungkan.
          </p>
          <div className="button-row end">
            <button className="button" onClick={closeDialog}>
              Batal
            </button>
            <button
              className="button danger"
              onClick={() => {
                album.change((value) => ({
                  ...value,
                  pages: value.pages.filter((item) => item.id !== page.id),
                }));
                setPageIndex(Math.max(0, pageIndex - 1));
                setDialog(null);
              }}
            >
              Hapus halaman
            </button>
          </div>
        </Modal>
      )}
      {dialog === "template" && pendingTemplate && (
        <Modal title="Ganti template halaman?" onClose={closeDialog}>
          <p>
            Template ini memiliki lebih sedikit bingkai. Foto yang tidak
            tertampung tetap tersedia di daftar album.
          </p>
          <div className="button-row end">
            <button className="button" onClick={closeDialog}>
              Batal
            </button>
            <button
              className="button primary"
              onClick={() => {
                editPage((value) => applyTemplate(value, pendingTemplate));
                setDialog(null);
              }}
            >
              Ganti template
            </button>
          </div>
        </Modal>
      )}
      {dialog === "exit" && (
        <Modal title="Kembali ke galeri?" onClose={closeDialog}>
          <div className="stack">
            <p>
              Draf tersimpan di perangkat ini.{" "}
              {album.dirty ? "Ada perubahan yang belum tersinkron." : ""}
            </p>
            <div className="button-row end">
              <button className="button" onClick={closeDialog}>
                Lanjut mendesain
              </button>
              <button className="button primary" onClick={onClose}>
                Kembali ke galeri
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "export" && (
        <Modal title="Unduh album" onClose={closeDialog}>
          <div className="stack">
            <p>
              {document.pages.length} halaman - {document.paper.width_mm} x{" "}
              {document.paper.height_mm} mm - {document.paper.dpi} DPI target.
            </p>
            <div className="notice">
              PDF dan JPEG menggunakan foto yang tersedia dari galeri. Ekspor
              mencakup margin bleed berwarna latar. Periksa resolusi, perluasan
              gambar ke bleed, dan warna bersama studio sebelum cetak.
            </div>
            {warnings.length > 0 && <p className="error-text">{warnings[0]}</p>}
            <button
              className="button primary"
              disabled={busy || warnings.length > 0}
              onClick={() => requestExport("pdf")}
            >
              Unduh PDF album
            </button>
            <button
              className="button"
              disabled={busy || warnings.length > 0}
              onClick={() => requestExport("jpeg")}
            >
              Unduh JPEG per halaman (ZIP)
            </button>
            <button className="button" disabled={busy} onClick={downloadDesign}>
              Unduh berkas desain JSON
            </button>
            {busy && (
              <>
                <progress value={exportProgress} max={document.pages.length} />
                <p role="status">
                  Menyiapkan halaman {exportProgress}/{document.pages.length}
                </p>
                <button
                  className="button"
                  onClick={() => exportAbort.current?.abort()}
                >
                  Batalkan ekspor
                </button>
              </>
            )}
            {exportMessage && (
              <p role="status" className="notice">
                {exportMessage}
              </p>
            )}
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
