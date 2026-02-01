import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, X, Download, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Search, Trash2, Edit3, Save, Undo2, Redo2, HelpCircle, Bell, ArrowLeft, ArrowUpDown, Check } from 'lucide-react';
import { showToast } from '../utils/toast';
import { showNotification, isNotificationSupported, getNotificationPermission, requestNotificationPermission } from '../utils/notifications';
import { firebaseService } from '../services/firebase';
import { driveService } from '../services/driveService';
import { getDriveImageUrl, DRIVE_IMAGE_SIZES, cleanupObjectUrls } from '../utils/imageLoader';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import LazyImage from './LazyImage';
import SkeletonGrid from './SkeletonGrid';
import { DriveFile, PhotoSession, SessionStatus, ChatMessage } from '../types/index';
import FloatingChatPro from './FloatingChatPro';

interface ClientGalleryProps {
  session: PhotoSession;
  onExit: () => void;
}

const ClientGallery: React.FC<ClientGalleryProps> = ({ session: initialSession, onExit }) => {
  const [session, setSession] = useState<PhotoSession>(initialSession);
  const [activeTab, setActiveTab] = useState<'original' | 'selected' | 'retouched'>('original');
  const [selected, setSelected] = useState<string[]>(initialSession.selected_files || []);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imgOpacity, setImgOpacity] = useState(1);
  const [imgScale, setImgScale] = useState(1);
  const [commentInput, setCommentInput] = useState('');
  const [isSavingComment, setIsSavingComment] = useState(false);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map());
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [displayFiles, setDisplayFiles] = useState<DriveFile[]>([]);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [retouchedFiles, setRetouchedFiles] = useState<DriveFile[]>([]);
  const [retouchedLoading, setRetouchedLoading] = useState(false);
  const [isEditingSelection, setIsEditingSelection] = useState(false);
  const [tempSelected, setTempSelected] = useState<string[]>([]);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'name' | 'date' | 'size'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [isDownloadingBatch, setIsDownloadingBatch] = useState(false);
  const [showPreviewControls, setShowPreviewControls] = useState(true);
  
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const previewModalRef = useRef<HTMLDivElement>(null);
  const mainContentRef = useRef<HTMLDivElement>(null);
  const lastNotifiedMessageTs = useRef<number>(
    (initialSession.messages || [])
      .filter(m => m.sender === 'admin')
      .reduce((max, m) => Math.max(max, typeof m.timestamp === 'number' ? m.timestamp : 0), 0)
  );
  const isEditingSelectionRef = useRef(isEditingSelection);
  const isChatOpenRef = useRef(isChatOpen);

  // Sync ref with state
  useEffect(() => {
    isEditingSelectionRef.current = isEditingSelection;
    isChatOpenRef.current = isChatOpen;
  }, [isEditingSelection, isChatOpen]);

  const selectionHistoryRef = useRef<string[][]>([]);
  const selectionHistoryIndexRef = useRef<number>(-1);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const submitConfirmUntilRef = useRef<number>(0);

  // UI/UX Improvements - Professional Design System
  const DESIGN_TOKENS = useMemo(() => ({
    colors: {
      primary: '#111827', // Deep charcoal
      primaryDark: '#0c111a',
      accent: '#3b82f6', // Professional blue
      accentHover: '#2563eb',
      success: '#10b981',
      warning: '#f59e0b',
      danger: '#ef4444',
      background: '#ffffff',
      surface: '#f9fafb',
      border: '#e5e7eb',
      textPrimary: '#111827',
      textSecondary: '#6b7280',
      textTertiary: '#9ca3af',
      white: '#ffffff',
    },
    spacing: {
      xs: '0.25rem',
      sm: '0.5rem',
      md: '0.75rem',
      lg: '1rem',
      xl: '1.5rem',
      '2xl': '2rem',
    },
    borderRadius: {
      sm: '0.375rem',
      md: '0.5rem',
      lg: '0.75rem',
      xl: '1rem',
      '2xl': '1.5rem',
      full: '9999px',
    },
    shadows: {
      sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
      md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
      lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
      xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
    },
    transitions: {
      default: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
      fast: 'all 0.15s cubic-bezier(0.4, 0, 0.2, 1)',
      smooth: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    },
  }), []);
  
  const settings = firebaseService.getSettings();
  
  const ITEMS_PER_PAGE = activeTab === 'retouched' ? 40 : 24;

  const isPreviewOpen = previewIndex !== null;

  const getCommentKey = useCallback((filename: string) => {
    return filename.replace(/\./g, '_');
  }, []);

  const getExistingComment = useCallback((filename: string) => {
    const key = getCommentKey(filename);
    const value = (session as any)?.comments?.[key];
    return typeof value === 'string' ? value : '';
  }, [getCommentKey, session]);

  // Check if client can edit selection (only when session is not confirmed)
  const canEditSelection = session.status !== 'confirmed' && session.status !== 'completed' && session.status !== 'editing';

  const canUndo = historyVersion >= 0 && selectionHistoryIndexRef.current > 0;
  const canRedo =
    historyVersion >= 0 &&
    selectionHistoryIndexRef.current >= 0 &&
    selectionHistoryIndexRef.current < selectionHistoryRef.current.length - 1;

  const resetSelectionHistory = useCallback((snapshot: string[]) => {
    selectionHistoryRef.current = [snapshot];
    selectionHistoryIndexRef.current = 0;
    setHistoryVersion(v => v + 1);
  }, []);

  const pushSelectionSnapshot = useCallback((snapshot: string[]) => {
    const snaps = selectionHistoryRef.current;
    const idx = selectionHistoryIndexRef.current;

    // Drop redo branch if user makes a new change
    let nextSnaps = idx >= 0 ? snaps.slice(0, idx + 1) : [];
    nextSnaps.push(snapshot);

    // Keep last 5 snapshots
    if (nextSnaps.length > 5) {
      nextSnaps = nextSnaps.slice(nextSnaps.length - 5);
    }

    selectionHistoryRef.current = nextSnaps;
    selectionHistoryIndexRef.current = nextSnaps.length - 1;
    setHistoryVersion(v => v + 1);
  }, []);

  const undoSelection = useCallback(() => {
    if (!canEditSelection) return;
    if (!canUndo) return;

    selectionHistoryIndexRef.current = Math.max(0, selectionHistoryIndexRef.current - 1);
    const snap = selectionHistoryRef.current[selectionHistoryIndexRef.current] || [];
    setSelected(snap);
    setHistoryVersion(v => v + 1);
  }, [canEditSelection, canUndo]);

  const redoSelection = useCallback(() => {
    if (!canEditSelection) return;
    if (!canRedo) return;

    selectionHistoryIndexRef.current = Math.min(
      selectionHistoryRef.current.length - 1,
      selectionHistoryIndexRef.current + 1
    );
    const snap = selectionHistoryRef.current[selectionHistoryIndexRef.current] || [];
    setSelected(snap);
    setHistoryVersion(v => v + 1);
  }, [canEditSelection, canRedo]);

  const getSessionStatusUi = useCallback(() => {
    if (!canEditSelection) {
      return { label: 'Terkunci oleh admin', className: 'bg-stone-200 text-stone-700' };
    }

    if (session.status === 'submitted') {
      return { label: 'Sudah dikirim', className: 'bg-blue-100 text-blue-700' };
    }

    return { label: 'Bisa diubah', className: 'bg-green-100 text-green-700' };
  }, [canEditSelection, session.status]);

  const isLimitReached = selected.length >= session.max_selection;

  // Load retouched files if edited folder exists
  const loadRetouchedFiles = useCallback(async () => {
    if (!session.edited_folder_id || !settings.google_api_key) {
      setRetouchedFiles([]);
      setRetouchedLoading(false);
      return;
    }

    try {
      setRetouchedLoading(true);
      console.log('🔄 Loading retouched files...');
      
      const { driveService } = await import('../services/driveService');
      const files = await driveService.fetchFolderContents(
        session.edited_folder_id, 
        settings.google_api_key
      );
      
      console.log(`✅ Loaded ${files.length} retouched files`);
      setRetouchedFiles(files);
      setRetouchedLoading(false);
    } catch (error) {
      console.error('❌ Failed to load retouched files:', error);
      setRetouchedFiles([]);
      setRetouchedLoading(false);
    }
  }, [session.edited_folder_id, settings.google_api_key]);

  // Load retouched files when session has edited folder
  useEffect(() => {
    if (session.edited_folder_id) {
      loadRetouchedFiles();
    }
  }, [session.edited_folder_id, loadRetouchedFiles]);

  // Load retouched files when session status changes to 'edited' or 'completed'
  useEffect(() => {
    if (session.status === 'edited' || session.status === 'completed') {
      loadRetouchedFiles();
    }
  }, [session.status, loadRetouchedFiles]);

  // Load real Google Drive files
  const loadDriveFiles = useCallback(async () => {
    if (!session.drive_folder_id || !settings.google_api_key) {
      console.error('Missing drive folder ID or API key');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      console.log('🔄 Loading Google Drive files...');
      
      const { driveService } = await import('../services/driveService');
      const files = await driveService.fetchFolderContents(
        session.drive_folder_id, 
        settings.google_api_key
      );
      
      console.log(`✅ Loaded ${files.length} files from Google Drive`);
      setDisplayFiles(files);
      setLoading(false);
    } catch (error) {
      console.error('❌ Failed to load Google Drive files:', error);
      showToast('Failed to load images from Google Drive');
      setLoading(false);
    }
  }, [session.drive_folder_id, settings.google_api_key]);

  // Load files on component mount
  useEffect(() => {
    loadDriveFiles();
  }, [loadDriveFiles]);

  const pullToRefresh = usePullToRefresh({
    enabled: !isPreviewOpen,
    onRefresh: async () => {
      await loadDriveFiles();
      await loadRetouchedFiles();
      showToast('Gallery refreshed');
    },
  });

  useEffect(() => {
    const el = mainContentRef.current;
    if (!el) return;
    const cleanup = pullToRefresh.bindEvents(el);
    return cleanup;
  }, [pullToRefresh]);

  // Real-time session updates (live selection/status/messages)
  useEffect(() => {
    if (!session.id) return;

    const unsubscribe = firebaseService.subscribeToSession(session.id, (updated) => {
      setSession(updated);

      // Keep selection in sync only when not editing locally
      if (!isEditingSelectionRef.current) {
        const incoming = updated.selected_files || [];
        setSelected(incoming);
        resetSelectionHistory(incoming);
      }

      // Notify client when admin sends a new message.
      // If chat widget is closed/minimized, always notify via Notification API (fallback to toast).
      const messages = updated.messages || [];
      const latestAdmin = [...messages]
        .filter(m => m.sender === 'admin')
        .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
        .at(-1);

      if (
        latestAdmin &&
        typeof latestAdmin.timestamp === 'number' &&
        latestAdmin.timestamp > lastNotifiedMessageTs.current
      ) {
        lastNotifiedMessageTs.current = latestAdmin.timestamp;
        if (!isChatOpenRef.current) {
          showNotification('Pesan baru dari Admin', {
            body: latestAdmin.text,
            tag: `admin-msg-${updated.id}`,
          });
        }
      }
    });

    return () => {
      try {
        unsubscribe?.();
      } catch (e) {
        // noop
      }
    };
  }, [session.id]);

  // Initialize undo/redo history once
  useEffect(() => {
    if (selectionHistoryIndexRef.current === -1) {
      resetSelectionHistory(selected);
    }
  }, [resetSelectionHistory, selected]);

  const enableNotifications = useCallback(async () => {
    if (!isNotificationSupported()) {
      showToast('Notifications not supported on this device');
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      showToast('Notifications enabled');
    } else {
      showToast('Notifications permission denied');
    }
  }, []);

  // FAST image loading - direct CDN URLs (PATCHED)
  const loadImageWithFallback = useCallback((
    file: DriveFile,
    size: keyof typeof DRIVE_IMAGE_SIZES = 'thumbnail'
  ): string => {
    const fileId = file.fileId;

    // Simple cache check
    if (imageUrls.has(fileId)) {
      return imageUrls.get(fileId)!;
    }

    // Generate CDN URL directly - no API downloads, no blob, no fetch
    const targetUrl = getDriveImageUrl(fileId, DRIVE_IMAGE_SIZES[size]);
    
    // Cache for next time
    setImageUrls(prev => new Map(prev.set(fileId, targetUrl)));
    return targetUrl;
  }, [imageUrls]);

  // Simple cleanup
  useEffect(() => {
    return () => {
      const urlsToCleanup = Array.from(imageUrls.values())
        .filter((url): url is string => typeof url === 'string')
        .filter(url => url.startsWith('blob:'));
      cleanupObjectUrls(urlsToCleanup);
    };
  }, [imageUrls]);

  // Handle image load success
  const handleImageLoad = useCallback((fileId: string) => {
    setLoadedImages(prev => new Set(prev.add(fileId)));
  }, []);

  // Handle image load error
  const handleImageError = useCallback((fileId: string) => {
    setFailedImages(prev => new Set(prev.add(fileId)));
  }, []);

  // Toggle image selection with edit permissions
  const toggleSelection = useCallback((fileId: string) => {
    if (!canEditSelection) {
      showToast('Selection cannot be modified after admin confirmation');
      return;
    }

    const newSelected = new Set(selected);
    if (newSelected.has(fileId)) {
      newSelected.delete(fileId);
    } else {
      if (newSelected.size < session.max_selection) {
        newSelected.add(fileId);
      } else {
        showToast(`Batas maksimal ${session.max_selection} foto sudah tercapai. Hapus pilihan dulu jika ingin memilih yang lain.`);
      }
    }

    const next = Array.from(newSelected);
    setSelected(next);
    pushSelectionSnapshot(next);
  }, [canEditSelection, selected, session.max_selection, showToast, pushSelectionSnapshot]);

  const unselectAll = useCallback(() => {
    if (!canEditSelection) {
      showToast('Selection cannot be modified after admin confirmation');
      return;
    }
    if (selected.length === 0) return;
    setSelected([]);
    pushSelectionSnapshot([]);
    showToast('Semua pilihan sudah dihapus');
  }, [canEditSelection, selected.length, pushSelectionSnapshot]);

  // Start editing selection
  const startEditingSelection = useCallback(() => {
    if (!canEditSelection) {
      showToast('Selection cannot be modified after admin confirmation');
      return;
    }
    setTempSelected([...selected]);
    setIsEditingSelection(true);
    showToast('You can now modify your selection');
  }, [canEditSelection, selected, showToast]);

  // Cancel editing selection
  const cancelEditingSelection = useCallback(() => {
    setSelected([...tempSelected]);
    setIsEditingSelection(false);
    setTempSelected([]);
    showToast('Selection changes cancelled');
  }, [tempSelected]);

  // Save selection changes
  const saveSelectionChanges = useCallback(async () => {
    try {
      setIsSubmitting(true);
      
      // Update session with new selection using Firebase service
      await firebaseService.updateSessionSelection(session.id, selected);
      
      // Update local state
      const updatedSession = {
        ...session,
        selected_files: selected,
        status: 'submitted' as SessionStatus
      };
      setSession(updatedSession);
      
      setIsEditingSelection(false);
      setTempSelected([]);
      setIsSubmitting(false);
      showToast('Selection saved successfully');
    } catch (error) {
      console.error('Failed to save selection:', error);
      showToast('Failed to save selection');
      setIsSubmitting(false);
    }
  }, [session, selected, firebaseService]);

  const submitSelection = useCallback(async () => {
    if (!canEditSelection) {
      showToast('Selection cannot be modified after admin confirmation');
      return;
    }

    if (selected.length === 0) {
      showToast('Pilih minimal 1 foto terlebih dahulu');
      return;
    }

    const now = Date.now();
    if (submitConfirmUntilRef.current < now) {
      submitConfirmUntilRef.current = now + 4000;
      showToast(`Tap Kirim lagi untuk konfirmasi (${selected.length} foto)`);
      return;
    }

    await saveSelectionChanges();
  }, [canEditSelection, selected.length, saveSelectionChanges]);

  const renderHelpModal = () => {
    if (!isHelpOpen) return null;

    return (
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setIsHelpOpen(false)}>
        <div className="bg-white rounded-2xl shadow-xl border border-stone-200 max-w-lg w-full p-5" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-stone-900">Cara memilih foto</h2>
              <p className="text-sm text-stone-600 mt-1">Panduan cepat untuk yang baru pertama kali.</p>
            </div>
            <button
              onClick={() => setIsHelpOpen(false)}
              className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center"
              type="button"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="mt-4 space-y-3 text-sm text-stone-700">
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
              <p className="font-medium text-stone-900">1) Pilih foto</p>
              <p className="mt-1">Di tab <span className="font-medium">Original</span>, tap tombol bulat di pojok foto untuk memilih.</p>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
              <p className="font-medium text-stone-900">2) Cek hasil pilihan</p>
              <p className="mt-1">Buka tab <span className="font-medium">Selected</span> untuk melihat daftar foto yang sudah dipilih.</p>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
              <p className="font-medium text-stone-900">3) Kirim ke admin</p>
              <p className="mt-1">Tekan tombol <span className="font-medium">Kirim Pilihan</span>. Setelah admin konfirmasi, pilihan akan terkunci.</p>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
              <p className="font-medium text-stone-900">Tips</p>
              <p className="mt-1">Tap foto untuk preview. Swipe kiri/kanan untuk next/prev. Pull-to-refresh untuk reload.</p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              onClick={() => setIsHelpOpen(false)}
              className="px-4 py-2 bg-stone-900 hover:bg-black text-white rounded-xl text-sm font-medium transition-colors"
              type="button"
            >
              Mengerti
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Open preview modal
  const openPreview = useCallback((index: number) => {
    setPreviewIndex(index);
    setPreviewScale(1);
    setPreviewLoading(true);
    setShowPreviewControls(true);
  }, []);

  // Close preview modal
  const closePreview = useCallback(() => {
    setPreviewIndex(null);
    setPreviewScale(1);
    setPreviewLoading(false);
    setCommentInput('');
    setShowPreviewControls(true);
  }, []);

  useEffect(() => {
    if (!isChatOpen) return;
    if (!session.id) return;
    const msgs = session.messages || [];
    if (msgs.length === 0) return;
    firebaseService.markMessagesAsRead(session.id, 'client', msgs);
  }, [isChatOpen, session.id, session.messages]);

  const unreadAdminCount = useMemo(() => {
    const msgs = session.messages || [];
    return msgs.filter(m => m.sender === 'admin' && !m.read).length;
  }, [session.messages]);

  // Get files based on active tab
  const getFilesForTab = useCallback(() => {
    switch (activeTab) {
      case 'original':
        return displayFiles;
      case 'selected':
        // Filter to show only selected photos, not all photos
        const selectedFiles = displayFiles.filter(file => selected.includes(file.fileId));
        // Sort by the order they were selected (maintain original order)
        return selectedFiles.sort((a, b) => {
          const aIndex = selected.indexOf(a.fileId);
          const bIndex = selected.indexOf(b.fileId);
          return aIndex - bIndex;
        });
      case 'retouched':
        return retouchedFiles;
      default:
        return displayFiles;
    }
  }, [activeTab, displayFiles, selected, retouchedFiles]);

  // Get current files for pagination
  const baseFiles = getFilesForTab();
  const q = searchQuery.trim().toLowerCase();
  
  const filteredFiles = useMemo(() => {
    return q
      ? baseFiles.filter(f => (f.name || '').toLowerCase().includes(q))
      : baseFiles;
  }, [baseFiles, q]);

  const currentFiles = useMemo(() => {
    return [...filteredFiles].sort((a, b) => {
      let comparison = 0;
      
      switch (sortMode) {
        case 'name':
          comparison = (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' });
          break;
        case 'date':
          const dateA = a.createdTime || 0;
          const dateB = b.createdTime || 0;
          comparison = dateA - dateB;
          break;
        case 'size':
          comparison = (a.size || 0) - (b.size || 0);
          break;
      }
      
      return sortOrder === 'asc' ? comparison : -comparison;
    });
  }, [filteredFiles, sortMode, sortOrder]);

  useEffect(() => {
    if (!isPreviewOpen) return;
    if (previewIndex === null) return;
    const f = currentFiles[previewIndex];
    if (f?.name) {
      setCommentInput(getExistingComment(f.name));
    } else {
      setCommentInput('');
    }
  }, [currentFiles, getExistingComment, isPreviewOpen, previewIndex]);

  const saveCurrentPhotoComment = useCallback(async () => {
    if (!session.id) return;
    if (previewIndex === null) return;
    const file = currentFiles[previewIndex];
    if (!file?.name) return;
    if (isSavingComment) return;

    setIsSavingComment(true);
    try {
      await firebaseService.updatePhotoComment(session.id, file.name, commentInput);
      showToast('Comment saved');
    } catch (e: any) {
      showToast(e?.message || 'Failed to save comment');
    } finally {
      setIsSavingComment(false);
    }
  }, [commentInput, currentFiles, isSavingComment, previewIndex, session.id]);

  const currentTotalPages = Math.ceil(currentFiles.length / ITEMS_PER_PAGE);
  const currentStartIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentEndIndex = currentStartIndex + ITEMS_PER_PAGE;
  const currentVisibleFiles = currentFiles.slice(currentStartIndex, currentEndIndex);

  const goToCurrentPage = useCallback((page: number) => {
    if (page >= 1 && page <= currentTotalPages) {
      setCurrentPage(page);
      // Force scroll to top immediately (instant is better for pagination than smooth)
      if (mainContentRef.current) {
        mainContentRef.current.scrollTop = 0;
      }
      // Double check after render to ensure it stays at top
      requestAnimationFrame(() => {
        if (mainContentRef.current) {
          mainContentRef.current.scrollTop = 0;
        }
      });
    }
  }, [currentTotalPages]);

  // Reset page when tab changes
  useEffect(() => {
    setCurrentPage(1);
    if (mainContentRef.current) {
      mainContentRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Reset page when search changes
  useEffect(() => {
    setCurrentPage(1);
    if (mainContentRef.current) {
      mainContentRef.current.scrollTop = 0;
    }
  }, [searchQuery]);

  // Smooth skeleton transitions on tab/page changes
  useEffect(() => {
    setIsLoadingPage(true);
    const t = window.setTimeout(() => setIsLoadingPage(false), 180);
    return () => window.clearTimeout(t);
  }, [activeTab, currentPage]);

  // Navigate preview
  const navigatePreview = useCallback((direction: 'next' | 'prev') => {
    if (previewIndex === null) return;

    const newIndex = direction === 'next'
      ? (previewIndex + 1) % currentFiles.length
      : (previewIndex - 1 + currentFiles.length) % currentFiles.length;

    setPreviewIndex(newIndex);
    setPreviewScale(1);
    setPreviewLoading(true);
  }, [previewIndex, currentFiles.length]);

  // Touch gestures for mobile
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStartX.current || touchStartY.current === null || !isPreviewOpen) return;
    
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const diff = touchStartX.current - touchEndX;
    const diffY = touchEndY - touchStartY.current;
    
    // Swipe down to close (mobile)
    if (diffY > 90 && Math.abs(diff) < 60) {
      closePreview();
      touchStartX.current = null;
      touchStartY.current = null;
      return;
    }

    // Horizontal swipe to navigate
    if (Math.abs(diff) > 50 && Math.abs(diffY) < 80) {
      if (diff > 0) {
        navigatePreview('next');
      } else {
        navigatePreview('prev');
      }
    }
    
    touchStartX.current = null;
    touchStartY.current = null;
  }, [isPreviewOpen, closePreview, navigatePreview]);

  // Download image
  const downloadImage = useCallback(async (file: DriveFile) => {
    try {
      showToast(`Menyiapkan download ${file.name}...`);
      
      // Strategy 1: Google Drive "export=download" link (Most reliable)
      // We use this directly because fetch/blob often fails with CORS on Drive images
      const downloadUrl = `https://drive.google.com/uc?export=download&id=${file.fileId}`;
      
      // Create temporary link
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.target = '_blank'; // Open in new tab to ensure download starts
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

    } catch (error) {
      console.error('Download failed:', error);
      showToast('Gagal download. Silakan coba lagi.');
    }
  }, []);

  const handleBatchDownload = useCallback(async () => {
    const filesToDownload = currentFiles;
    if (filesToDownload.length === 0) return;
    
    if (!confirm(`Download ${filesToDownload.length} images? This will open multiple download windows.`)) return;

    setIsDownloadingBatch(true);
    showToast(`Starting download of ${filesToDownload.length} files...`);
    
    try {
      for (let i = 0; i < filesToDownload.length; i++) {
        const file = filesToDownload[i];
        await downloadImage(file);
        // Delay to prevent browser throttling
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      showToast('All downloads initiated');
    } catch (error) {
      console.error('Batch download error:', error);
      showToast('Error during batch download');
    } finally {
      setIsDownloadingBatch(false);
    }
  }, [currentFiles, downloadImage]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPreviewOpen) return;
      
      switch(e.key) {
        case 'ArrowLeft':
          navigatePreview('prev');
          break;
        case 'ArrowRight':
          navigatePreview('next');
          break;
        case 'Escape':
          closePreview();
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPreviewOpen, navigatePreview, closePreview]);

  // Render specialized Retouched Tab - Standalone & Read-only
  const renderRetouchedTab = () => (
     <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
       <div className="flex flex-col md:flex-row items-center justify-between mb-6 md:mb-8 bg-white p-4 md:p-6 rounded-[2rem] md:rounded-[2.5rem] border border-stone-100 shadow-sm gap-4">
         <div className="text-center md:text-left">
           <div className="flex items-center gap-3 justify-center md:justify-start">
              <h2 className="text-xl md:text-2xl font-black text-stone-900 tracking-tight">HASIL FINAL</h2>
              <span className="px-3 py-1 bg-stone-100 text-stone-600 text-[10px] font-bold uppercase tracking-widest rounded-full">
                Final Product
              </span>
           </div>
           <p className="text-stone-500 mt-1 text-sm font-medium">
             File ini adalah hasil final produksi dan tidak dapat diubah lagi.
           </p>
         </div>
         <button 
           onClick={handleBatchDownload}
           disabled={isDownloadingBatch}
           className="w-full md:w-auto flex items-center justify-center gap-2 px-6 md:px-8 py-3 md:py-4 bg-stone-900 text-white rounded-2xl hover:bg-black transition-all shadow-lg hover:shadow-xl active:scale-95 group disabled:opacity-70 disabled:cursor-not-allowed"
         >
           {isDownloadingBatch ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
           ) : (
              <Download className="w-5 h-5 group-hover:scale-110 transition-transform" />
           )}
           <span className="font-bold text-xs uppercase tracking-widest">
             {isDownloadingBatch ? 'Downloading...' : `Download All (${currentFiles.length})`}
           </span>
         </button>
       </div>

       <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-6">
         {currentVisibleFiles.map((file, index) => {
           const imageUrl = loadImageWithFallback(file, 'preview');
           const actualIndex = currentStartIndex + index;
           
           return (
             <div key={file.fileId} className="group relative bg-white rounded-2xl md:rounded-[2rem] p-2 md:p-3 shadow-sm border border-stone-100 hover:shadow-md transition-all">
                <div 
                  className="aspect-[4/5] rounded-xl md:rounded-[1.5rem] overflow-hidden bg-stone-100 relative cursor-pointer"
                  onClick={() => openPreview(actualIndex)}
                >
                  <LazyImage
                    src={imageUrl}
                    alt=""
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
                  
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadImage(file);
                    }}
                    className="absolute bottom-4 right-4 w-12 h-12 bg-white text-stone-900 rounded-full shadow-lg flex items-center justify-center opacity-0 translate-y-4 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300 hover:bg-stone-900 hover:text-white"
                    title="Download to Device"
                  >
                    <Download className="w-5 h-5" />
                  </button>
                </div>
                
                <div className="px-2 py-4 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-stone-900 text-sm truncate max-w-[180px]">{file.name}</p>
                    <p className="text-[10px] text-stone-400 font-bold uppercase tracking-widest mt-0.5">
                       {(file.size ? (file.size / 1024 / 1024).toFixed(1) : '?')} MB
                    </p>
                  </div>
                  <button
                    onClick={() => openPreview(actualIndex)}
                    className="text-stone-400 hover:text-stone-900 transition-colors p-2"
                  >
                     <ZoomIn className="w-5 h-5" />
                  </button>
                </div>
             </div>
           );
         })}
       </div>
     </div>
  );

  // FAST rendering - optimized for performance
  const renderContent = () => {
    const isLoading = activeTab === 'retouched' ? retouchedLoading : loading;

    if (isLoading || isLoadingPage || retouchedLoading) {
      return (
        <SkeletonGrid
          count={24}
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 md:gap-6"
          itemClassName="aspect-[4/5] rounded-2xl md:rounded-[2rem] overflow-hidden bg-stone-100"
        />
      );
    }

    if (currentFiles.length === 0 && baseFiles.length > 0 && searchQuery.trim().length > 0) {
      return (
        <div className="text-center py-20">
          <h2 className="text-2xl font-bold text-stone-900 mb-3">Tidak ada hasil</h2>
          <p className="text-stone-600 mb-6">Coba kata kunci lain atau hapus pencarian.</p>
          <button
            onClick={() => setSearchQuery('')}
            className="px-4 py-2 bg-stone-900 text-white rounded-lg hover:bg-stone-800 transition-colors"
            type="button"
          >
            Clear Search
          </button>
        </div>
      );
    }

    if (currentFiles.length === 0) {
      let emptyMessage = 'No images found';
      let emptyDescription = '';
      
      if (activeTab === 'selected') {
        emptyMessage = 'No selected photos';
        emptyDescription = 'Select photos from the original tab to see them here';
      } else if (activeTab === 'retouched') {
        emptyMessage = 'No retouched photos yet';
        emptyDescription = 'Retouched photos will appear here when admin uploads them';
      } else {
        emptyDescription = session.drive_folder_id 
          ? 'No images found in the Google Drive folder' 
          : 'No Google Drive folder configured';
      }
      
      return (
        <div className="text-center py-20">
          <h2 className="text-2xl font-bold text-stone-900 mb-4">{emptyMessage}</h2>
          <p className="text-stone-600 mb-4">{emptyDescription}</p>
          {activeTab === 'original' && session.drive_folder_id && (
            <button 
              onClick={loadDriveFiles}
              className="px-4 py-2 bg-stone-900 text-white rounded-lg hover:bg-stone-800 transition-colors"
            >
              Reload Images
            </button>
          )}
        </div>
      );
    }

    return (
      <>
        {/* Image Grid */}
        {activeTab === 'retouched' ? renderRetouchedTab() : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 md:gap-6 lg:gap-8">
          {currentVisibleFiles.map((file, index) => {
            const imageUrl = loadImageWithFallback(file, 'thumbnail');
            const isLoaded = loadedImages.has(file.fileId);
            const hasFailed = failedImages.has(file.fileId);
            const isSelected = selected.includes(file.fileId);
            const actualIndex = currentStartIndex + index;
            
            return (
              <div key={file.fileId} className="group relative">
                <div className={`aspect-[4/5] bg-stone-50 rounded-2xl md:rounded-[2rem] overflow-hidden transition-all duration-500 relative border border-stone-100 soft-shadow hover:scale-[1.02] ${isSelected ? 'ring-offset-2 md:ring-offset-4 ring-2 ring-stone-900' : ''}`}>
                  {/* Loading shimmer */}
                  {!isLoaded && !hasFailed && (
                    <div className="absolute inset-0 loading-shimmer"></div>
                  )}
                  
                  {/* Error state */}
                  {hasFailed && (
                    <div className="absolute inset-0 flex items-center justify-center bg-stone-200">
                      <div className="text-center p-4">
                        <div className="text-3xl mb-2">📷</div>
                        <p className="text-xs text-stone-600">Failed to load</p>
                      </div>
                    </div>
                  )}
                  
                  {/* Image - PATCHED: Direct CDN URL with performance attributes */}
                  <LazyImage
                    src={imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={() => handleImageLoad(file.fileId)}
                    onError={() => handleImageError(file.fileId)}
                    onClick={() => openPreview(actualIndex)}
                    className={`w-full h-full object-cover transition-all duration-500 cursor-pointer ${
                      isLoaded ? 'opacity-100' : 'opacity-0'
                    } group-hover:scale-[1.03]`}
                  />
                  
                  {/* Selection overlay - only show on original tab */}
                  {activeTab === 'original' && (
                    <div 
                      className={`absolute top-4 left-4 w-8 h-8 rounded-xl flex items-center justify-center border transition-all ${
                        isSelected
                          ? 'bg-stone-900 border-stone-900 text-white shadow-lg'
                          : 'bg-white/80 backdrop-blur-sm border-stone-200 text-transparent hover:border-stone-400 opacity-0 group-hover:opacity-100'
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelection(file.fileId);
                      }}
                    >
                      {isSelected && (
                        <div className="w-full h-full flex items-center justify-center">
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        </div>
                      )}
                    </div>
                  )}

                </div>
                
                {/* File info */}
                <div className="mt-3 px-2 flex items-center justify-between">
                  <span className="text-[9px] font-bold text-stone-400 uppercase tracking-widest truncate max-w-[140px]">
                    {file.name}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        )}

        {/* Pagination */}
        {currentTotalPages > 1 && (
          <div className="flex justify-center items-center gap-4 mt-10">
            <button
              onClick={() => goToCurrentPage(currentPage - 1)}
              disabled={currentPage === 1}
              className="px-5 py-3 bg-stone-50 hover:bg-stone-100 border border-stone-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-2xl transition-colors text-[10px] font-bold uppercase tracking-widest"
            >
              Previous
            </button>
            
            <div className="flex gap-2">
              {[...Array(currentTotalPages)].map((_, i) => {
                const page = i + 1;
                const isCurrent = page === currentPage;
                const isNearCurrent = Math.abs(page - currentPage) <= 2;
                
                if (!isNearCurrent && page !== 1 && page !== currentTotalPages) return null;
                
                if (page === 1 && currentPage > 3) {
                  return (
                    <React.Fragment key={page}>
                      <button
                        onClick={() => goToCurrentPage(page)}
                        className={`w-8 h-8 rounded-lg transition-colors ${
                          isCurrent ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'
                        }`}
                      >
                        {page}
                      </button>
                      <span className="px-2">...</span>
                    </React.Fragment>
                  );
                }
                
                if (page === currentTotalPages && currentPage < currentTotalPages - 2) {
                  return (
                    <React.Fragment key={page}>
                      <span className="px-2">...</span>
                      <button
                        onClick={() => goToCurrentPage(page)}
                        className={`w-8 h-8 rounded-lg transition-colors ${
                          isCurrent ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'
                        }`}
                      >
                        {page}
                      </button>
                    </React.Fragment>
                  );
                }
                
                return (
                  <button
                    key={page}
                    onClick={() => goToCurrentPage(page)}
                    className={`w-8 h-8 rounded-lg transition-colors ${
                      isCurrent ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'
                    }`}
                  >
                    {page}
                  </button>
                );
              })}
            </div>
            
            <button
              onClick={() => goToCurrentPage(currentPage + 1)}
              disabled={currentPage === currentTotalPages}
              className="px-5 py-3 bg-stone-50 hover:bg-stone-100 border border-stone-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-2xl transition-colors text-[10px] font-bold uppercase tracking-widest"
            >
              Next
            </button>
          </div>
        )}
      </>
    );
  };

  // Preview Modal
  const renderPreviewModal = () => {
    if (!isPreviewOpen || previewIndex === null) return null;
    
    const file = currentFiles[previewIndex];
    const previewUrl = getDriveImageUrl(file.fileId, DRIVE_IMAGE_SIZES.preview);

    return (
      <div
        ref={previewModalRef}
        className="fixed inset-0 z-50 bg-black/95 backdrop-blur-2xl flex items-center justify-center"
        onClick={(e) => {
          if (e.target === previewModalRef.current) {
            closePreview();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Main Content Area */}
        <div
          className="relative w-full h-full flex items-center justify-center overflow-hidden"
          onClick={() => setShowPreviewControls(!showPreviewControls)}
        >
          {previewLoading && (
            <div className="absolute inset-0 flex items-center justify-center z-0">
              <div className="w-12 h-12 border-4 border-white/20 border-t-white rounded-full animate-spin"></div>
            </div>
          )}

          <img
            src={previewUrl}
            alt=""
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setPreviewLoading(false)}
            onError={() => setPreviewLoading(false)}
            className={`max-w-full max-h-full object-contain transition-all duration-300 shadow-2xl ${
              previewLoading ? 'opacity-0' : 'opacity-100'
            }`}
            style={{ transform: `scale(${previewScale})` }}
          />

          {/* Controls Overlay Layer */}
          <div 
            className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
              showPreviewControls ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {/* Top Bar: Comment & Close */}
            <div className="absolute top-0 left-0 right-0 p-4 flex items-start justify-between gap-4 z-20">
              {/* Comment Panel */}
              <div 
                className="pointer-events-auto w-[420px] max-w-[calc(100vw-80px)] bg-black/40 backdrop-blur-md rounded-2xl p-3 border border-white/10 shadow-lg"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <p className="text-white text-[11px] font-bold uppercase tracking-widest flex items-center gap-2">
                    <Edit3 className="w-3 h-3" />
                    Catatan
                  </p>
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      saveCurrentPhotoComment();
                    }}
                    disabled={isSavingComment}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-[10px] font-bold shadow-lg"
                    type="button"
                  >
                    {isSavingComment ? 'Saving...' : 'Save'}
                  </button>
                </div>
                <input
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Tulis catatan..."
                  className="w-full bg-white/10 border border-white/10 text-white placeholder:text-white/60 px-3 py-2 rounded-xl text-sm outline-none focus:bg-white/20 transition-colors"
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    e.stopPropagation();
                    saveCurrentPhotoComment();
                  }}
                />
              </div>

              {/* Close Button */}
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  closePreview();
                }}
                type="button"
                className="pointer-events-auto w-10 h-10 md:w-12 md:h-12 bg-white/10 hover:bg-red-500/80 backdrop-blur-md rounded-full flex items-center justify-center text-white transition-all border border-white/10 shadow-lg hover:rotate-90"
                aria-label="Close"
              >
                <X className="w-5 h-5 md:w-6 md:h-6" />
              </button>
            </div>

            {/* Navigation Buttons (Desktop) */}
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                navigatePreview('prev');
              }}
              type="button"
              className="pointer-events-auto absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-full hidden md:flex items-center justify-center text-white transition-all border border-white/10 z-20 shadow-lg hover:-translate-x-1"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                navigatePreview('next');
              }}
              type="button"
              className="pointer-events-auto absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-full hidden md:flex items-center justify-center text-white transition-all border border-white/10 z-20 shadow-lg hover:translate-x-1"
            >
              <ChevronRight className="w-6 h-6" />
            </button>

            {/* Bottom Bar: Info & Controls */}
            <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent pt-12 z-20">
              <div className="flex flex-col md:flex-row items-end md:items-center justify-between gap-4">
                {/* File Info */}
                <div 
                  className="pointer-events-auto bg-white/10 backdrop-blur-md rounded-2xl px-4 py-3 text-white border border-white/10 max-w-full md:max-w-md w-full md:w-auto shadow-lg"
                  onClick={(e) => e.stopPropagation()}
                >
                  <p className="text-base font-extrabold tracking-tight truncate">{file.name}</p>
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-white/60 mt-1">
                    <span>{file.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : 'Unknown size'}</span>
                    <span>•</span>
                    <span>{previewIndex + 1} / {currentFiles.length}</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div 
                  className="pointer-events-auto flex items-center gap-2 bg-white/10 backdrop-blur-md rounded-2xl p-1.5 border border-white/10 shadow-lg"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setPreviewScale(Math.max(0.5, previewScale - 0.25));
                    }}
                    type="button"
                    className="w-10 h-10 hover:bg-white/20 rounded-xl flex items-center justify-center text-white transition-all"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-5 h-5" />
                  </button>

                  <span className="text-white text-xs font-bold w-12 text-center">
                    {Math.round(previewScale * 100)}%
                  </span>

                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setPreviewScale(Math.min(3, previewScale + 0.25));
                    }}
                    type="button"
                    className="w-10 h-10 hover:bg-white/20 rounded-xl flex items-center justify-center text-white transition-all"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-5 h-5" />
                  </button>

                  <div className="w-px h-6 bg-white/20 mx-1" />

                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      downloadImage(file);
                    }}
                    type="button"
                    className="w-10 h-10 bg-white/20 hover:bg-white/30 rounded-xl flex items-center justify-center text-white transition-all shadow-sm"
                    title="Download"
                  >
                    <Download className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Client Chat removed (replaced by FloatingChatPro)


  return (
    <div className="h-[100dvh] w-full bg-[#FDFDFD] flex flex-col overflow-hidden overscroll-none touch-pan-y">
      {/* Expiry Banner */}
      <div className={`${session.expiry_date - Date.now() < (3 * 24 * 60 * 60 * 1000) ? 'bg-rose-500' : 'bg-stone-900'} h-10 flex items-center justify-center shrink-0`}>
        <p className="text-white text-[9px] font-bold uppercase tracking-[0.3em] px-4 text-center">
          {session.expiry_date - Date.now() < (3 * 24 * 60 * 60 * 1000) ? 'Penting: ' : ''}
          Akses Galeri Berakhir Dalam {Math.max(0, Math.floor((session.expiry_date - Date.now()) / (1000 * 60 * 60 * 24)))} Hari Lagi
        </p>
      </div>

      {/* Header (glass) */}
      <header className="h-24 px-4 sm:px-8 md:px-12 flex items-center justify-between border-b border-stone-100 bg-white md:bg-white/80 md:backdrop-blur-md z-30 shrink-0">
        <div className="flex items-center gap-4 md:gap-8 min-w-0">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-tight text-stone-900 leading-none truncate">Sortir App</h2>
            <p className="text-[9px] font-bold text-stone-400 uppercase tracking-[0.4em] mt-2 truncate">Make it Simple</p>
          </div>

          <div className="hidden md:block h-8 w-px bg-stone-100" />

          <div className="hidden md:flex items-center gap-2">
            <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border border-stone-100 bg-stone-50 text-[10px] font-bold uppercase tracking-widest ${getSessionStatusUi().className}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {getSessionStatusUi().label}
            </span>
            {!canEditSelection && (
              <span className="text-[10px] font-bold uppercase tracking-widest text-stone-400">Locked</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={() => setIsHelpOpen(true)}
            className="px-4 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-100 text-stone-700 text-[10px] font-bold uppercase tracking-widest"
            type="button"
          >
            Help
          </button>

          {selected.length > 0 && activeTab !== 'selected' && (
            <button
              onClick={() => setActiveTab('selected')}
              className="px-4 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-100 text-stone-700 text-[10px] font-bold uppercase tracking-widest"
              type="button"
            >
              Pilihan
            </button>
          )}

          {/* Desktop-only actions */}
          <div className="hidden sm:flex items-center gap-2">
            {isNotificationSupported() && getNotificationPermission() !== 'granted' && (
              <button
                onClick={enableNotifications}
                className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-black text-white text-[10px] font-bold uppercase tracking-widest"
                type="button"
              >
                Enable
              </button>
            )}

            {isEditingSelection && (
              <>
                <button
                  onClick={cancelEditingSelection}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-100 text-stone-700 text-[10px] font-bold uppercase tracking-widest disabled:opacity-50"
                  type="button"
                >
                  Cancel
                </button>
                <button
                  onClick={saveSelectionChanges}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg disabled:opacity-50"
                  type="button"
                >
                  {isSubmitting ? 'Saving...' : 'Save'}
                </button>
              </>
            )}

            {!isEditingSelection && canEditSelection && (
              <button
                onClick={startEditingSelection}
                className="px-4 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-100 text-stone-700 text-[10px] font-bold uppercase tracking-widest"
                type="button"
              >
                Edit
              </button>
            )}

            {!isSubmitting && canEditSelection && (
              <button
                onClick={submitSelection}
                disabled={selected.length === 0}
                className="px-5 py-2 rounded-xl bg-stone-900 hover:bg-black text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-xl disabled:opacity-20"
                type="button"
              >
                Kirim
              </button>
            )}
          </div>

          {/* Mobile menu dropdown */}
          <div className="relative sm:hidden">
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-100 text-stone-700"
              type="button"
              aria-label="More options"
            >
              <ChevronDown className="w-4 h-4" />
            </button>

            {isMobileMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-2xl border border-stone-200 shadow-xl z-50 overflow-hidden">
                <div className="p-2">
                  {isNotificationSupported() && getNotificationPermission() !== 'granted' && (
                    <button
                      onClick={() => {
                        enableNotifications();
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 hover:bg-black text-white text-[10px] font-bold uppercase tracking-widest text-left"
                      type="button"
                    >
                      Enable Notifications
                    </button>
                  )}

                  {isEditingSelection && (
                    <>
                      <button
                        onClick={() => {
                          cancelEditingSelection();
                          setIsMobileMenuOpen(false);
                        }}
                        disabled={isSubmitting}
                        className="w-full px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-100 text-stone-700 text-[10px] font-bold uppercase tracking-widest disabled:opacity-50 text-left mt-2"
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => {
                          saveSelectionChanges();
                          setIsMobileMenuOpen(false);
                        }}
                        disabled={isSubmitting}
                        className="w-full px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg disabled:opacity-50 text-left mt-2"
                        type="button"
                      >
                        {isSubmitting ? 'Saving...' : 'Save'}
                      </button>
                    </>
                  )}

                  {!isEditingSelection && canEditSelection && (
                    <>
                      <button
                        onClick={() => {
                          startEditingSelection();
                          setIsMobileMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-100 text-stone-700 text-[10px] font-bold uppercase tracking-widest text-left mt-2"
                        type="button"
                      >
                        Edit Selection
                      </button>
                      <button
                        onClick={() => {
                          submitSelection();
                          setIsMobileMenuOpen(false);
                        }}
                        disabled={selected.length === 0}
                        className="w-full px-3 py-2 rounded-xl bg-stone-900 hover:bg-black text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-xl disabled:opacity-20 text-left mt-2"
                        type="button"
                      >
                        Kirim Pilihan
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={onExit}
            className="p-3 text-stone-300 hover:text-stone-900 transition-colors"
            type="button"
            aria-label="Exit"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </header>

      {/* Tabs (pill) */}
      <div className="w-full bg-white md:bg-white/80 md:backdrop-blur-md border-b border-stone-100 shrink-0">
        <div className="max-w-7xl mx-auto px-0 sm:px-8 md:px-12">
          <div className="py-4 px-4 sm:px-0 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setActiveTab('original')}
              className={`whitespace-nowrap text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-xl transition-all ${activeTab === 'original' ? 'bg-stone-100 text-stone-900' : 'text-stone-400 hover:text-stone-600'}`}
              type="button"
            >
              Katalog Foto <span className="opacity-40 ml-1">{displayFiles.length}</span>
            </button>

            <button
              onClick={() => setActiveTab('selected')}
              className={`whitespace-nowrap text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-xl transition-all ${activeTab === 'selected' ? 'bg-stone-100 text-stone-900' : 'text-stone-400 hover:text-stone-600'}`}
              type="button"
            >
              Pilihan <span className="opacity-40 ml-1">{selected.length}</span>
            </button>

            {(session.edited_folder_id || session.status === 'edited' || session.status === 'completed') && (
              <button
                onClick={() => setActiveTab('retouched')}
                className={`whitespace-nowrap text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-xl transition-all ${activeTab === 'retouched' ? 'bg-stone-100 text-stone-900' : 'text-stone-400 hover:text-stone-600'}`}
                type="button"
              >
                Hasil Edit <span className="opacity-40 ml-1">{retouchedFiles.length > 0 ? retouchedFiles.length : ''}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Edit Mode Indicator */}
      {isEditingSelection && (
        <div className="w-full bg-blue-50 border-b border-blue-200 p-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <p className="text-sm text-blue-800 font-medium">
              <span className="inline-block w-2 h-2 bg-blue-500 rounded-full mr-2"></span>
              Edit Mode: You can modify your photo selection
            </p>
            <p className="text-xs text-blue-600">
              {selected.length} selected • {session.max_selection - selected.length} remaining
            </p>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-hidden">
        <div className="h-full max-w-7xl mx-auto px-4 sm:px-8 md:px-12 py-6 overflow-y-auto custom-scroll pb-28 sm:pb-8 overscroll-y-contain" ref={mainContentRef}>
          {(pullToRefresh.shouldShowIndicator || pullToRefresh.isRefreshing) && (
            <div className="w-full flex items-center justify-center mb-4">
              <div className="bg-stone-100 text-stone-700 rounded-full px-4 py-2 text-xs font-medium">
                {pullToRefresh.isRefreshing ? 'Refreshing...' : 'Pull to refresh'}
              </div>
            </div>
          )}

          {/* Search & Sort */}
          <div className="mb-6 z-20 relative">
            <div className="flex items-center gap-2">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari foto..."
                className="flex-1 bg-stone-50 border border-stone-100 px-5 py-3 rounded-2xl outline-none font-bold text-sm min-w-0"
              />
              
              {/* Sort Button */}
              <div className="relative">
                <button
                  onClick={() => setIsSortMenuOpen(!isSortMenuOpen)}
                  className={`px-4 py-3 rounded-2xl border transition-colors flex items-center gap-2 ${
                    isSortMenuOpen 
                      ? 'bg-stone-900 text-white border-stone-900' 
                      : 'bg-stone-50 hover:bg-stone-100 border-stone-100 text-stone-700'
                  }`}
                  type="button"
                >
                  <ArrowUpDown className="w-4 h-4" />
                  <span className="text-[10px] font-bold uppercase tracking-widest hidden sm:inline">Sortir</span>
                </button>

                {/* Sort Dropdown */}
                {isSortMenuOpen && (
                  <>
                    <div 
                      className="fixed inset-0 z-10" 
                      onClick={() => setIsSortMenuOpen(false)}
                    />
                    <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-2xl border border-stone-200 shadow-xl z-20 p-2 animate-in fade-in zoom-in-95 duration-200">
                      <div className="space-y-1">
                        <p className="px-3 py-2 text-[9px] font-bold text-stone-400 uppercase tracking-widest">Urutkan Berdasarkan</p>
                        <button
                          onClick={() => { setSortMode('name'); setIsSortMenuOpen(false); }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between text-xs font-medium transition-colors ${
                            sortMode === 'name' ? 'bg-stone-100 text-stone-900' : 'text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          Nama File
                          {sortMode === 'name' && <Check className="w-3 h-3" />}
                        </button>
                        <button
                          onClick={() => { setSortMode('date'); setIsSortMenuOpen(false); }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between text-xs font-medium transition-colors ${
                            sortMode === 'date' ? 'bg-stone-100 text-stone-900' : 'text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          Tanggal Diubah
                          {sortMode === 'date' && <Check className="w-3 h-3" />}
                        </button>
                        <button
                          onClick={() => { setSortMode('size'); setIsSortMenuOpen(false); }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between text-xs font-medium transition-colors ${
                            sortMode === 'size' ? 'bg-stone-100 text-stone-900' : 'text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          Ukuran File
                          {sortMode === 'size' && <Check className="w-3 h-3" />}
                        </button>
                        
                        <div className="h-px bg-stone-100 my-1" />
                        
                        <p className="px-3 py-2 text-[9px] font-bold text-stone-400 uppercase tracking-widest">Urutan</p>
                        <button
                          onClick={() => { setSortOrder('asc'); setIsSortMenuOpen(false); }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between text-xs font-medium transition-colors ${
                            sortOrder === 'asc' ? 'bg-stone-100 text-stone-900' : 'text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          Ascending (A-Z)
                          {sortOrder === 'asc' && <Check className="w-3 h-3" />}
                        </button>
                        <button
                          onClick={() => { setSortOrder('desc'); setIsSortMenuOpen(false); }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between text-xs font-medium transition-colors ${
                            sortOrder === 'desc' ? 'bg-stone-100 text-stone-900' : 'text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          Descending (Z-A)
                          {sortOrder === 'desc' && <Check className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {searchQuery.trim().length > 0 && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-3 bg-stone-50 hover:bg-stone-100 border border-stone-100 rounded-2xl text-stone-700 font-bold transition-colors text-[10px] uppercase tracking-widest hidden sm:block"
                  type="button"
                >
                  Clear
                </button>
              )}
              {selected.length > 0 && (
                <button
                  onClick={unselectAll}
                  disabled={!canEditSelection}
                  className="px-4 py-3 bg-stone-50 hover:bg-stone-100 border border-stone-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-2xl text-stone-700 font-bold transition-colors text-[10px] uppercase tracking-widest whitespace-nowrap"
                  type="button"
                >
                  Clear Selection
                </button>
              )}
            </div>
            {searchQuery.trim().length > 0 && (
              <p className="text-xs text-stone-500 mt-2">Menampilkan {currentFiles.length} hasil</p>
            )}
          </div>

          {canEditSelection && isLimitReached && activeTab !== 'retouched' && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-sm font-semibold text-amber-900">Batas pilihan sudah penuh</p>
              <p className="text-xs text-amber-800 mt-1">
                Kamu sudah memilih {selected.length} dari {session.max_selection}. Hapus beberapa pilihan dulu untuk memilih foto lain.
              </p>
            </div>
          )}

          {renderContent()}
        </div>
      </div>

      {/* Mobile Floating Bottom Bar */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-100">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[8px] font-bold text-stone-400 uppercase tracking-widest">Pilihan</span>
                <span className="text-lg font-black text-stone-900">
                  {selected.length}/{session.max_selection}
                </span>
              </div>
              <p className="text-[9px] text-stone-500 uppercase tracking-widest">
                {canEditSelection ? 'Undo/Redo' : 'Locked'}
              </p>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={unselectAll}
                disabled={!canEditSelection || selected.length === 0}
                className="px-2 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed text-stone-700 font-bold text-[9px] uppercase tracking-widest min-w-0"
                type="button"
              >
                Clear
              </button>
              <button
                onClick={undoSelection}
                disabled={!canUndo || !canEditSelection}
                className="w-9 h-9 rounded-xl bg-stone-50 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center"
                type="button"
                aria-label="Undo"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v6h6" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 17a9 9 0 00-9-9H3" />
                </svg>
              </button>
              <button
                onClick={redoSelection}
                disabled={!canRedo || !canEditSelection}
                className="w-9 h-9 rounded-xl bg-stone-50 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center"
                type="button"
                aria-label="Redo"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 7v6h-6" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 17a9 9 0 019-9h9" />
                </svg>
              </button>
              <button
                onClick={submitSelection}
                disabled={!canEditSelection || isSubmitting || selected.length === 0}
                className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-black text-white font-black text-[9px] uppercase tracking-[0.2em] shadow-lg disabled:opacity-20 min-w-0"
                type="button"
              >
                Kirim
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {renderPreviewModal()}

      {/* Client Chat */}
      <FloatingChatPro
        currentUser={{ id: 'client', name: 'Saya', role: 'user' }}
        adminUser={{ id: 'admin', name: 'Admin Support', role: 'admin' }}
        messages={(session.messages || []).map((msg, i) => ({
          id: msg.id || `msg-${i}`,
          senderId: msg.sender,
          text: msg.text,
          createdAt: typeof msg.timestamp === 'number' ? msg.timestamp : Date.now(),
          status: 'read'
        }))}
        onSendMessage={async (text) => {
          if (!session.id) return;
          await firebaseService.sendMessage(session.id, {
            sender: 'client',
            text,
            timestamp: Date.now(),
          });
        }}
        isOpen={isChatOpen}
        setIsOpen={setIsChatOpen}
        unreadCount={unreadAdminCount}
      />

      {/* Help Modal */}
      {renderHelpModal()}
    </div>
  );
};

export default ClientGallery;
