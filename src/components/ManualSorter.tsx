import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Grid2X2,
  HelpCircle,
  Maximize,
  RefreshCw,
  RotateCw,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import toast from "react-hot-toast";
import { fileSorterService } from "../services/fileSorter";
import type { LocalPhoto } from "../types/index";
import LocalThumbnailSidebar from "./LocalThumbnailSidebar";
import LocalPhotoPreview, { LocalPhotoThumbnail } from "./LocalPhotoPreview";
import { csvCell, downloadBlob } from "../utils/export";
import Brand from "./ui/Brand";
import Modal from "./ui/Modal";
import {
  analyzeImageUrl,
  recommendPhotos,
  similarGroups,
  type PhotoAnalysis,
} from "../utils/photoAnalysis";

export default function ManualSorter({ onBack }: { onBack: () => void }) {
  const [folder, setFolder] = useState(""),
    [files, setFiles] = useState<LocalPhoto[]>([]),
    [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const pageSize = 60;
  const [selectionFilter, setSelectionFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("name");
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [actualPixels, setActualPixels] = useState(false);
  const [jump, setJump] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [canUndo, setCanUndo] = useState(false);
  const selectedRef = useRef<string[]>([]);
  const history = useRef<string[][]>([]);
  const changeSelection = useCallback((update: (old: string[]) => string[]) => {
    const old = selectedRef.current;
    const next = update(old);
    history.current = [...history.current.slice(-19), old];
    selectedRef.current = next;
    setSelected(next);
    setCanUndo(true);
  }, []);
  const undoSelection = useCallback(() => {
    const old = history.current.pop();
    if (!old) return;
    selectedRef.current = old;
    setSelected(old);
    setCanUndo(history.current.length > 0);
  }, []);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  useEffect(() => {
    if (!folder) return;
    try {
      localStorage.setItem(`sortir:local:${folder}`, JSON.stringify(selected));
      setStorageWarning("");
    } catch {
      setStorageWarning(
        "Pilihan belum tersimpan di perangkat. Ekspor daftar sebelum menutup aplikasi.",
      );
    }
  }, [folder, selected]);
  const [query, setQuery] = useState(""),
    [index, setIndex] = useState(0),
    [grid, setGrid] = useState(false);
  const [zoom, setZoom] = useState(1),
    [rotation, setRotation] = useState(0),
    [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(""),
    [dialog, setDialog] = useState<"help" | "move" | "recommend" | null>(null),
    [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<PhotoAnalysis[]>([]),
    [analyzing, setAnalyzing] = useState(false),
    [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisFilter, setAnalysisFilter] = useState("all"),
    [minSharpness, setMinSharpness] = useState(80);
  const analysisRun = useRef(0);
  const abortAnalysis = useRef<AbortController | null>(null);
  useEffect(() => () => abortAnalysis.current?.abort(), []);
  const analysisMap = useMemo(
    () => new Map(analysis.map((item) => [item.id, item])),
    [analysis],
  );
  const groups = useMemo(() => similarGroups(analysis), [analysis]);
  const groupMap = useMemo(
    () =>
      new Map(
        groups.flatMap((group, index) =>
          group.map((id) => [id, index + 1] as const),
        ),
      ),
    [groups],
  );
  const recommendations = useMemo(
    () => recommendPhotos(analysis, minSharpness),
    [analysis, minSharpness],
  );
  const analyze = async () => {
    abortAnalysis.current?.abort();
    const runId = ++analysisRun.current;
    const controller = new AbortController();
    abortAnalysis.current = controller;
    setAnalyzing(true);
    setAnalysisProgress(0);
    setError("");
    const results: PhotoAnalysis[] = [...analysis];
    const done = new Set(results.map((item) => item.id));
    let completed = results.length;
    setAnalysisProgress(completed);
    let failed = 0;
    for (const file of files) {
      if (done.has(file.name)) continue;
      if (controller.signal.aborted) break;
      try {
        results.push(
          await analyzeImageUrl(
            file.name,
            file.thumbnailUrl || file.url,
            AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          ),
        );
      } catch {
        failed++;
      }
      completed++;
      if (completed % 10 === 0 || completed === files.length) {
        if (runId !== analysisRun.current) return;
        setAnalysisProgress(completed);
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
    }
    if (runId !== analysisRun.current) return;
    setAnalysisProgress(completed);
    setAnalysis(results);
    setAnalyzing(false);
    if (failed)
      setError(
        `${failed} preview gagal dianalisis. Rekomendasi hanya memakai foto yang berhasil dibaca.`,
      );
  };
  const closeDialog = useCallback(() => setDialog(null), []);
  const recommendationSet = useMemo(
    () => new Set(recommendations),
    [recommendations],
  );
  const sortedFiles = useMemo(() => {
    const collator = new Intl.Collator("id", { numeric: true });
    return [...files].sort(
      (a, b) =>
        (sortOrder === "newest"
          ? (b.modified || 0) - (a.modified || 0)
          : sortOrder === "size"
            ? (b.size || 0) - (a.size || 0)
            : 0) || collator.compare(a.name, b.name),
    );
  }, [files, sortOrder]);
  const filtered = useMemo(
    () =>
      sortedFiles
        .filter(
          (file) =>
            /\.jpe?g$/i.test(file.name) &&
            file.name.toLowerCase().includes(query.toLowerCase()),
        )
        .filter(
          (file) =>
            (selectionFilter === "all" ||
              (selectionFilter === "selected"
                ? selectedSet.has(file.name)
                : !selectedSet.has(file.name))) &&
            (analysisFilter === "all" ||
              (analysisFilter === "similar"
                ? groupMap.has(file.name)
                : analysisFilter === "recommended"
                  ? recommendationSet.has(file.name)
                  : analysisFilter === "soft"
                    ? analysisMap.has(file.name) &&
                      analysisMap.get(file.name)!.sharpness < minSharpness
                    : analysisMap.has(file.name) &&
                      (analysisMap.get(file.name)!.exposure || 0) < 25)),
        ),
    [
      sortedFiles,
      query,
      analysisFilter,
      groupMap,
      recommendationSet,
      analysisMap,
      minSharpness,
      selectionFilter,
      selectedSet,
    ],
  );
  const active = filtered[Math.min(index, Math.max(0, filtered.length - 1))];
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageFiles = filtered.slice(
    safePage * pageSize,
    (safePage + 1) * pageSize,
  );
  const activeIndex = Math.min(index, Math.max(0, filtered.length - 1));
  useEffect(() => {
    setPage(0);
    setIndex(0);
  }, [query, selectionFilter, sortOrder, analysisFilter]);
  const toggle = useCallback(
    (name: string) =>
      changeSelection((items) =>
        items.includes(name)
          ? items.filter((item) => item !== name)
          : [...items, name],
      ),
    [changeSelection],
  );
  const markActive = useCallback(
    (choose: boolean) => {
      if (!active) return;
      changeSelection((old) =>
        choose
          ? [...new Set([...old, active.name])]
          : old.filter((name) => name !== active.name),
      );
      // When the active item disappears through a filter, the next item already occupies its index.
      if (autoAdvance && selectionFilter === "all")
        setIndex((old) => Math.min(filtered.length - 1, old + 1));
    },
    [active, autoAdvance, selectionFilter, filtered.length, changeSelection],
  );
  const exportList = (format: "txt" | "csv") => {
    const chosen = files.filter((file) => selectedSet.has(file.name));
    const text =
      format === "txt"
        ? chosen.map((file) => file.name).join("\r\n")
        : "\uFEFF" +
          [
            ["Nama file", "Ukuran byte"],
            ...chosen.map((file) => [file.name, file.size || 0]),
          ]
            .map((row) => row.map(csvCell).join(","))
            .join("\r\n");
    downloadBlob(
      new Blob([text], {
        type:
          format === "txt"
            ? "text/plain;charset=utf-8"
            : "text/csv;charset=utf-8",
      }),
      `pilihan-sortir.${format}`,
    );
  };
  const load = async (path?: string) => {
    setBusy(true);
    setError("");
    try {
      const picked = path || (await fileSorterService.pickLocalFolder());
      if (!picked) return;
      const items = await fileSorterService.readLocalFolder(picked);
      analysisRun.current++;
      abortAnalysis.current?.abort();
      setAnalyzing(false);
      setAnalysis([]);
      setAnalysisFilter("all");
      setFolder(picked);
      setFiles(items.filter((file) => /\.jpe?g$/i.test(file.name)));
      setIndex(0);
      setQuery("");
      setPage(0);
      setSelectionFilter("all");
      setActualPixels(false);
      const available = new Set(items.map((item) => item.name));
      let restored: string[] = [];
      if (path) restored = selectedRef.current;
      else {
        try {
          const saved: unknown = JSON.parse(
            localStorage.getItem(`sortir:local:${picked}`) || "[]",
          );
          if (Array.isArray(saved))
            restored = saved.filter(
              (name): name is string => typeof name === "string",
            );
        } catch {
          /* Ignore invalid recovery data, never touch source files. */
        }
      }
      const valid = [
        ...new Set(restored.filter((name) => available.has(name))),
      ];
      selectedRef.current = valid;
      setSelected(valid);
      history.current = [];
      setCanUndo(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setActualPixels(false);
  }, [folder, active?.name]);
  useEffect(() => {
    if (!folder || dialog) return;
    const key = (event: KeyboardEvent) => {
      if (
        (event.target as HTMLElement).closest(
          "input,textarea,select,[contenteditable=true]",
        )
      )
        return;
      if (
        (event.key === " " || event.key === "Enter") &&
        (event.target as HTMLElement).closest("button")
      )
        return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setIndex((old) => Math.max(0, old - 1));
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setIndex((old) => Math.max(0, Math.min(filtered.length - 1, old + 1)));
      }
      if (event.key === " " && active) {
        event.preventDefault();
        if (autoAdvance) markActive(!selectedSet.has(active.name));
        else toggle(active.name);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoSelection();
      }
      if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "p")
        markActive(true);
      if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "x")
        markActive(false);
      if (event.key === "Home") {
        event.preventDefault();
        setIndex(0);
        setPage(0);
      }
      if (event.key === "End") {
        event.preventDefault();
        setIndex(Math.max(0, filtered.length - 1));
        setPage(pageCount - 1);
      }
      if (event.key.toLowerCase() === "g") setGrid((value) => !value);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [
    folder,
    dialog,
    active,
    filtered.length,
    toggle,
    autoAdvance,
    markActive,
    selectedSet,
    undoSelection,
    pageCount,
  ]);
  return (
    <div className="studio-app local-sorter-app">
      <header className="app-header">
        <div className="button-row">
          <button
            className="icon-button"
            onClick={onBack}
            aria-label="Kembali ke dashboard"
          >
            <ArrowLeft size={20} />
          </button>
          <Brand subtitle="Sortir file komputer" />
        </div>
        <button className="button" onClick={() => setDialog("help")}>
          <HelpCircle size={17} />
          Panduan
        </button>
      </header>
      <main className="client-content">
        <div className="gallery-intro">
          <div>
            <p className="eyebrow">Seleksi lokal</p>
            <h1>Sortir foto di komputer.</h1>
            <p>Tinjau foto dan pindahkan file pilihan ke folder FILE_SORTED.</p>
          </div>
          <button
            className="button primary"
            disabled={busy || !window.electron}
            onClick={() => load()}
          >
            <FolderOpen size={18} />
            {folder ? "Ganti folder" : "Pilih folder foto"}
          </button>
        </div>
        {!window.electron && (
          <div className="notice warning">
            Sortir file lokal hanya tersedia di aplikasi desktop studio.
          </div>
        )}
        {storageWarning && (
          <div className="notice warning" role="status">
            {storageWarning}
          </div>
        )}
        {error && (
          <div className="notice warning" role="alert">
            {error}
          </div>
        )}
        {folder && (
          <>
            <div className="notice path-text">
              <FolderOpen size={17} />
              {folder}
            </div>
            <div className="gallery-toolbar">
              <label className="search-field">
                <Search size={18} />
                <input
                  placeholder="Cari nama file…"
                  aria-label="Cari file lokal"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setIndex(0);
                  }}
                />
              </label>
              <button
                className="button"
                onClick={() => {
                  setGrid(!grid);
                  setPage(Math.floor(activeIndex / pageSize));
                }}
              >
                <Grid2X2 size={18} />
                {grid ? "Preview" : "Grid"}
              </button>
              <button
                className="icon-button"
                disabled={busy}
                onClick={() => load(folder)}
                aria-label="Muat ulang folder"
              >
                <RefreshCw size={18} />
              </button>
              <button
                className="button primary"
                disabled={busy || !selected.length}
                onClick={() => setDialog("move")}
              >
                Pindahkan {selected.length} pilihan
              </button>
            </div>
            <details className="local-tools-panel">
              <summary>
                Alat seleksi{" "}
                <span>Filter, pilih massal, undo, ekspor dan pintasan</span>
              </summary>
              <section
                className="selection-tools local-batch-tools"
                aria-label="Alat sortir"
              >
                <div className="button-row">
                  <label>
                    Tampilkan{" "}
                    <select
                      aria-label="Filter pilihan lokal"
                      value={selectionFilter}
                      onChange={(event) =>
                        setSelectionFilter(event.target.value)
                      }
                    >
                      <option value="all">Semua foto</option>
                      <option value="selected">Sudah dipilih</option>
                      <option value="unselected">Belum dipilih</option>
                    </select>
                  </label>
                  <label>
                    Urutan{" "}
                    <select
                      aria-label="Urutan foto lokal"
                      value={sortOrder}
                      onChange={(event) => setSortOrder(event.target.value)}
                    >
                      <option value="name">Nama file</option>
                      <option value="newest">Terbaru</option>
                      <option value="size">Ukuran terbesar</option>
                    </select>
                  </label>
                  <label className="local-check-label">
                    <input
                      type="checkbox"
                      checked={autoAdvance}
                      onChange={(event) => setAutoAdvance(event.target.checked)}
                    />{" "}
                    Otomatis lanjut setelah memilih
                  </label>
                </div>
                <div className="button-row">
                  <button
                    className="button small"
                    disabled={!pageFiles.length || busy}
                    onClick={() =>
                      changeSelection((old) => [
                        ...new Set([
                          ...old,
                          ...pageFiles.map((file) => file.name),
                        ]),
                      ])
                    }
                  >
                    Pilih halaman ini ({pageFiles.length})
                  </button>
                  <button
                    className="button small"
                    disabled={!filtered.length || busy}
                    onClick={() => {
                      const names = new Set(filtered.map((file) => file.name));
                      changeSelection((old) =>
                        old.filter((name) => !names.has(name)),
                      );
                    }}
                  >
                    Batalkan pilihan hasil filter
                  </button>
                  <button
                    className="button small"
                    disabled={!filtered.length || busy}
                    onClick={() => {
                      const names = new Set(filtered.map((file) => file.name));
                      changeSelection((old) => [
                        ...old.filter((name) => !names.has(name)),
                        ...filtered
                          .filter((file) => !selectedSet.has(file.name))
                          .map((file) => file.name),
                      ]);
                    }}
                  >
                    Balik pilihan hasil filter
                  </button>
                  <button
                    className="button small"
                    disabled={!canUndo || busy}
                    onClick={undoSelection}
                  >
                    Urungkan pilihan
                  </button>
                  <button
                    className="button small"
                    disabled={!selected.length}
                    onClick={() => exportList("txt")}
                  >
                    Ekspor TXT
                  </button>
                  <button
                    className="button small"
                    disabled={!selected.length}
                    onClick={() => exportList("csv")}
                  >
                    Ekspor CSV
                  </button>
                </div>
                <form
                  className="button-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const target = Math.max(
                      0,
                      Math.min(filtered.length - 1, Number(jump) - 1),
                    );
                    if (!Number.isFinite(target)) return;
                    setIndex(target);
                    setPage(Math.floor(target / pageSize));
                  }}
                >
                  <label>
                    Lompat ke foto{" "}
                    <input
                      aria-label="Nomor foto tujuan"
                      type="number"
                      min="1"
                      max={Math.max(1, filtered.length)}
                      value={jump}
                      onChange={(event) => setJump(event.target.value)}
                    />
                  </label>
                  <button
                    className="button small"
                    disabled={!filtered.length || !jump}
                  >
                    Buka
                  </button>
                  <span className="helper">
                    P: pilih / X: batalkan / Ctrl+Z: undo / Home/End:
                    awal/akhir. Pilihan disimpan otomatis di perangkat.
                  </span>
                </form>
              </section>
            </details>
            <details className="local-tools-panel">
              <summary>
                Seleksi otomatis{" "}
                <span>
                  {analyzing
                    ? `Menganalisis ${analysisProgress}/${files.length}`
                    : `${analysis.length} dari ${files.length} foto dianalisis`}
                </span>
              </summary>
              <section className="selection-tools">
                <div className="button-row">
                  <button
                    className="button"
                    disabled={analyzing || busy || !files.length}
                    onClick={analyze}
                  >
                    {analyzing
                      ? `Menganalisis ${analysisProgress}/${files.length}...`
                      : "Analisis kemiripan & ketajaman"}
                  </button>
                  {analyzing && (
                    <button
                      className="button"
                      onClick={() => abortAnalysis.current?.abort()}
                    >
                      Hentikan
                    </button>
                  )}
                  <button
                    className="button primary"
                    disabled={!analysis.length || analyzing || busy}
                    onClick={() => setDialog("recommend")}
                  >
                    Tinjau seleksi otomatis ({recommendations.length})
                  </button>
                </div>
                <div className="filter-chips">
                  {[
                    ["all", "Semua JPEG"],
                    ["similar", "Foto mirip"],
                    ["soft", "Kurang tajam"],
                    ["dark", "Terlalu gelap"],
                    ["recommended", "Rekomendasi"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      className={analysisFilter === id ? "active" : ""}
                      onClick={() => {
                        setAnalysisFilter(id);
                        setIndex(0);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label>
                  Ambang ketajaman{" "}
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={minSharpness}
                    onChange={(event) =>
                      setMinSharpness(
                        Math.max(
                          0,
                          Math.min(10000, Number(event.target.value)),
                        ),
                      )
                    }
                  />
                </label>
                <p className="helper">
                  Hanya JPG/JPEG ditampilkan. RAW pasangan tetap ikut
                  dipindahkan berdasarkan nama. Analisis meninjau seluruh folder
                  secara bertahap; dapat dihentikan dan dilanjutkan. Sistem
                  memilih yang paling tajam per kelompok mirip, dan menandai
                  pencahayaan ekstrem. Tinjau hasil sebelum menerapkannya; file
                  tidak dipindahkan otomatis.
                </p>
              </section>
            </details>
            <div className="results-line">
              <span>
                {filtered.length} file · {selected.length} dipilih
              </span>
              <span>Panah: pindah foto · Spasi: pilih</span>
            </div>
            {grid && (
              <div className="local-pagination" aria-label="Halaman grid">
                <button
                  className="button"
                  disabled={safePage === 0}
                  onClick={() => setPage(safePage - 1)}
                >
                  Halaman sebelumnya
                </button>
                <label>
                  Halaman{" "}
                  <select
                    aria-label="Pilih halaman grid"
                    value={safePage}
                    onChange={(event) => setPage(Number(event.target.value))}
                  >
                    {Array.from({ length: pageCount }, (_, page) => (
                      <option key={page} value={page}>
                        {page + 1}
                      </option>
                    ))}
                  </select>{" "}
                  dari {pageCount}
                </label>
                <button
                  className="button"
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setPage(safePage + 1)}
                >
                  Halaman berikutnya
                </button>
                <span className="helper">
                  60 foto per halaman; seluruh {filtered.length} foto dapat
                  diakses.
                </span>
              </div>
            )}
            {grid ? (
              <div className="photo-grid">
                {pageFiles.map((file, position) => (
                  <article
                    className={`photo-card ${selectedSet.has(file.name) ? "is-selected" : ""}`}
                    key={file.name}
                  >
                    <div className="photo-image">
                      <button
                        className="photo-open"
                        onClick={() => {
                          setIndex(safePage * pageSize + position);
                          setGrid(false);
                        }}
                        aria-label={`Lihat ${file.name}`}
                      >
                        <LocalPhotoThumbnail
                          key={`${file.url}/${file.modified}`}
                          src={file.thumbnailUrl || file.url}
                          name={file.name}
                        />
                      </button>
                      <button
                        className={`photo-check ${selectedSet.has(file.name) ? "checked" : ""}`}
                        aria-label={`Pilih ${file.name}`}
                        aria-pressed={selectedSet.has(file.name)}
                        onClick={() => toggle(file.name)}
                      >
                        <Check size={18} />
                      </button>
                    </div>
                    <div className="photo-caption">
                      <p>{file.name}</p>
                      {analysisMap.has(file.name) && (
                        <small>
                          {groupMap.has(file.name)
                            ? `Grup ${groupMap.get(file.name)} - `
                            : ""}
                          Ketajaman{" "}
                          {Math.round(analysisMap.get(file.name)!.sharpness)}
                        </small>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : active ? (
              <div className="local-review-layout">
                <LocalThumbnailSidebar
                  files={filtered}
                  activeIndex={activeIndex}
                  selected={selectedSet}
                  onOpen={setIndex}
                  onToggle={toggle}
                />
                <section className="local-preview">
                  <LocalPhotoPreview
                    key={`${folder}/${active.name}/${active.modified}/${active.url}`}
                    src={active.url}
                    actualSize={actualPixels}
                    name={active.name}
                    zoom={zoom}
                    rotation={rotation}
                  />
                  <div className="preview-actions">
                    <div className="button-row">
                      <button
                        className="icon-button"
                        disabled={activeIndex === 0}
                        onClick={() => setIndex(Math.max(0, activeIndex - 1))}
                        aria-label="Foto sebelumnya"
                      >
                        <ChevronLeft />
                      </button>
                      <span>
                        {activeIndex + 1}/{filtered.length}
                      </span>
                      <button
                        className="icon-button"
                        disabled={activeIndex >= filtered.length - 1}
                        onClick={() =>
                          setIndex(
                            Math.min(filtered.length - 1, activeIndex + 1),
                          )
                        }
                        aria-label="Foto berikutnya"
                      >
                        <ChevronRight />
                      </button>
                    </div>
                    <p>{active.name}</p>
                    <button
                      className={`button ${selectedSet.has(active.name) ? "primary" : ""}`}
                      onClick={() =>
                        autoAdvance
                          ? markActive(!selectedSet.has(active.name))
                          : toggle(active.name)
                      }
                    >
                      <Check size={18} />
                      {selectedSet.has(active.name) ? "Dipilih" : "Pilih foto"}
                    </button>
                  </div>
                  <div className="button-row">
                    <span className="local-original-label">
                      JPEG resolusi asli
                    </span>
                    <button
                      className={`button small ${actualPixels ? "primary" : ""}`}
                      onClick={() => {
                        setActualPixels(true);
                        setZoom(1);
                      }}
                    >
                      100% (1:1)
                    </button>
                    <button
                      className="icon-button"
                      onClick={() => setZoom(Math.max(1, zoom - 0.5))}
                      aria-label="Perkecil"
                    >
                      <ZoomOut size={18} />
                    </button>
                    <button
                      className="icon-button"
                      onClick={() => setZoom(Math.min(4, zoom + 0.5))}
                      aria-label="Perbesar"
                    >
                      <ZoomIn size={18} />
                    </button>
                    <button
                      className="icon-button"
                      onClick={() => setRotation((rotation + 90) % 360)}
                      aria-label="Putar foto"
                    >
                      <RotateCw size={18} />
                    </button>
                    <button
                      className="button small"
                      onClick={() => {
                        setZoom(1);
                        setActualPixels(false);
                        setRotation(0);
                      }}
                    >
                      <Maximize size={16} />
                      Sesuaikan layar
                    </button>
                  </div>
                </section>
              </div>
            ) : (
              <div className="empty">
                <p>Tidak ada file yang cocok.</p>
              </div>
            )}
            {progress && (
              <div className="notice" role="status">
                {progress}
              </div>
            )}
          </>
        )}
        {!folder && (
          <div className="empty">
            <FolderOpen size={40} />
            <h2>Mulai dari folder foto</h2>
            <p>
              Hanya JPG/JPEG ditampilkan sebagai preview. RAW tidak ditampilkan,
              tetapi pasangan dengan nama sama ikut disortir setelah konfirmasi.
            </p>
          </div>
        )}
      </main>
      {dialog === "help" && (
        <Modal title="Panduan sortir lokal" onClose={closeDialog}>
          <ol className="help-list">
            <li>
              Pilih folder sumber, lalu tinjau foto melalui preview atau grid.
            </li>
            <li>
              Gunakan panah kiri/kanan untuk berpindah, dan Spasi untuk memilih.
              Tekan G untuk mengganti grid. P memilih foto, X membatalkan
              pilihan, Ctrl+Z mengurungkan, dan Home/End menuju awal/akhir.
            </li>
            <li>
              Grid dibagi 60 foto per halaman tanpa membatasi jumlah file.
              Gunakan lompat foto atau pemilih halaman. Panel samping mengikuti
              urutan dan filter aktif. Preview selalu memakai JPEG asli; gunakan
              100% (1:1) untuk memeriksa fokus dan geser untuk melihat bagian
              lain.
            </li>
            <li>
              Nama dasar yang sama dicocokkan otomatis, misalnya IMG_001.JPG dan
              IMG_001.CR3.
            </li>
            <li>
              Pemindahan tidak menimpa file tujuan. Cadangkan file sumber
              sebelum memindahkan.
            </li>
          </ol>
        </Modal>
      )}
      {dialog === "recommend" && (
        <Modal title="Terapkan rekomendasi seleksi?" onClose={closeDialog}>
          <div className="stack">
            <p>
              {analysis.length} foto dianalisis. {recommendations.length} JPEG
              direkomendasikan dari hasil kemiripan, ketajaman, dan pencahayaan.
            </p>
            <p>
              Ini hanya mengubah tanda pilihan pada foto yang dianalisis.
              Pilihan pada foto lain tetap dipertahankan. Tinjau ekspresi dan
              momen secara manual sebelum memindahkan file.
            </p>
            <div className="button-row end">
              <button className="button" onClick={closeDialog}>
                Batal
              </button>
              <button
                className="button primary"
                onClick={() => {
                  const analyzed = new Set(analysis.map((item) => item.id));
                  changeSelection((old) => [
                    ...old.filter((name) => !analyzed.has(name)),
                    ...recommendations,
                  ]);
                  closeDialog();
                  setGrid(true);
                }}
              >
                Terapkan ke pilihan
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "move" && (
        <Modal title="Pindahkan file pilihan?" onClose={closeDialog}>
          <div className="stack">
            <p>
              {selected.length} nama file beserta pasangan JPG/RAW akan
              dipindahkan ke FILE_SORTED di dalam folder sumber. File tidak lagi
              berada di lokasi awal.
            </p>
            <div className="notice warning">
              Pastikan Anda memiliki cadangan. Jika ada konflik nama atau file
              tidak ditemukan, proses dihentikan sebelum pemindahan dimulai.
            </div>
            {progress && <p role="status">{progress}</p>}
            <div className="button-row end">
              <button className="button" disabled={busy} onClick={closeDialog}>
                Batal
              </button>
              <button
                className="button primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const result = await fileSorterService.autoSort(
                      folder,
                      selected,
                      (value) =>
                        setProgress(
                          `${value.percent}% · ${value.movedCount} file dipindahkan`,
                        ),
                    );
                    if (!result.success)
                      throw new Error(result.error || "Pemindahan gagal.");
                    toast.success(`${result.moved} file dipindahkan.`);
                    setDialog(null);
                    await load(folder);
                  } catch (err) {
                    const message = (err as Error).message;
                    setDialog(null);
                    await load(folder);
                    setError(message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Memindahkan…" : "Ya, pindahkan file"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
