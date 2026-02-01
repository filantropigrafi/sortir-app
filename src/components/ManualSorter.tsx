import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { fileSorterService } from '../services/fileSorter';
import { showToast } from '../utils/toast';
import { ChevronLeft, ChevronRight, Grid, Eye, ZoomIn, ZoomOut, RotateCw, Search, FolderOpen, Check, X, HelpCircle, RefreshCw } from 'lucide-react';

interface ManualSorterProps {
  onBack: () => void;
}

interface FileItem {
  name: string;
  url: string;
  size?: number;
  modified?: Date;
}

const ManualSorter: React.FC<ManualSorterProps> = ({ onBack }) => {
  // Basic States
  const [localFolder, setLocalFolder] = useState<string | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  // UI States
  const [viewMode, setViewMode] = useState<'preview' | 'grid'>('preview');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'date'>('name');
  const [showHelp, setShowHelp] = useState(false);
  const [filmstripVisible, setFilmstripVisible] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoMoveEnabled, setAutoMoveEnabled] = useState(false);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const [containerDimensions, setContainerDimensions] = useState({ width: 0, height: 0 });
  
  // Refs
  const autoMoveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastActiveFileNameRef = useRef<string | null>(null);
  const prevFilteredFilesRef = useRef<FileItem[]>([]);

  // Folder Selection
  const handlePickFolder = useCallback(async () => {
    setLoading(true);
    try {
      const path = await fileSorterService.pickLocalFolder();
      if (!path) return;

      const realFiles = await fileSorterService.readLocalFolder(path);
      if (realFiles.length > 0) {
        setLocalFolder(path);
        setFiles(realFiles);
        setCurrentIndex(0);
        setSelectedNames(new Set());
        setSearchQuery('');
        
        showToast(`Loaded ${realFiles.length} files from ${path.split('\\').pop() || path}`);
      } else {
        showToast('No supported image files found in folder.');
      }
    } catch (error) {
      console.error('Error picking folder:', error);
      showToast('Failed to load folder. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Refresh Folder
  const refreshFolder = useCallback(async () => {
    if (!localFolder) return;
    
    setIsRefreshing(true);
    try {
      const realFiles = await fileSorterService.readLocalFolder(localFolder);
      if (realFiles.length > 0) {
        setFiles(realFiles);
        // Adjust index is handled by effect
        showToast(`Refreshed ${realFiles.length} files`);
      }
    } catch (error) {
      console.error('Error refreshing folder:', error);
      showToast('Failed to refresh folder.');
    } finally {
      setIsRefreshing(false);
    }
  }, [localFolder]);

  // Search & Filter
  const filteredFiles = useMemo(() => {
    let filtered = [...files]; // Create a copy to avoid mutation

    if (searchQuery) {
      filtered = filtered.filter(file => 
        file.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    filtered.sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      } else {
        return (a.modified?.getTime() || 0) - (b.modified?.getTime() || 0);
      }
    });

    return filtered;
  }, [files, searchQuery, sortBy]);

  // Derived State
  const currentFile = useMemo(() => filteredFiles[currentIndex], [filteredFiles, currentIndex]);
  const isSelected = useMemo(() => !!currentFile && selectedNames.has(currentFile.name), [currentFile, selectedNames]);

  // Maintain Selection/Index on Filter Change & History
  useEffect(() => {
    const listChanged = prevFilteredFilesRef.current !== filteredFiles;

    if (listChanged) {
      if (filteredFiles.length === 0) {
        lastActiveFileNameRef.current = null;
        setCurrentIndex(0);
      } else if (lastActiveFileNameRef.current) {
        // Try to find the last active file in the new list
        const newIndex = filteredFiles.findIndex(f => f.name === lastActiveFileNameRef.current);
        if (newIndex !== -1) {
          if (newIndex !== currentIndex) {
            setCurrentIndex(newIndex);
          }
          // Found it, ref remains valid
        } else {
          // Not found, snap to nearest bounds
          let safeIndex = currentIndex;
          if (safeIndex >= filteredFiles.length) {
            safeIndex = Math.max(0, filteredFiles.length - 1);
            setCurrentIndex(safeIndex);
          }
          // Update ref to the new file at this index
          lastActiveFileNameRef.current = filteredFiles[safeIndex].name;
        }
      } else {
        // No last active file, ensure bounds
        if (currentIndex >= filteredFiles.length) {
          setCurrentIndex(Math.max(0, filteredFiles.length - 1));
        }
        // Initialize ref
        if (filteredFiles.length > 0) {
          const safeIndex = Math.min(currentIndex, filteredFiles.length - 1);
          lastActiveFileNameRef.current = filteredFiles[safeIndex].name;
        }
      }
      prevFilteredFilesRef.current = filteredFiles;
    } else {
      // List didn't change, just navigation
      if (currentFile) {
        lastActiveFileNameRef.current = currentFile.name;
      }
    }
  }, [filteredFiles, currentIndex, currentFile]);

  // Navigation
  const handlePrev = useCallback(() => {
    setCurrentIndex(prev => Math.max(0, prev - 1));
  }, []);

  const handleNext = useCallback(() => {
    setCurrentIndex(prev => Math.min(filteredFiles.length - 1, prev + 1));
  }, [filteredFiles.length]);

  const goToIndex = useCallback((index: number) => {
    if (index >= 0 && index < filteredFiles.length) {
      setCurrentIndex(index);
      setImageLoading(true);
      setImageError(null);
    }
  }, [filteredFiles.length]);

  // Move Single File
  const moveSingleFile = useCallback(async (fileName: string) => {
    if (!localFolder) return;

    try {
      const result = await fileSorterService.autoSort(localFolder, [fileName]);
      if (result.success) {
        showToast(`Moved ${fileName} to FILE_SORTED`, 'success', { id: 'single-move-success' });
        
        // Remove from files list
        setFiles(prev => prev.filter(f => f.name !== fileName));
        
        // Remove from selection if present
        setSelectedNames(prev => {
          const next = new Set(prev);
          next.delete(fileName);
          return next;
        });

      } else {
        showToast(`Failed to move ${fileName}: ${result.error}`);
      }
    } catch (error) {
      console.error('Error moving file:', error);
      showToast(`Failed to move ${fileName}`);
    }
  }, [localFolder]);

  // Selection with Auto-Move
  const toggleSelect = useCallback(() => {
    if (!currentFile) return;

    // Clear any pending auto-move
    if (autoMoveTimeoutRef.current) {
      clearTimeout(autoMoveTimeoutRef.current);
      autoMoveTimeoutRef.current = null;
    }

    setSelectedNames(prev => {
      const next = new Set(prev);
      if (next.has(currentFile.name)) {
        next.delete(currentFile.name);
      } else {
        next.add(currentFile.name);
        
        // Auto-move if enabled
        if (autoMoveEnabled) {
          autoMoveTimeoutRef.current = setTimeout(() => {
            moveSingleFile(currentFile.name);
          }, 500);
        }
      }
      return next;
    });
  }, [currentFile, autoMoveEnabled, moveSingleFile]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (autoMoveTimeoutRef.current) {
        clearTimeout(autoMoveTimeoutRef.current);
      }
    };
  }, []);

  // Export
  const handleExport = useCallback(async () => {
    if (!localFolder) return;

    if (selectedNames.size === 0) {
      showToast('Please select at least 1 file to move.');
      return;
    }

    const result = await fileSorterService.autoSort(
      localFolder,
      Array.from(selectedNames)
    );

    if (result.success) {
      showToast(`Moved ${result.moved} files to FILE_SORTED folder.`);
      // Remove moved files
      const movedSet = selectedNames;
      setFiles(prev => prev.filter(f => !movedSet.has(f.name)));
      setSelectedNames(new Set());
    } else {
      showToast(`Export failed: ${result.error}`);
    }
  }, [localFolder, selectedNames]);

  // Image Controls
  const resetImageControls = useCallback(() => {
    setZoomLevel(1);
    setRotation(0);
    setContainerDimensions({ width: 0, height: 0 }); // Force re-measure if needed, though usually not
  }, []);

  const zoomIn = useCallback(() => setZoomLevel(prev => Math.min(prev + 0.5, 5)), []);
  const zoomOut = useCallback(() => setZoomLevel(prev => Math.max(prev - 0.5, 1)), []); // Min zoom 1 (fit)
  const rotateRight = useCallback(() => setRotation(prev => (prev + 90) % 360), []);

  // Keyboard Shortcuts
  useEffect(() => {
    if (!localFolder) return;

    const handleKey = (e: KeyboardEvent) => {
      if ([' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'Escape', 'g', 'p', 'h', 'z', 'r', 'f', 'a'].includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case 'ArrowRight':
          handleNext();
          break;
        case 'ArrowLeft':
          handlePrev();
          break;
        case 'Enter':
          toggleSelect();
          handleNext();
          break;
        case ' ':
          toggleSelect();
          break;
        case 'g':
          setViewMode('grid');
          break;
        case 'p':
          setViewMode('preview');
          break;
        case 'h':
          setShowHelp(prev => !prev);
          break;
        case 'z':
          if (e.ctrlKey || e.metaKey) {
            setZoomLevel(prev => prev === 1 ? 2 : prev === 2 ? 1 : 1);
          }
          break;
        case 'r':
          setRotation(prev => (prev + 90) % 360);
          break;
        case 'f':
          resetImageControls(); // F now resets to Fit (Zoom 1)
          break;
        case 'a':
          setAutoMoveEnabled(prev => !prev);
          break;
        case 'Escape':
          setShowHelp(false);
          break;
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [localFolder, handleNext, handlePrev, toggleSelect, resetImageControls]);

  // Image State
  useEffect(() => {
    setImageLoading(true);
    setImageError(null);
  }, [currentIndex, currentFile]); // Depend on currentFile too

  // Ref callback for container dimensions
  const containerRef = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      const rect = node.getBoundingClientRect();
      setContainerDimensions(prev => {
        // Only update if changed significantly to avoid loops
        if (Math.abs(prev.width - (rect.width - 64)) < 1 && Math.abs(prev.height - (rect.height - 64)) < 1) {
            return prev;
        }
        return { 
          width: rect.width - 64, // Subtract padding
          height: rect.height - 64 
        };
      });
    }
  }, []);

  // Empty State
  if (!localFolder) {
    return (
      <div className="h-screen bg-gray-50 flex flex-col items-center justify-center p-10">
        <button onClick={onBack} className="absolute top-10 left-10 text-gray-600 hover:text-gray-900">
          ← Back
        </button>

        <div className="text-center max-w-lg">
          <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center mx-auto mb-8 shadow-lg">
            <FolderOpen className="w-12 h-12 text-gray-400" />
          </div>

          <h1 className="text-4xl font-bold text-gray-900 mb-4">Photo Sorter</h1>
          <p className="text-gray-600 mb-8">Select a folder to start sorting your photos</p>

          <button
            onClick={handlePickFolder}
            disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white px-8 py-4 rounded-lg font-medium transition-colors"
          >
            {loading ? 'Loading...' : 'Select Folder'}
          </button>
        </div>
      </div>
    );
  }

  // Help Modal
  const renderHelpModal = () => (
    showHelp && (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-gray-900">Keyboard Shortcuts</h2>
            <button onClick={() => setShowHelp(false)} className="text-gray-400 hover:text-gray-600">
              <X className="w-5 h-5" />
            </button>
          </div>
          
          <div className="space-y-2">
            {[
              { key: '← →', desc: 'Previous/Next photo' },
              { key: 'Space', desc: 'Select/Unselect' },
              { key: 'Enter', desc: 'Select & Next' },
              { key: 'G', desc: 'Grid view' },
              { key: 'P', desc: 'Preview mode' },
              { key: 'F', desc: 'Auto-fit image' },
              { key: 'A', desc: 'Toggle auto-move' },
              { key: 'Ctrl+Z', desc: 'Zoom (50% → 100% → 200%)' },
              { key: 'R', desc: 'Rotate 90°' },
              { key: 'H', desc: 'Show help' },
            ].map(({ key, desc }) => (
              <div key={key} className="flex justify-between py-2 border-b border-gray-100">
                <span className="font-mono text-sm bg-gray-100 px-2 py-1 rounded">{key}</span>
                <span className="text-sm text-gray-600">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  );

  return (
    <div className="h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-lg">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <FolderOpen className="w-5 h-5 text-gray-400" />
              <div>
                <div className="text-xs text-gray-500 uppercase">Folder</div>
                <div className="text-sm font-medium truncate max-w-xs">
                  {localFolder.split('\\').pop() || localFolder}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-center">
              <div className="text-xs text-gray-500">Selected</div>
              <div className="text-xl font-bold text-blue-600">{selectedNames.size}</div>
            </div>
            <div className="text-center">
              <div className="text-xs text-gray-500">Progress</div>
              <div className="text-xl font-bold">{filteredFiles.length > 0 ? currentIndex + 1 : 0}/{filteredFiles.length}</div>
            </div>
            <button
              onClick={handleExport}
              disabled={selectedNames.size === 0}
              className="bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white px-6 py-2 rounded-lg font-medium transition-colors"
            >
              Move Selected ({selectedNames.size})
            </button>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border-b border-gray-200 px-6 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode(viewMode === 'preview' ? 'grid' : 'preview')}
              className={`p-2 rounded-lg ${viewMode === 'preview' ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-600'}`}
            >
              {viewMode === 'preview' ? <Eye className="w-4 h-4" /> : <Grid className="w-4 h-4" />}
            </button>
            
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search files..."
                className="pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm w-64"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm"
            >
              <option value="name">Sort by Name</option>
              <option value="date">Sort by Date</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={refreshFolder}
              disabled={isRefreshing}
              className="p-2 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 rounded-lg"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            
            <button
              onClick={() => setAutoMoveEnabled(!autoMoveEnabled)}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                autoMoveEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
              }`}
            >
              Auto-Move: {autoMoveEnabled ? 'ON' : 'OFF'}
            </button>
            
            <button
              onClick={() => setShowHelp(true)}
              className="p-2 bg-gray-100 hover:bg-gray-200 rounded-lg"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {viewMode === 'preview' ? (
          /* Preview Mode */
          <div className="flex-1 flex">
            {/* Filmstrip */}
            {filmstripVisible && (
              <div className="w-16 bg-gray-900 border-r border-gray-800 overflow-y-auto">
                <div className="p-1 space-y-1">
                  {filteredFiles.map((file, index) => (
                    <div
                      key={file.name}
                      onClick={() => goToIndex(index)}
                      className={`relative aspect-square bg-gray-800 rounded cursor-pointer ${
                        index === currentIndex ? 'ring-2 ring-blue-500' : ''
                      } ${selectedNames.has(file.name) ? 'ring-2 ring-green-500' : ''}`}
                    >
                      <img
                        src={file.url}
                        alt={file.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      {index === currentIndex && (
                        <div className="absolute inset-0 bg-blue-500/20" />
                      )}
                      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-1">
                        <span className="text-white text-xs font-bold">{index + 1}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Area */}
            <div className="flex-1 flex flex-col">
              <div className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button onClick={handlePrev} className="p-2 hover:bg-gray-100 rounded-lg">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button onClick={handleNext} className="p-2 hover:bg-gray-100 rounded-lg">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setFilmstripVisible(!filmstripVisible)}
                    className={`p-2 rounded-lg ${filmstripVisible ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-600'}`}
                  >
                    <Grid className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button onClick={zoomOut} className="p-2 hover:bg-gray-100 rounded-lg">
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-medium min-w-12 text-center">
                    {Math.round(zoomLevel * 100)}%
                  </span>
                  <button onClick={zoomIn} className="p-2 hover:bg-gray-100 rounded-lg">
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button onClick={resetImageControls} className="p-2 hover:bg-gray-100 rounded-lg" title="Auto-fit (F)">
                    <Grid className="w-4 h-4" />
                  </button>
                  <button onClick={rotateRight} className="p-2 hover:bg-gray-100 rounded-lg">
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button onClick={resetImageControls} className="p-2 hover:bg-gray-100 rounded-lg">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div 
                className="flex-1 bg-gray-100 flex items-center justify-center p-4 relative overflow-hidden"
                ref={containerRef}
              >
                {currentFile && (
                  <div className="relative w-full h-full flex items-center justify-center">
                    {imageLoading && (
                      <div className="absolute inset-0 flex items-center justify-center z-10">
                        <div className="w-16 h-16 border-4 border-gray-200 border-t-gray-600 rounded-full animate-spin"></div>
                      </div>
                    )}
                    
                    {imageError ? (
                      <div className="text-center p-8 bg-white rounded-lg shadow-lg max-w-md">
                        <X className="w-16 h-16 text-red-500 mx-auto mb-4" />
                        <h3 className="text-lg font-bold text-gray-900 mb-2">Image Error</h3>
                        <p className="text-sm text-gray-600 mb-4">{imageError}</p>
                        <button 
                          onClick={() => {
                            setImageError(null);
                            setImageLoading(true);
                          }}
                          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium"
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <img
                        key={currentFile.url}
                        src={currentFile.url}
                        onLoad={(e) => {
                          setImageLoading(false);
                          const img = e.target as HTMLImageElement;
                          setImageDimensions({ 
                            width: img.naturalWidth, 
                            height: img.naturalHeight 
                          });
                        }}
                        onError={() => {
                          setImageLoading(false);
                          setImageError(`Failed to load: ${currentFile.name}`);
                        }}
                        className={`max-w-full max-h-full object-contain shadow-xl transition-transform duration-200 ease-out ${
                          imageLoading ? 'opacity-0' : 'opacity-100'
                        } ${isSelected ? 'ring-4 ring-blue-500' : ''}`}
                        style={{
                          transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
                        }}
                      />
                    )}
                    
                    {/* File Info */}
                    <div className="absolute top-4 left-4 bg-white/90 backdrop-blur px-3 py-2 rounded-lg shadow">
                      <div className="text-xs font-bold text-gray-800 truncate max-w-xs">
                        {currentFile.name}
                      </div>
                      {currentFile.size && (
                        <div className="text-xs text-gray-600">
                          {(currentFile.size / 1024 / 1024).toFixed(1)} MB
                        </div>
                      )}
                      {imageDimensions.width > 0 && (
                        <div className="text-xs text-gray-500">
                          {imageDimensions.width} × {imageDimensions.height}
                        </div>
                      )}
                    </div>

                    {/* Auto-Move Indicator */}
                    {autoMoveEnabled && (
                      <div className="absolute top-4 right-4 bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-medium">
                        AUTO-MOVE ON
                      </div>
                    )}

                    {/* Selection Indicator */}
                    {isSelected && (
                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-blue-600 p-4 rounded-full shadow-xl">
                        <Check className="w-8 h-8 text-white" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Grid View */
          <div className="flex-1 bg-gray-100 p-6 overflow-y-auto">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
              {filteredFiles.map((file, index) => (
                <div
                  key={file.name}
                  onClick={() => {
                    goToIndex(index);
                    setViewMode('preview');
                  }}
                  className={`relative aspect-square bg-white rounded-lg overflow-hidden cursor-pointer shadow-md hover:shadow-lg transition-shadow ${
                    selectedNames.has(file.name) ? 'ring-2 ring-green-500' : ''
                  }`}
                >
                  <img
                    src={file.url}
                    alt={file.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-2">
                    <p className="text-white text-xs truncate">{file.name}</p>
                  </div>
                  
                  {selectedNames.has(file.name) && (
                    <div className="absolute top-2 right-2 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                      <Check className="w-4 h-4 text-white" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Help Modal */}
      {renderHelpModal()}
    </div>
  );
};

export default ManualSorter;