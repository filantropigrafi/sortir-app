import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { PhotoSession, SessionStatus, DriveFile, ChatMessage } from '../types/index';
import FloatingChatPro from './FloatingChatPro';
import { firebaseService } from '../services/firebase';
import { getDriveImageUrl, DRIVE_IMAGE_SIZES, cleanupObjectUrls } from '../utils/imageLoader';
import { showToast } from '../utils/toast';
import { showNotification, isNotificationSupported, requestNotificationPermission } from '../utils/notifications';
import SkeletonGrid from './SkeletonGrid';

interface AdminGalleryProps {
  session: PhotoSession;
  onExit: () => void;
  onSessionUpdate?: (session: PhotoSession) => void;
}

const AdminGallery: React.FC<AdminGalleryProps> = ({ session: initialSession, onExit, onSessionUpdate }) => {
  const [session, setSession] = useState<PhotoSession>(initialSession);
  const [activeTab, setActiveTab] = useState<'original' | 'selected' | 'edited'>('original');
  const [selected, setSelected] = useState<string[]>(initialSession.selected_files || []);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [isSavingComment, setIsSavingComment] = useState(false);
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map());
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [displayFiles, setDisplayFiles] = useState<DriveFile[]>([]);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showBatchActions, setShowBatchActions] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isChatOpen, setIsChatOpen] = useState(false);
  
  const chatEndRef = useRef<HTMLDivElement>(null);
  const previewModalRef = useRef<HTMLDivElement>(null);
  
  const settings = firebaseService.getSettings();
  const touchStartX = useRef<number | null>(null);
  
  // Initialize with latest timestamp to avoid notifying about old messages on load
  const lastNotifiedMessageTs = useRef<number>(
    (initialSession.messages || [])
      .filter(m => m.sender === 'client')
      .reduce((max, m) => Math.max(max, typeof m.timestamp === 'number' ? m.timestamp : 0), 0)
  );

  // Request notification permission
  useEffect(() => {
    if (isNotificationSupported()) {
      requestNotificationPermission();
    }
  }, []);

  // Notifications for new messages
  useEffect(() => {
    const msgs = session.messages || [];
    if (msgs.length === 0) return;

    // Get latest message from client
    const clientMsgs = msgs.filter(m => m.sender === 'client');
    if (clientMsgs.length === 0) return;

    const latestMsg = clientMsgs[clientMsgs.length - 1];
    const msgTs = typeof latestMsg.timestamp === 'number' ? latestMsg.timestamp : 0;
    
    // If it's a new message we haven't notified about
    if (msgTs > lastNotifiedMessageTs.current) {
      // Update ref first to prevent loops
      lastNotifiedMessageTs.current = msgTs;
      
      // Only notify if chat is closed and message is unread
      if (!isChatOpen && !latestMsg.read) {
         const clientName = (session as any).clientName || 'Client';
         showNotification(`Pesan baru dari ${clientName}`, {
          body: latestMsg.text,
          tag: 'chat-message'
        });
      }
    }
  }, [session.messages, isChatOpen]);
  
  const ITEMS_PER_PAGE = 48; // Admin gets more items per page

  const unreadClientCount = useMemo(() => {
    const msgs = session.messages || [];
    return msgs.filter(msg => msg.sender === 'client' && !msg.read).length;
  }, [session.messages]);

  // Mark messages as read when chat is open
  useEffect(() => {
    if (isChatOpen && unreadClientCount > 0 && session.id) {
      firebaseService.markMessagesAsRead(session.id, 'admin', session.messages || []);
    }
  }, [isChatOpen, unreadClientCount, session.id, session.messages]);

  useEffect(() => {
    if (!initialSession?.id) return;
    const unsub = firebaseService.subscribeToSession(initialSession.id, (updated) => {
      setSession(updated);
      setSelected(updated.selected_files || []);
      onSessionUpdate?.(updated);
    });
    return () => {
      try {
        unsub?.();
      } catch (e) {
        // noop
      }
    };
  }, [initialSession?.id]);

  const getCommentKey = useCallback((filename: string) => {
    return filename.replace(/\./g, '_');
  }, []);

  const getExistingComment = useCallback((filename: string) => {
    const key = getCommentKey(filename);
    const value = (session as any)?.comments?.[key];
    return typeof value === 'string' ? value : '';
  }, [getCommentKey, session]);

  useEffect(() => {
    if (!isPreviewOpen) return;
    if (previewIndex === null) return;
    const f = displayFiles[previewIndex];
    if (f?.name) {
      setCommentInput(getExistingComment(f.name));
    } else {
      setCommentInput('');
    }
  }, [displayFiles, getExistingComment, isPreviewOpen, previewIndex]);

  // Load real Google Drive files
  const loadDriveFiles = useCallback(async () => {
    if (!session.drive_folder_id || !settings.google_api_key) {
      console.error('Missing drive folder ID or API key');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      console.log('🔄 Loading Google Drive files for Admin...');
      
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

  // Toggle image selection
  const toggleSelection = useCallback((fileId: string) => {
    setSelected(prev => {
      const newSelected = new Set(prev);
      if (newSelected.has(fileId)) {
        newSelected.delete(fileId);
      } else {
        newSelected.add(fileId);
      }
      return Array.from(newSelected);
    });
  }, []);

  // Pagination
  const q = searchQuery.trim().toLowerCase();
  const filteredFiles = q
    ? displayFiles.filter(f => (f.name || '').toLowerCase().includes(q))
    : displayFiles;

  const totalPages = Math.max(1, Math.ceil(filteredFiles.length / ITEMS_PER_PAGE));
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const visibleFiles = filteredFiles.slice(startIndex, endIndex);

  const goToPage = useCallback((page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [totalPages]);

  // Smooth skeleton transitions on tab/page changes
  useEffect(() => {
    setIsLoadingPage(true);
    const t = window.setTimeout(() => setIsLoadingPage(false), 180);
    return () => window.clearTimeout(t);
  }, [activeTab, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // Select all visible files
  const selectAllVisible = useCallback(() => {
    const visibleFileIds = filteredFiles.slice(startIndex, endIndex).map(f => f.fileId);
    setSelected(prev => {
      const newSelected = new Set(prev);
      visibleFileIds.forEach(id => newSelected.add(id));
      return Array.from(newSelected);
    });
    showToast(`Selected ${visibleFileIds.length} photos`);
  }, [filteredFiles, startIndex, endIndex]);

  // Clear all selection
  const clearAllSelection = useCallback(() => {
    setSelected([]);
    showToast('Selection cleared');
  }, []);

  // Open preview modal
  const openPreview = useCallback((index: number) => {
    setPreviewIndex(index);
    setIsPreviewOpen(true);
    setPreviewScale(1);
    setPreviewLoading(true);
  }, []);

  // Close preview modal
  const closePreview = useCallback(() => {
    setIsPreviewOpen(false);
    setPreviewIndex(null);
    setPreviewScale(1);
    setPreviewLoading(false);
    setCommentInput('');
  }, []);

  const saveSelectionToSession = useCallback(async () => {
    if (!session?.id) return;
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      await firebaseService.updateSessionSelection(session.id, selected);
      showToast('Selection saved');
    } catch (e: any) {
      showToast(e?.message || 'Failed to save selection');
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, selected, session?.id]);

  const saveCurrentPhotoComment = useCallback(async () => {
    if (!session?.id) return;
    if (previewIndex === null) return;
    const file = displayFiles[previewIndex];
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
  }, [commentInput, displayFiles, isSavingComment, previewIndex, session?.id]);

  // Navigate preview
  const navigatePreview = useCallback((direction: 'next' | 'prev') => {
    if (previewIndex === null) return;
    
    const newIndex = direction === 'next' 
      ? (previewIndex + 1) % displayFiles.length
      : (previewIndex - 1 + displayFiles.length) % displayFiles.length;
    
    setPreviewIndex(newIndex);
    setPreviewScale(1);
    setPreviewLoading(true);
  }, [previewIndex, displayFiles.length]);

  // Download image
  const downloadImage = useCallback((file: DriveFile) => {
    const imageUrl = getDriveImageUrl(file.fileId, DRIVE_IMAGE_SIZES.full);
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = file.name;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast(`Downloading ${file.name}`);
  }, []);

  // Download selected images
  const downloadSelected = useCallback(async () => {
    if (selected.length === 0) {
      showToast('No images selected');
      return;
    }

    setIsProcessing(true);
    showToast(`Preparing download for ${selected.length} images...`);

    // Download images one by one to avoid browser blocking
    for (let i = 0; i < selected.length; i++) {
      const fileId = selected[i];
      const file = displayFiles.find(f => f.fileId === fileId);
      if (file) {
        downloadImage(file);
        // Add small delay between downloads
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    setIsProcessing(false);
    showToast(`Downloaded ${selected.length} images`);
  }, [selected, displayFiles, downloadImage]);

  const copySelectedFilenames = useCallback(async () => {
    if (selected.length === 0) {
      showToast('No images selected');
      return;
    }

    const names = selected
      .map((id) => displayFiles.find((f) => f.fileId === id)?.name)
      .filter((n): n is string => typeof n === 'string' && n.length > 0);

    if (names.length === 0) {
      showToast('No filenames found');
      return;
    }

    try {
      await navigator.clipboard.writeText(names.join('\n'));
      showToast(`Copied ${names.length} filenames`);
    } catch (e) {
      showToast('Failed to copy. Please allow clipboard permission.');
    }
  }, [selected, displayFiles]);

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
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, navigatePreview, closePreview]);

  // Touch gestures for mobile
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStartX.current || !isPreviewOpen) return;
    
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX.current - touchEndX;
    
    if (Math.abs(diff) > 50) {
      if (diff > 0) {
        navigatePreview('next');
      } else {
        navigatePreview('prev');
      }
    }
    
    touchStartX.current = null;
  }, [isPreviewOpen, navigatePreview]);

  // Admin rendering with enhanced features
  const renderContent = () => {
    if (loading || isLoadingPage) {
      return (
        <SkeletonGrid
          count={24}
          className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-4"
          itemClassName="aspect-[4/5] rounded-xl overflow-hidden bg-stone-100"
        />
      );
    }

    if (displayFiles.length === 0) {
      return (
        <div className="text-center py-20">
          <h2 className="text-2xl font-bold text-stone-900 mb-4">No Images Found</h2>
          <p className="text-stone-600 mb-4">
            {session.drive_folder_id 
              ? 'No images found in the Google Drive folder' 
              : 'No Google Drive folder configured'}
          </p>
          {session.drive_folder_id && (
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

    if (filteredFiles.length === 0) {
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

    return (
      <>
        {/* Admin Toolbar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 p-4 bg-white rounded-lg border border-stone-200">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowBatchActions(!showBatchActions)}
              className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              Batch Actions
            </button>
            
            {showBatchActions && (
              <div className="flex items-center gap-2">
                <button
                  onClick={selectAllVisible}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-lg text-sm transition-colors"
                >
                  Select All Visible
                </button>
                <button
                  onClick={clearAllSelection}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-lg text-sm transition-colors"
                >
                  Clear All
                </button>
                <button
                  onClick={downloadSelected}
                  disabled={selected.length === 0 || isProcessing}
                  className="px-3 py-1.5 bg-green-500 text-white rounded-lg hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
                >
                  {isProcessing ? 'Processing...' : `Download (${selected.length})`}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari foto (nama file)..."
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-sm outline-none"
            />
            {searchQuery.trim().length > 0 && (
              <button
                onClick={() => setSearchQuery('')}
                className="px-3 py-2 bg-stone-100 hover:bg-stone-200 rounded-lg text-sm transition-colors"
                type="button"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm text-stone-600">
            <span>{filteredFiles.length} shown</span>
            <span>•</span>
            <span>{selected.length} selected</span>
            <span>•</span>
            <span>Page {currentPage}/{totalPages}</span>
          </div>
        </div>

        {/* Image Grid - Admin gets more items per row */}
        <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-4">
          {visibleFiles.map((file, index) => {
            const imageUrl = loadImageWithFallback(file, 'thumbnail');
            const isLoaded = loadedImages.has(file.fileId);
            const hasFailed = failedImages.has(file.fileId);
            const isSelected = selected.includes(file.fileId);
            const actualIndex = startIndex + index;
            
            return (
              <div key={file.fileId} className="relative group">
                <div className="aspect-[4/5] rounded-xl overflow-hidden bg-stone-100">
                  {/* Loading shimmer */}
                  {!isLoaded && !hasFailed && (
                    <div className="absolute inset-0 loading-shimmer"></div>
                  )}
                  
                  {/* Error state */}
                  {hasFailed && (
                    <div className="absolute inset-0 flex items-center justify-center bg-stone-200">
                      <div className="text-center p-2">
                        <div className="text-2xl mb-1">📷</div>
                        <p className="text-xs text-stone-600">Failed</p>
                      </div>
                    </div>
                  )}
                  
                  {/* Image - PATCHED: Direct CDN URL with performance attributes */}
                  <img
                    src={imageUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={() => handleImageLoad(file.fileId)}
                    onError={() => handleImageError(file.fileId)}
                    onClick={() => openPreview(actualIndex)}
                    className={`w-full h-full object-cover transition-all duration-300 cursor-pointer hover:scale-105 ${
                      isLoaded ? 'opacity-100' : 'opacity-0'
                    } ${isSelected ? 'ring-2 ring-blue-500' : ''}`}
                  />
                  
                  {/* Selection overlay */}
                  <div 
                    className={`absolute top-2 right-2 w-5 h-5 rounded-full border-2 transition-all ${
                      isSelected 
                        ? 'bg-blue-500 border-blue-500' 
                        : 'bg-white/80 border-white hover:bg-white'
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelection(file.fileId);
                    }}
                  >
                    {isSelected && (
                      <div className="w-full h-full flex items-center justify-center">
                        <svg className="w-2.5 h-2.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
                
                {/* File info overlay - Admin gets more info */}
                <div className="absolute bottom-0 left-0 right-0 p-1 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                  <p className="text-white text-xs truncate">{file.name}</p>
                  <p className="text-white/80 text-xs">
                    {file.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : 'Unknown'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Enhanced Pagination for Admin */}
        {totalPages > 1 && (
          <div className="flex justify-center items-center gap-4 mt-8">
            <button
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
              className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              Previous
            </button>
            
            <div className="flex gap-1">
              {[...Array(totalPages)].map((_, i) => {
                const page = i + 1;
                const isCurrent = page === currentPage;
                const isNearCurrent = Math.abs(page - currentPage) <= 3;
                
                if (!isNearCurrent && page !== 1 && page !== totalPages) return null;
                
                if (page === 1 && currentPage > 4) {
                  return (
                    <React.Fragment key={page}>
                      <button
                        onClick={() => goToPage(page)}
                        className={`w-8 h-8 rounded-lg transition-colors text-sm ${
                          isCurrent ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'
                        }`}
                      >
                        {page}
                      </button>
                      <span className="px-1">...</span>
                    </React.Fragment>
                  );
                }
                
                if (page === totalPages && currentPage < totalPages - 3) {
                  return (
                    <React.Fragment key={page}>
                      <span className="px-1">...</span>
                      <button
                        onClick={() => goToPage(page)}
                        className={`w-8 h-8 rounded-lg transition-colors text-sm ${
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
                    onClick={() => goToPage(page)}
                    className={`w-8 h-8 rounded-lg transition-colors text-sm ${
                      isCurrent ? 'bg-stone-900 text-white' : 'bg-stone-100 hover:bg-stone-200'
                    }`}
                  >
                    {page}
                  </button>
                );
              })}
            </div>
            
            <button
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              Next
            </button>
          </div>
        )}
      </>
    );
  };

  // Preview Modal (same as ClientGallery)
  const renderPreviewModal = () => {
    if (!isPreviewOpen || previewIndex === null) return null;
    
    const file = displayFiles[previewIndex];
    const previewUrl = getDriveImageUrl(file.fileId, DRIVE_IMAGE_SIZES.preview);
    
    return (
      <div 
        ref={previewModalRef}
        className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4"
        onClick={closePreview}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div 
          className="relative max-w-6xl max-h-full w-full h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Navigation buttons */}
          <button
            onClick={() => navigatePreview('prev')}
            className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full flex items-center justify-center text-white transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          
          <button
            onClick={() => navigatePreview('next')}
            className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full flex items-center justify-center text-white transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
          
          {/* Close button */}
          <button
            onClick={closePreview}
            className="absolute top-4 right-4 w-10 h-10 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full flex items-center justify-center text-white transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          
          {/* Image */}
          <div className="relative w-full h-full flex items-center justify-center">
            {previewLoading && (
              <div className="absolute inset-0 flex items-center justify-center">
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
              className={`max-w-full max-h-full object-contain transition-transform duration-300 ${
                previewLoading ? 'opacity-0' : 'opacity-100'
              }`}
              style={{ transform: `scale(${previewScale})` }}
            />
          </div>
          
          {/* Admin controls */}
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between">
            <div className="bg-black/50 backdrop-blur-sm rounded-lg px-4 py-2 text-white">
              <p className="text-sm font-medium truncate">{file.name}</p>
              <p className="text-xs opacity-80">
                {file.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : 'Unknown size'} • {previewIndex + 1} / {displayFiles.length}
              </p>
            </div>
            
            <div className="flex items-center gap-2">
              {/* Zoom controls */}
              <button
                onClick={() => setPreviewScale(Math.max(0.5, previewScale - 0.25))}
                className="w-8 h-8 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full flex items-center justify-center text-white transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                </svg>
              </button>
              
              <span className="text-white text-sm bg-black/50 backdrop-blur-sm rounded px-2 py-1">
                {Math.round(previewScale * 100)}%
              </span>
              
              <button
                onClick={() => setPreviewScale(Math.min(3, previewScale + 0.25))}
                className="w-8 h-8 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full flex items-center justify-center text-white transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </button>
              
              {/* Download button */}
              <button
                onClick={() => downloadImage(file)}
                className="w-8 h-8 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-full flex items-center justify-center text-white transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </button>
            </div>
          </div>

          <div className="absolute top-4 left-4 w-[420px] max-w-[calc(100vw-32px)] bg-black/50 backdrop-blur-sm rounded-2xl p-3">
            <div className="flex items-center justify-between gap-3 mb-2">
              <p className="text-white text-[11px] font-bold uppercase tracking-widest">Comment</p>
              <button
                onClick={saveCurrentPhotoComment}
                disabled={isSavingComment}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-[11px] font-bold"
                type="button"
              >
                {isSavingComment ? 'Saving...' : 'Save'}
              </button>
            </div>
            <input
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="Catatan admin untuk foto ini..."
              className="w-full bg-white/10 border border-white/10 text-white placeholder:text-white/60 px-4 py-2 rounded-xl text-sm outline-none"
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                saveCurrentPhotoComment();
              }}
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FDFDFD] flex flex-col">
      {/* Admin Header */}
      <div className="w-full bg-white border-b border-stone-200 p-4">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-stone-900">Admin Gallery</h1>
            <p className="text-sm text-stone-600">
              Google Drive Admin - {displayFiles.length} images • {selected.length} selected
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button 
              onClick={onExit}
              className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-lg text-stone-700 font-medium transition-colors text-sm"
            >
              Exit Admin
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-4 lg:p-6 pb-28">
        <div className="max-w-7xl mx-auto">
          {renderContent()}
        </div>
      </div>

      {/* Sticky Batch Bar */}
      {selected.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-stone-200 bg-white/90 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-stone-900 truncate">{selected.length} dipilih</p>
              <p className="text-xs text-stone-600 truncate">Batch actions selalu tersedia</p>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={saveSelectionToSession}
                disabled={isSubmitting}
                className="px-3 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                type="button"
              >
                {isSubmitting ? 'Saving...' : 'Save selection'}
              </button>
              <button
                onClick={copySelectedFilenames}
                className="px-3 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-sm"
                type="button"
              >
                Copy names
              </button>
              <button
                onClick={downloadSelected}
                disabled={isProcessing}
                className="px-3 h-10 rounded-xl bg-green-500 hover:bg-green-600 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                type="button"
              >
                {isProcessing ? 'Processing...' : 'Download'}
              </button>
              <button
                onClick={clearAllSelection}
                className="px-3 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-sm"
                type="button"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {renderPreviewModal()}

      {/* Floating Chat Widget */}
      <FloatingChatPro
        currentUser={{ id: 'admin', name: 'Admin Support', role: 'admin' }}
        adminUser={{ id: 'client', name: (session as any).clientName || 'Client', role: 'user' }}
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
            sender: 'admin',
            text,
            timestamp: Date.now(),
          });
        }}
        isOpen={isChatOpen}
        setIsOpen={setIsChatOpen}
        unreadCount={unreadClientCount}
      />
    </div>
  );
};

export default AdminGallery;
