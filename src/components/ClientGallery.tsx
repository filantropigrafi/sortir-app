import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  lazy,
  Suspense,
} from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  HelpCircle,
  ImageIcon,
  LogOut,
  MessageCircle,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Star,
  X,
  ZoomIn,
  ZoomOut,
  Columns2,
  ScanSearch,
  Cloud,
  CloudOff,
} from "lucide-react";
import toast from "react-hot-toast";
import type { DriveFile, PhotoSession } from "../types/index";
import { useMessageNotifications } from "../hooks/useMessageNotifications";
import { useSelectionDraft } from "../hooks/useSelectionDraft";
import { editable, STATUS_LABELS } from "../utils/selection";
import { getDriveImageUrl } from "../utils/imageLoader";
import {
  analyzePhoto,
  similarGroups,
  type PhotoAnalysis,
} from "../utils/photoAnalysis";
import { downloadBlob, originalDownloadUrl } from "../utils/export";
import { firebaseService } from "../services/firebase";
import Brand from "./ui/Brand";
import Modal from "./ui/Modal";
import PhotoPreviewStage from "./PhotoPreviewStage";
import { photoNote } from "../utils/photoNotes";
import SessionChat from "./SessionChat";
import DownloadPackage from "./DownloadPackage";

const AlbumDesigner = lazy(() => import("../album/AlbumDesigner"));
const PAGE_SIZE = 36;
const date = (value: number) =>
  new Date(value).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export default function ClientGallery({
  session: initialSession,
  onExit,
}: {
  session: PhotoSession;
  onExit: () => void;
}) {
  const [albumOpen, setAlbumOpen] = useState(false);
  const selection = useSelectionDraft(initialSession);
  const { session, draft } = selection;
  const notifications = useMessageNotifications([session], "client");
  const [tab, setTab] = useState<"all" | "selected" | "edited">("all");
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState("name");
  const [filter, setFilter] = useState("all"),
    [page, setPage] = useState(1);
  const [slideDirection, setSlideDirection] = useState(0);
  const galleryTop = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<string | null>(null),
    [zoom, setZoom] = useState(1);
  const [compare, setCompare] = useState<string[]>([]),
    [comparing, setComparing] = useState(false);
  const [dialog, setDialog] = useState<
    "help" | "submit" | "clear" | "exit" | "chat" | "download" | null
  >(null);
  const [busy, setBusy] = useState(false),
    [showFilters, setShowFilters] = useState(false);
  const [analysis, setAnalysis] = useState<PhotoAnalysis[]>([]),
    [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0),
    [analysisMessage, setAnalysisMessage] = useState("");
  const analysisAbort = useRef<AbortController | null>(null);
  const [comment, setComment] = useState(""),
    [commentBusy, setCommentBusy] = useState(false);
  const [showTour, setShowTour] = useState(() => {
    try {
      return !localStorage.getItem("sortir:client-guide:v1");
    } catch {
      return true;
    }
  });
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => () => analysisAbort.current?.abort(), []);
  const canEdit = editable(session, now);
  const selectedSet = useMemo(() => new Set(draft.selected), [draft.selected]);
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
  const analysisMap = useMemo(
    () => new Map(analysis.map((item) => [item.id, item])),
    [analysis],
  );
  const files = useMemo(() => {
    let items =
      tab === "edited" ? session.edited_files || [] : session.drive_files || [];
    items = items.filter(
      (file) =>
        (tab !== "selected" || selectedSet.has(file.fileId)) &&
        file.name.toLowerCase().includes(query.trim().toLowerCase()),
    );
    if (tab !== "edited")
      items = items.filter((file) => {
        const review = draft.reviews[file.fileId];
        if (filter === "rated") return (review?.rating || 0) >= 4;
        if (filter === "rejected") return review?.rejected;
        if (filter === "similar") return groupMap.has(file.fileId);
        if (filter === "soft")
          return (
            analysisMap.has(file.fileId) &&
            analysisMap.get(file.fileId)!.sharpness < 80
          );
        if (filter === "unreviewed")
          return (
            !review?.rating &&
            !review?.rejected &&
            !selectedSet.has(file.fileId)
          );
        return true;
      });
    return [...items].sort((a, b) =>
      sort === "rating"
        ? (draft.reviews[b.fileId]?.rating || 0) -
          (draft.reviews[a.fileId]?.rating || 0)
        : sort === "date"
          ? (a.createdTime || 0) - (b.createdTime || 0)
          : sort === "group"
            ? (groupMap.get(a.fileId) || 99999) -
              (groupMap.get(b.fileId) || 99999)
            : a.name.localeCompare(b.name, "id", { numeric: true }),
    );
  }, [
    tab,
    session.drive_files,
    session.edited_files,
    selectedSet,
    query,
    sort,
    filter,
    draft.reviews,
    groupMap,
    analysisMap,
  ]);
  useEffect(() => setPage(1), [tab, query, filter, sort]);
  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    galleryTop.current?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  const pages = Math.max(1, Math.ceil(files.length / PAGE_SIZE));
  const safePage = Math.min(page, pages),
    visible = files.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const previewFile = files.find((file) => file.fileId === preview);
  useEffect(() => {
    setZoom(1);
    setComment(previewFile ? photoNote(session.comments, previewFile) : "");
  }, [preview, session.comments, previewFile?.name]);
  const closeDialog = useCallback(() => setDialog(null), []),
    closePreview = useCallback(() => setPreview(null), []),
    closeCompare = useCallback(() => setComparing(false), []);
  const navigate = (direction: number) => {
    const index = files.findIndex((file) => file.fileId === preview);
    const next = files[index + direction];
    if (next) {
      setSlideDirection(direction);
      setPreview(next.fileId);
    }
  };
  useEffect(() => {
    if (!preview) return;
    const key = (event: KeyboardEvent) => {
      if (
        (event.target as HTMLElement).closest(
          "input, textarea, select, [contenteditable=true]",
        )
      )
        return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigate(-1);
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        navigate(1);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [preview, files]);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(
        (err as Error).message === "DRAFT_CONFLICT"
          ? "Draf berubah di perangkat lain. Tinjau perbedaan sebelum melanjutkan."
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string) => {
    if (
      !selectedSet.has(id) &&
      draft.selected.length >= session.max_selection
    ) {
      toast.error(
        `Kuota ${session.max_selection} foto penuh. Batalkan satu pilihan terlebih dahulu.`,
      );
      return;
    }
    selection.toggle(id);
  };
  const dismissTour = () => {
    setShowTour(false);
    try {
      localStorage.setItem("sortir:client-guide:v1", "1");
    } catch {}
  };
  const analyze = async () => {
    setAnalysisBusy(true);
    setAnalysisProgress(0);
    setAnalysisMessage("");
    analysisAbort.current = new AbortController();
    const results: PhotoAnalysis[] = [];
    let failed = 0;
    const candidates = session.drive_files.slice(0, 300);
    for (let index = 0; index < candidates.length; index++) {
      if (analysisAbort.current.signal.aborted) break;
      try {
        results.push(
          await analyzePhoto(
            candidates[index],
            AbortSignal.any([
              analysisAbort.current.signal,
              AbortSignal.timeout(12000),
            ]),
          ),
        );
      } catch {
        failed++;
      }
      setAnalysisProgress(index + 1);
      if (failed >= 3 && !results.length) break;
    }
    setAnalysis(results);
    setAnalysisBusy(false);
    setAnalysisMessage(
      results.length
        ? `${results.length} preview dianalisis${failed ? `; ${failed} gagal dibaca` : ""}. ${session.drive_files.length > 300 ? "Maksimal 300 foto per analisis. " : ""}Kemiripan dan indikasi kurang tajam adalah bantuan awal; periksa foto sebelum memutuskan.`
        : "Preview tidak dapat dianalisis. Akses gambar lintas domain mungkin dibatasi. Pilihan foto Anda tetap aman.",
    );
  };
  const reviewControls = (file: DriveFile, compact = false) => (
    <div className="review-controls">
      {compact ? (
        <button
          className="rating-summary"
          onClick={() => {
            setSlideDirection(0);
            setPreview(file.fileId);
          }}
          title="Buka foto untuk memberi rating"
          aria-label={`Beri rating ${file.name}`}
        >
          <Star size={16} />
          {draft.reviews[file.fileId]?.rating
            ? `${draft.reviews[file.fileId].rating}/5`
            : "Beri rating"}
        </button>
      ) : (
        <div className="rating" aria-label={`Rating ${file.name}`}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              disabled={!canEdit}
              className={
                (draft.reviews[file.fileId]?.rating || 0) >= value
                  ? "rated"
                  : ""
              }
              aria-label={`Beri ${value} bintang untuk ${file.name}`}
              aria-pressed={draft.reviews[file.fileId]?.rating === value}
              title={`${value} bintang`}
              onClick={() =>
                selection.review(file.fileId, {
                  rating:
                    draft.reviews[file.fileId]?.rating === value ? 0 : value,
                })
              }
            >
              <Star size={16} />
            </button>
          ))}
        </div>
      )}
      <button
        disabled={!canEdit}
        className={`reject-button ${draft.reviews[file.fileId]?.rejected ? "is-rejected" : ""}`}
        aria-pressed={!!draft.reviews[file.fileId]?.rejected}
        title="Tandai untuk dilewati; foto tidak dihapus"
        onClick={() =>
          selection.review(file.fileId, {
            rejected: !draft.reviews[file.fileId]?.rejected,
          })
        }
      >
        {draft.reviews[file.fileId]?.rejected ? "Dilewati" : "Lewati"}
      </button>
    </div>
  );
  if (albumOpen)
    return (
      <Suspense
        fallback={
          <div className="empty" role="status">
            Memuat desainer album...
          </div>
        }
      >
        <AlbumDesigner
          session={session}
          initialPhotos={draft.selected}
          onClose={() => setAlbumOpen(false)}
        />
      </Suspense>
    );
  return (
    <div className="studio-app client-app">
      <header className="app-header">
        <Brand subtitle="Galeri pilihan Anda" />
        <div className="header-actions">
          <button
            className="button album-launch"
            onClick={() => setAlbumOpen(true)}
          >
            Desain album saya
          </button>
          <button
            className="icon-button"
            onClick={() => setDialog("help")}
            aria-label="Panduan memilih foto"
            title="Panduan singkat"
          >
            <HelpCircle size={20} />
          </button>
          <button className="button" onClick={() => setDialog("chat")}>
            <MessageCircle size={18} />
            <span>Hubungi studio</span>
            {(session.messages || []).filter(
              (m) => m.sender === "admin" && !m.read,
            ).length > 0 && <span className="notification-dot" />}
          </button>
          <button
            className="icon-button"
            onClick={() => setDialog("exit")}
            aria-label="Keluar galeri"
            title="Keluar galeri"
          >
            <LogOut size={19} />
          </button>
        </div>
      </header>
      <main className="client-content">
        <div className="gallery-intro">
          <div>
            <p className="eyebrow">Galeri pribadi · {session.access_code}</p>
            <h1>{session.title || "Foto terbaik, pilihan Anda."}</h1>
            <p>
              Pilih momen yang ingin Anda simpan. Studio akan menyiapkan hasil
              akhirnya.
            </p>
          </div>
          <div className="session-meta">
            <span className={`status status-${session.status}`}>
              {STATUS_LABELS[session.status]}
            </span>
            <small>Akses hingga {date(session.expiry_date)}</small>
          </div>
        </div>
        {showTour && (
          <section className="quick-guide" aria-label="Panduan awal">
            <div className="guide-title">
              <HelpCircle size={19} />
              <strong>Baru pertama kali?</strong>
              <button
                className="icon-button"
                onClick={dismissTour}
                aria-label="Tutup panduan"
              >
                <X size={17} />
              </button>
            </div>
            <div className="guide-steps">
              <p>
                <b>1</b>
                <span>
                  <strong>Lihat fotonya</strong>Klik foto untuk memperbesar.
                </span>
              </p>
              <p>
                <b>2</b>
                <span>
                  <strong>Tandai pilihan</strong>Centang hingga{" "}
                  {session.max_selection} foto. Draf disimpan otomatis.
                </span>
              </p>
              <p>
                <b>3</b>
                <span>
                  <strong>Kirim ke studio</strong>Tinjau tab Pilihan saya, lalu
                  kirim.
                </span>
              </p>
            </div>
          </section>
        )}
        {selection.restored && selection.dirty && (
          <div className="notice" role="status">
            Draf sebelumnya berhasil dipulihkan dari perangkat ini.
          </div>
        )}
        {session.revision_note && canEdit && (
          <div className="notice">
            Revisi dibuka oleh studio: {session.revision_note}
          </div>
        )}
        {!canEdit && (
          <div className="notice">
            {session.expiry_date <= now
              ? "Akses sesi sudah kedaluwarsa. Hubungi studio untuk perpanjangan."
              : session.status === "submitted"
                ? "Pilihan sudah dikirim dan dikunci agar editor menerima daftar yang pasti. Hubungi studio jika perlu revisi."
                : "Pilihan terkunci selama proses studio. Anda tetap dapat melihat foto dan hasil edit."}
          </div>
        )}
        {(selection.error || selection.storageError) && (
          <div role="alert" className="notice warning">
            {selection.storageError || selection.error}
            {selection.error && (
              <button
                className="button small"
                disabled={busy || !canEdit || !selection.online}
                onClick={() => act(selection.flush)}
              >
                Coba sinkronkan lagi
              </button>
            )}
            <button
              className="button small"
              onClick={() =>
                downloadBlob(
                  new Blob(
                    [
                      JSON.stringify(
                        { session_id: session.id, ...draft },
                        null,
                        2,
                      ),
                    ],
                    { type: "application/json" },
                  ),
                  `cadangan-draf-${session.access_code}.json`,
                )
              }
            >
              Unduh cadangan draf
            </button>
          </div>
        )}
        {selection.conflict && (
          <section role="alert" className="conflict-panel">
            <div>
              <h3>Ada draf berbeda di perangkat lain</h3>
              <p>
                Draf Anda berisi {draft.selected.length} pilihan. Draf
                tersinkron berisi {session.draft?.selected.length || 0} pilihan.
                Tidak ada yang diganti otomatis.
              </p>
              <p>Tutup tab lain sebelum mempertahankan draf perangkat ini.</p>
            </div>
            <div className="button-row">
              <button
                className="button"
                disabled={busy}
                onClick={() => act(() => selection.resolve(false))}
              >
                Gunakan draf tersinkron
              </button>
              <button
                className="button primary"
                disabled={busy || !canEdit}
                onClick={() => act(() => selection.resolve(true))}
              >
                Pertahankan draf perangkat ini
              </button>
              <button
                className="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([JSON.stringify(draft, null, 2)], {
                      type: "application/json",
                    }),
                    "cadangan-draf.json",
                  )
                }
              >
                Cadangkan draf saya
              </button>
            </div>
          </section>
        )}
        <div ref={galleryTop} className="gallery-navigation" tabIndex={-1}>
          <nav className="tabs" aria-label="Jenis foto">
            {(
              [
                ["all", "Semua foto", session.drive_files.length],
                ["selected", "Pilihan saya", draft.selected.length],
                ["edited", "Hasil edit", session.edited_files?.length || 0],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => {
                  setTab(id);
                  setFilter("all");
                }}
              >
                {label}
                <span>{count}</span>
              </button>
            ))}
          </nav>
          {tab === "edited" && !!session.edited_files?.length && (
            <button
              className="button primary"
              onClick={() => setDialog("download")}
            >
              <Download size={17} />
              Unduh hasil
            </button>
          )}
        </div>
        <div className="gallery-toolbar">
          <label className="search-field">
            <Search size={18} />
            <input
              aria-label="Cari nama foto"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama foto…"
            />
            {query && (
              <button
                className="icon-button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian"
              >
                <X size={16} />
              </button>
            )}
          </label>
          <label className="sort-field">
            <span className="sr-only">Urutkan foto</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="name">Nama foto</option>
              <option value="date">Waktu foto</option>
              <option value="rating">Rating tertinggi</option>
              <option value="group">Kelompok mirip</option>
            </select>
          </label>
          {tab !== "edited" && (
            <button
              className={`button ${showFilters ? "active" : ""}`}
              aria-expanded={showFilters}
              onClick={() => setShowFilters(!showFilters)}
            >
              <SlidersHorizontal size={18} />
              Alat seleksi
            </button>
          )}
        </div>
        {showFilters && tab !== "edited" && (
          <section className="selection-tools">
            <div className="filter-chips" aria-label="Filter foto">
              {[
                ["all", "Semua"],
                ["unreviewed", "Belum ditinjau"],
                ["rated", "Rating 4–5"],
                ["rejected", "Dilewati"],
                ["similar", "Foto mirip"],
                ["soft", "Periksa ketajaman"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className={filter === id ? "active" : ""}
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="button-row">
              <button
                className="button small"
                disabled={analysisBusy || !session.drive_files.length}
                onClick={analyze}
              >
                <ScanSearch size={17} />
                {analysisBusy
                  ? `Menganalisis ${analysisProgress}/${Math.min(300, session.drive_files.length)}…`
                  : "Analisis kemiripan & ketajaman"}
              </button>
              {analysisBusy && (
                <button
                  className="button small"
                  onClick={() => analysisAbort.current?.abort()}
                >
                  Hentikan
                </button>
              )}
              <button
                className="button small"
                disabled={compare.length !== 2}
                onClick={() => setComparing(true)}
              >
                <Columns2 size={17} />
                Bandingkan ({compare.length}/2)
              </button>
              {compare.length > 0 && (
                <button
                  className="button subtle small"
                  onClick={() => setCompare([])}
                >
                  Reset perbandingan
                </button>
              )}
            </div>
            <p className="helper">
              Gunakan ikon perbandingan pada dua foto. Analisis membaca preview,
              tidak menghapus atau memilih foto secara otomatis.
            </p>
            {analysisMessage && (
              <p role="status" className="helper">
                {analysisMessage}
              </p>
            )}
          </section>
        )}
        <div className="results-line">
          <span>
            {files.length} foto
            {query || filter !== "all" ? " sesuai filter" : ""}
          </span>
          {tab !== "edited" && (
            <span>Bintang untuk menilai · Centang untuk memilih</span>
          )}
        </div>
        {!files.length ? (
          <div className="empty">
            <ImageIcon size={38} />
            <h2>
              {tab === "selected"
                ? "Belum ada foto dipilih"
                : tab === "edited"
                  ? "Hasil edit sedang disiapkan"
                  : "Foto tidak ditemukan"}
            </h2>
            <p>
              {tab === "selected"
                ? "Buka Semua foto dan centang momen favorit Anda."
                : tab === "edited"
                  ? "Studio akan memberi kabar saat hasil tersedia."
                  : "Coba kata kunci atau filter lain."}
            </p>
            {(query || filter !== "all") && (
              <button
                className="button"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Reset filter
              </button>
            )}
          </div>
        ) : (
          <div className="photo-grid">
            {visible.map((file, index) => {
              const chosen = selectedSet.has(file.fileId),
                rejected = draft.reviews[file.fileId]?.rejected;
              return (
                <article
                  key={file.fileId}
                  className={`photo-card ${chosen && tab !== "edited" ? "is-selected" : ""} ${rejected && tab !== "edited" ? "is-rejected" : ""}`}
                >
                  <div className="photo-image">
                    <button
                      className="photo-open"
                      onClick={() => {
                        setSlideDirection(0);
                        setPreview(file.fileId);
                      }}
                      aria-label={`Perbesar ${file.name}`}
                    >
                      <img
                        loading={index < 4 ? "eager" : "lazy"}
                        decoding="async"
                        src={getDriveImageUrl(file.fileId, 600)}
                        alt={file.name}
                        referrerPolicy="no-referrer"
                        onError={(event) => {
                          event.currentTarget.style.opacity = ".15";
                          event.currentTarget.alt = `Preview tidak tersedia: ${file.name}`;
                        }}
                      />
                    </button>
                    {tab !== "edited" ? (
                      <>
                        <button
                          className={`photo-check ${chosen ? "checked" : ""}`}
                          disabled={!canEdit}
                          onClick={() => toggle(file.fileId)}
                          aria-label={`${chosen ? "Batalkan pilihan" : "Pilih"} ${file.name}`}
                          aria-pressed={chosen}
                          title="Pilih untuk diedit"
                        >
                          <Check size={20} />
                        </button>
                        {showFilters && (
                          <button
                            className={`photo-compare ${compare.includes(file.fileId) ? "active" : ""}`}
                            aria-label={`Bandingkan ${file.name}`}
                            aria-pressed={compare.includes(file.fileId)}
                            title="Tambahkan ke perbandingan"
                            onClick={() =>
                              setCompare((old) =>
                                old.includes(file.fileId)
                                  ? old.filter((id) => id !== file.fileId)
                                  : old.length < 2
                                    ? [...old, file.fileId]
                                    : old,
                              )
                            }
                          >
                            <Columns2 size={18} />
                          </button>
                        )}
                        {groupMap.has(file.fileId) && showFilters && (
                          <span className="photo-group">
                            Grup {groupMap.get(file.fileId)}
                          </span>
                        )}
                      </>
                    ) : (
                      <a
                        className="photo-check checked"
                        href={originalDownloadUrl(file)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Unduh ${file.name}`}
                      >
                        <Download size={18} />
                      </a>
                    )}
                  </div>
                  <div className="photo-caption">
                    <p title={file.name}>{file.name}</p>
                    {tab !== "edited" && reviewControls(file, true)}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {pages > 1 && (
          <nav className="pagination" aria-label="Halaman foto">
            <button
              className="button"
              disabled={safePage === 1}
              onClick={() => goToPage(safePage - 1)}
            >
              <ChevronLeft size={18} />
              Sebelumnya
            </button>
            <span>
              {safePage} / {pages}
            </span>
            <button
              className="button"
              disabled={safePage === pages}
              onClick={() => goToPage(safePage + 1)}
            >
              Berikutnya
              <ChevronRight size={18} />
            </button>
          </nav>
        )}
      </main>
      <footer className="selection-footer">
        <div className="selection-summary">
          <strong>
            {draft.selected.length}
            <span> / {session.max_selection} foto</span>
          </strong>
          <span className="sync-status" role="status">
            {selection.online ? <Cloud size={15} /> : <CloudOff size={15} />}
            {selection.conflict
              ? "Perlu tinjau konflik"
              : selection.syncing
                ? "Menyinkronkan…"
                : selection.dirty
                  ? selection.online
                    ? "Draf tersimpan di perangkat"
                    : "Offline · draf di perangkat"
                  : "Draf tersinkron"}
          </span>
        </div>
        <div className="footer-actions">
          <button
            className="icon-button"
            title="Urungkan perubahan"
            aria-label="Urungkan perubahan"
            disabled={!canEdit || !selection.canUndo}
            onClick={selection.undo}
          >
            <RotateCcw size={18} />
          </button>
          <button
            className="icon-button"
            title="Ulangi perubahan"
            aria-label="Ulangi perubahan"
            disabled={!canEdit || !selection.canRedo}
            onClick={selection.redo}
          >
            <RotateCw size={18} />
          </button>
          <button
            className="button footer-clear"
            disabled={!canEdit || !draft.selected.length}
            onClick={() => setDialog("clear")}
          >
            Kosongkan
          </button>
          <button
            className="button primary"
            disabled={
              !canEdit ||
              !draft.selected.length ||
              busy ||
              selection.conflict ||
              !selection.online ||
              selection.syncing
            }
            onClick={() => setDialog("submit")}
          >
            {session.status === "open" ? "Kirim pilihan" : "Pilihan terkunci"}
            <ArrowRight size={18} />
          </button>
        </div>
      </footer>
      {previewFile && (
        <Modal title={previewFile.name} onClose={closePreview} wide>
          <PhotoPreviewStage
            file={previewFile}
            zoom={zoom}
            direction={slideDirection}
            hasPrevious={files[0]?.fileId !== preview}
            hasNext={files.at(-1)?.fileId !== preview}
            onNavigate={navigate}
            onClose={closePreview}
          />
          <div className="preview-actions">
            <div className="button-row">
              <button
                className="icon-button"
                onClick={() => setZoom(Math.max(1, zoom - 0.5))}
                aria-label="Perkecil"
              >
                <ZoomOut size={19} />
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button
                className="icon-button"
                onClick={() => setZoom(Math.min(3, zoom + 0.5))}
                aria-label="Perbesar"
              >
                <ZoomIn size={19} />
              </button>
            </div>
            {tab !== "edited" ? (
              <button
                className={`button ${selectedSet.has(previewFile.fileId) ? "primary" : ""}`}
                disabled={!canEdit}
                onClick={() => toggle(previewFile.fileId)}
              >
                <Check size={18} />
                {selectedSet.has(previewFile.fileId)
                  ? "Sudah dipilih"
                  : "Pilih foto ini"}
              </button>
            ) : (
              <a
                className="button primary"
                href={originalDownloadUrl(previewFile)}
                target="_blank"
                rel="noreferrer"
              >
                Unduh file asli
              </a>
            )}
          </div>
          {tab !== "edited" && (
            <>
              <div className="preview-review">
                {reviewControls(previewFile)}
              </div>
              <form
                className="comment-form"
                onSubmit={async (event) => {
                  event.preventDefault();
                  setCommentBusy(true);
                  try {
                    await firebaseService.updatePhotoComment(
                      session.id,
                      previewFile.fileId,
                      comment,
                    );
                    toast.success("Catatan disimpan.");
                  } catch {
                    toast.error("Catatan gagal disimpan.");
                  } finally {
                    setCommentBusy(false);
                  }
                }}
              >
                <label htmlFor="photo-comment">Catatan untuk editor</label>
                <div className="button-row">
                  <input
                    id="photo-comment"
                    disabled={!canEdit}
                    maxLength={2000}
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder="Contoh: mohon cerahkan wajah…"
                  />
                  <button className="button" disabled={commentBusy || !canEdit}>
                    {commentBusy ? "Menyimpan…" : "Simpan catatan"}
                  </button>
                </div>
              </form>
            </>
          )}
        </Modal>
      )}
      {comparing && (
        <Modal title="Bandingkan dua foto" onClose={closeCompare} wide>
          <p className="helper">
            Periksa ekspresi dan detail. Di layar kecil, foto ditampilkan
            berurutan.
          </p>
          <div className="compare-grid">
            {compare
              .map((id) =>
                session.drive_files.find((file) => file.fileId === id),
              )
              .filter((file): file is DriveFile => !!file)
              .map((file) => (
                <section key={file.fileId}>
                  <img
                    src={getDriveImageUrl(file.fileId, 1600)}
                    alt={file.name}
                    referrerPolicy="no-referrer"
                  />
                  <h3>{file.name}</h3>
                  {reviewControls(file)}
                  <button
                    className={`button ${selectedSet.has(file.fileId) ? "primary" : ""}`}
                    disabled={!canEdit}
                    onClick={() => toggle(file.fileId)}
                  >
                    <Check size={18} />
                    {selectedSet.has(file.fileId)
                      ? "Sudah dipilih"
                      : "Pilih foto"}
                  </button>
                </section>
              ))}
          </div>
        </Modal>
      )}
      {dialog === "help" && (
        <Modal title="Panduan singkat" onClose={closeDialog}>
          <button
            className="button"
            disabled={notifications.permission === "granted"}
            onClick={notifications.request}
          >
            {notifications.permission === "granted"
              ? "Notifikasi sudah aktif"
              : "Aktifkan notifikasi pesan"}
          </button>
          <ol className="help-list">
            <li>
              <strong>Lihat dan pilih.</strong> Klik foto untuk memperbesar,
              lalu centang foto yang ingin diedit.
            </li>
            <li>
              <strong>Tenang, draf disimpan.</strong> Perubahan tersimpan di
              perangkat dan disinkronkan saat online. Periksa indikator di
              bagian bawah.
            </li>
            <li>
              <strong>Tinjau sebelum kirim.</strong> Buka Pilihan saya. Setelah
              dikirim, studio perlu membuka revisi jika Anda ingin menggantinya.
            </li>
            <li>
              <strong>Butuh bantuan memilih?</strong> Buka Alat seleksi untuk
              rating, lewati, perbandingan, dan analisis preview.
            </li>
          </ol>
          <button
            className="button primary full"
            onClick={() => {
              dismissTour();
              closeDialog();
            }}
          >
            Mengerti, mulai memilih
          </button>
        </Modal>
      )}
      {dialog === "submit" && (
        <Modal title="Kirim pilihan ke studio?" onClose={closeDialog}>
          <div className="stack">
            <div className="confirmation-count">
              <CheckCircle2 size={30} />
              <strong>{draft.selected.length} foto</strong>
              <span>akan masuk daftar edit</span>
            </div>
            <p>
              Setelah dikirim, pilihan dikunci. Jika ingin mengganti foto, minta
              studio membuka revisi melalui chat.
            </p>
            <div className="button-row end">
              <button className="button" disabled={busy} onClick={closeDialog}>
                Tinjau lagi
              </button>
              <button
                className="button primary"
                disabled={busy || selection.syncing}
                onClick={() =>
                  act(async () => {
                    await selection.submit();
                    closeDialog();
                    toast.success("Pilihan berhasil dikirim ke studio.");
                  })
                }
              >
                {busy ? "Mengirim…" : "Ya, kirim pilihan"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "clear" && (
        <Modal title="Kosongkan pilihan?" onClose={closeDialog}>
          <div className="stack">
            <p>
              {draft.selected.length} foto akan dikeluarkan dari draf pilihan.
              File foto tetap tersedia. Anda dapat mengurungkan perubahan ini.
            </p>
            <div className="button-row end">
              <button className="button" onClick={closeDialog}>
                Batal
              </button>
              <button
                className="button danger"
                onClick={() => {
                  selection.change((value) => ({ ...value, selected: [] }));
                  closeDialog();
                }}
              >
                Kosongkan pilihan
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "exit" && (
        <Modal title="Keluar dari galeri?" onClose={closeDialog}>
          <div className="stack">
            <p>
              Draf tetap tersimpan di perangkat ini. Masukkan kembali kode{" "}
              {session.access_code} untuk melanjutkan.{" "}
              {selection.dirty
                ? "Ada perubahan yang belum tersinkron ke studio."
                : ""}
            </p>
            <div className="button-row end">
              <button className="button" onClick={closeDialog}>
                Tetap di galeri
              </button>
              <button className="button primary" onClick={onExit}>
                Keluar galeri
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "chat" && (
        <Modal title="Percakapan dengan studio" onClose={closeDialog}>
          <SessionChat session={session} role="client" />
        </Modal>
      )}
      {dialog === "download" && (
        <DownloadPackage
          files={session.edited_files || []}
          folderId={session.edited_folder_id || ""}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}
