
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { firebaseService } from '../services/firebase';
import { driveService } from '../services/driveService';
import { fileSorterService } from '../services/fileSorter';
import { ClientData, PhotoSession, SessionStatus, ChatMessage, DriveHistoryEntry } from '../types/index';
import { showNotification } from '../utils/notifications';
import { showToast } from '../utils/toast';

const AppLogo = () => (
  <svg className="w-8 h-8 text-stone-900" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 4C8 2.89543 8.89543 2 10 2H18C19.1046 2 20 2.89543 20 4V14C20 15.1046 19.1046 16 18 16H10C8.89543 16 8 15.1046 8 14V4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M4 8H6V18C6 19.1046 6.89543 20 8 20H16V22C16 23.1046 15.1046 24 14 24H6C4.89543 24 4 23.1046 4 22V8Z" fill="currentColor" fillOpacity="0.2"/>
    <path d="M4 8H14C15.1046 8 16 8.89543 16 10V20C16 21.1046 15.1046 22 14 22H6C4.89543 22 4 21.1046 4 20V10C4 8.89543 4.89543 8 6 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const getTimeRemaining = (expiryDate: number) => {
  const diff = expiryDate - Date.now();
  if (diff <= 0) return "EXPIRED";
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  if (days > 0) return `${days} Hari Lagi`;
  return `${hours} Jam Lagi`;
};

const AdminDashboard: React.FC<{ onLogout: () => void, onOpenManualSorter: () => void }> = ({ onLogout, onOpenManualSorter }) => {
  const [clients, setClients] = useState<ClientData[]>([]);
  const [sessions, setSessions] = useState<PhotoSession[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<PhotoSession | null>(null);
  const [loadingAction, setLoadingAction] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [isFloatingChatOpen, setIsFloatingChatOpen] = useState(false);
  const [localSourcePath, setLocalSourcePath] = useState('');
  const [editedDriveUrl, setEditedDriveUrl] = useState('');
  const [sortProgress, setSortProgress] = useState<{ id: string, percent: number, file: string, movedCount: number } | null>(null);
  const [activeDashboardTab, setActiveDashboardTab] = useState<'active' | 'expired'>('active');
  const [projectSearch, setProjectSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'submitted' | 'confirmed' | 'editing' | 'edited'>('all');
  const [sortMode, setSortMode] = useState<'default' | 'baru_submit' | 'unread'>('default');

  const isDesktopAdmin = typeof (window as any).electron !== 'undefined';

  const [newClient, setNewClient] = useState({ client_name: '', event_date: '', email: '', phone: '', service_type: 'Session' });
  const [driveUrl, setDriveUrl] = useState('');
  const [maxSelection, setMaxSelection] = useState(50);
  const [expiryDays, setExpiryDays] = useState(30);
  
  const chatEndRef = useRef<HTMLDivElement>(null);
  const clientsRef = useRef<ClientData[]>([]);
  const lastUnreadTotalRef = useRef(0);
  const deleteConfirmUntilRef = useRef<Record<string, number>>({});
  const lastClientMsgTsRef = useRef<Record<string, number>>({});
  const settings = firebaseService.getSettings();

  useEffect(() => {
    clientsRef.current = clients;
  }, [clients]);

  useEffect(() => {
    loadData();
    const unsubSessions = firebaseService.subscribeToSessions((nextSessions) => {
      setSessions(nextSessions);

      // Notify admin when a client sends a new message
      for (const s of nextSessions) {
        const messages = s.messages || [];
        const latestClient = [...messages]
          .filter(m => m.sender === 'client')
          .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
          .at(-1);

        if (!latestClient || typeof latestClient.timestamp !== 'number') continue;

        const lastTs = lastClientMsgTsRef.current[s.id] || 0;
        if (latestClient.timestamp > lastTs) {
          lastClientMsgTsRef.current = { ...lastClientMsgTsRef.current, [s.id]: latestClient.timestamp };

          // Only notify if message is still unread (client -> admin)
          if (!latestClient.read) {
            const clientName = clientsRef.current.find(c => c.id === s.client_id)?.client_name || s.access_code || 'Client';
            showNotification(`Pesan baru: ${clientName}`, { body: latestClient.text, tag: `client-msg-${s.id}` });
          }
        }
      }
    });

    return () => {
      try {
        unsubSessions?.();
      } catch (e) {
        // noop
      }
    };
  }, []);

  useEffect(() => {
    if (selectedProject) {
      const unsub = firebaseService.subscribeToSession(selectedProject.id, (updated) => {
        setSelectedProject(updated);
        setSessions(prev => prev.map(s => s.id === updated.id ? updated : s));
        
        // Auto-mark messages as read if the project modal is open
        if (updated.messages) {
          firebaseService.markMessagesAsRead(updated.id, 'admin', updated.messages);
        }
      });
      return () => unsub();
    }
  }, [selectedProject?.id]);

  useEffect(() => {
    if (!selectedProject) return;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedProject?.messages]);

  const sendAdminChat = async () => {
    if (!selectedProject) return;
    const text = chatInput.trim();
    if (!text) return;
    await firebaseService.sendMessage(selectedProject.id, { sender: 'admin', text, timestamp: Date.now() });
    setChatInput('');
  };

  const loadData = async () => {
    try {
      const [cData, sData] = await Promise.all([
        firebaseService.getClients(),
        firebaseService.getSessions()
      ]);
      setClients(cData);
      setSessions(sData);
    } catch (err) { console.error(err); }
  };

  const setExpiryDaysSafe = (next: number) => {
    const val = Number.isFinite(next) ? next : 30;
    const clamped = Math.max(1, Math.min(365, Math.round(val)));
    setExpiryDays(clamped);
  };

  const handleCreateSession = async () => {
    if (!newClient.client_name || !driveUrl || !newClient.event_date) {
      showToast('Mohon lengkapi data.');
      return;
    }
    const folderId = driveService.getFolderIdFromUrl(driveUrl);
    if (!folderId) {
      showToast('Link Drive tidak valid.');
      return;
    }

    setLoadingAction(true);
    try {
      if (!Number.isFinite(expiryDays) || expiryDays < 1) {
        showToast('Masa berlaku tidak valid. Minimal 1 hari.');
        setLoadingAction(false);
        return;
      }
      const driveFiles = await driveService.fetchFolderContents(folderId, settings.google_api_key);
      const client = await firebaseService.addClient({ ...newClient, order_id: `SA-${Math.random().toString(36).substr(2, 5).toUpperCase()}` });
      await firebaseService.createSession({ access_code: Math.random().toString(36).substring(2, 7).toUpperCase(), client_id: client.id, drive_folder_id: folderId, max_selection: maxSelection, drive_files: driveFiles }, expiryDays);
      setIsModalOpen(false);
      showToast("Project baru diaktifkan!");
      loadData();
    } catch (err: any) {
      showToast(err?.message || 'Gagal membuat project.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handlePushEditedFolder = async () => {
    if (!selectedProject || !editedDriveUrl) {
      showToast('Masukkan link Drive.');
      return;
    }
    const folderId = driveService.getFolderIdFromUrl(editedDriveUrl);
    if (!folderId) {
      showToast('Link Drive tidak valid.');
      return;
    }
    setLoadingAction(true);
    try {
      const files = await driveService.fetchFolderContents(folderId, settings.google_api_key);
      await firebaseService.addEditedFolder(selectedProject.id, folderId, files, editedDriveUrl);
      showToast("Hasil edit telah dipublish.");
      setEditedDriveUrl('');
    } catch (err: any) {
      showToast(err?.message || 'Gagal publish hasil edit.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleAutoSortFromDetail = async () => {
    if (!selectedProject || !localSourcePath) {
      showToast('Pilih path lokal.');
      return;
    }

    // Map selected IDs to filenames using drive_files
    const selectedIds = new Set(selectedProject.selected_files || []);
    let filenamesToMove: string[] = [];

    if (selectedProject.drive_files && selectedProject.drive_files.length > 0) {
      filenamesToMove = selectedProject.drive_files
        .filter(f => selectedIds.has(f.fileId))
        .map(f => f.name);
    } else {
      // Fallback: assume they might be filenames if drive_files is missing
      // or if we can't map them. This handles legacy data or edge cases.
      filenamesToMove = selectedProject.selected_files || [];
    }

    if (filenamesToMove.length === 0) {
      showToast('Tidak ada file yang dipilih atau data file tidak ditemukan.');
      return;
    }

    setSortProgress({ id: selectedProject.id, percent: 0, file: 'Processing...', movedCount: 0 });
    try {
      const result = await fileSorterService.autoSort(localSourcePath, filenamesToMove, (p) => setSortProgress(prev => prev ? {...prev, ...p} : null));
      if (result.success) {
        await firebaseService.updateSessionStatus(selectedProject.id, SessionStatus.CONFIRMED);
        showToast(`Berhasil memindahkan ${result.moved} file. File asli telah dihapus dari folder sumber.`);
      } else {
        showToast(`Gagal menyortir: ${result.error || 'Unknown error'}`);
      }
    } catch (error: any) {
      showToast(`Error: ${error.message || 'Terjadi kesalahan saat menyortir'}`);
    } finally { 
      setSortProgress(null); 
    }
  };

  const handleDeleteProject = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    const until = deleteConfirmUntilRef.current[id] || 0;
    if (until < now) {
      deleteConfirmUntilRef.current = { ...deleteConfirmUntilRef.current, [id]: now + 4000 };
      showToast('Klik Delete sekali lagi untuk konfirmasi (4 detik).');
      return;
    }
    try {
      await firebaseService.deleteSession(id);
      showToast("Project berhasil dihapus.");
      loadData();
    } catch (err) {
      showToast('Gagal menghapus project.');
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied to clipboard!");
    } catch (err) {
      showToast('Gagal menyalin.');
    }
  };

  const pasteFromClipboard = async (setter: (val: string) => void) => {
    try {
      const text = await navigator.clipboard.readText();
      setter(text);
      showToast("Pasted!");
    } catch (err) {
      showToast('Gagal menempel data. Pastikan izin clipboard aktif.');
    }
  };

  const filteredSessions = sessions.filter(s => {
    const isExpired = Date.now() > s.expiry_date;
    return activeDashboardTab === 'active' ? !isExpired : isExpired;
  });

  const searchQ = projectSearch.trim().toLowerCase();
  const getLastClientMessageTs = (session: PhotoSession) => {
    const msgs = (session.messages || []).filter(m => m.sender === 'client');
    if (msgs.length === 0) return 0;
    return msgs.reduce((max, m) => Math.max(max, m.timestamp || 0), 0);
  };

  const byStatus = statusFilter === 'all' ? filteredSessions : filteredSessions.filter(s => s.status === statusFilter);

  const searched = searchQ
    ? byStatus.filter(s => {
        const clientName = (clients.find(c => c.id === s.client_id)?.client_name || '').toLowerCase();
        const accessCode = (s.access_code || '').toLowerCase();
        const status = (s.status || '').toLowerCase();
        return clientName.includes(searchQ) || accessCode.includes(searchQ) || status.includes(searchQ);
      })
    : byStatus;

  const visibleSessions = [...searched].sort((a, b) => {
    if (sortMode === 'unread') {
      const ua = getUnreadCount(a);
      const ub = getUnreadCount(b);
      if (ub !== ua) return ub - ua;
      return getLastClientMessageTs(b) - getLastClientMessageTs(a);
    }

    if (sortMode === 'baru_submit') {
      const as = a.status === 'submitted' ? 1 : 0;
      const bs = b.status === 'submitted' ? 1 : 0;
      if (bs !== as) return bs - as;
      return getLastClientMessageTs(b) - getLastClientMessageTs(a);
    }

    return getLastClientMessageTs(b) - getLastClientMessageTs(a);
  });

  const getStatusLabel = (status: string) => {
    switch(status) {
      case 'open': return 'MENUNGGU SORTIR';
      case 'submitted': return 'KLIEN SELESAI';
      case 'confirmed': return 'SORTED';
      case 'editing': return 'RETURNING';
      case 'edited': return 'DONE (EDITED)';
      default: return status.toUpperCase();
    }
  };

  const getUnreadCount = (session: PhotoSession) => {
    return session.messages?.filter(m => m.sender === 'client' && !m.read).length || 0;
  };

  const unreadTotal = useMemo(() => {
    return sessions.reduce((sum, s) => sum + getUnreadCount(s), 0);
  }, [sessions]);

  const sessionsWithUnread = useMemo(() => {
    return sessions
      .filter(s => getUnreadCount(s) > 0)
      .sort((a, b) => getLastClientMessageTs(b) - getLastClientMessageTs(a));
  }, [sessions, sortMode, statusFilter, projectSearch]);

  useEffect(() => {
    if (unreadTotal > lastUnreadTotalRef.current) {
      setIsFloatingChatOpen(true);
    }
    lastUnreadTotalRef.current = unreadTotal;
  }, [unreadTotal]);

  return (
    <div className="flex h-screen bg-[#FAFAFA] overflow-hidden">
      <aside className="w-80 bg-white border-r border-stone-100 flex flex-col p-10 shrink-0">
        <div className="mb-16">
          <div className="flex items-center gap-3 mb-2">
            <AppLogo />
            <h1 className="text-xl font-black tracking-tighter text-stone-900">Sortir App</h1>
          </div>
          <p className="text-[8px] font-bold text-stone-400 uppercase tracking-[0.4em] ml-11">Studio Dashboard</p>
        </div>
        
        <button onClick={() => setIsModalOpen(true)} className="w-full py-4 bg-stone-900 text-white rounded-2xl font-bold text-[10px] uppercase tracking-widest shadow-xl mb-12">New Session</button>
        
        <nav className="flex-1 space-y-2">
           <button onClick={() => setActiveDashboardTab('active')} className={`w-full flex items-center justify-between px-6 py-4 rounded-2xl font-bold text-[10px] uppercase tracking-widest ${activeDashboardTab === 'active' ? 'bg-stone-50 text-stone-900' : 'text-stone-400'}`}>Active <span className="opacity-40">{sessions.filter(s => Date.now() <= s.expiry_date).length}</span></button>
           <button onClick={() => setActiveDashboardTab('expired')} className={`w-full flex items-center justify-between px-6 py-4 rounded-2xl font-bold text-[10px] uppercase tracking-widest ${activeDashboardTab === 'expired' ? 'bg-stone-50 text-stone-900' : 'text-stone-400'}`}>Expired <span className="opacity-40">{sessions.filter(s => Date.now() > s.expiry_date).length}</span></button>
           <div className="h-px bg-stone-50 my-4 mx-4"></div>
           <button
             onClick={() => {
               if (!isDesktopAdmin) {
                 showToast('Local Sorter hanya tersedia di Desktop Admin App');
                 return;
               }
               onOpenManualSorter();
             }}
             className={`w-full flex items-center gap-3 px-6 py-4 rounded-2xl font-bold text-[10px] uppercase tracking-widest ${isDesktopAdmin ? 'text-stone-400 hover:text-stone-900' : 'text-stone-200 cursor-not-allowed'}`}
             type="button"
           >
             Local Sorter
             {!isDesktopAdmin && (
               <span className="ml-auto text-[8px] font-black uppercase tracking-widest text-stone-200">Desktop only</span>
             )}
           </button>
        </nav>
        
        <button onClick={onLogout} className="text-stone-300 hover:text-red-400 text-[9px] font-bold uppercase tracking-[0.4em] transition-colors mt-auto">Sign Out</button>
      </aside>

      <main className="flex-1 overflow-y-auto p-12 custom-scroll">
        <div className="max-w-6xl mx-auto space-y-12">
          <header>
             <h2 className="text-3xl font-black tracking-tight text-stone-900 capitalize">{activeDashboardTab} Workflow</h2>
             <p className="text-[9px] font-bold text-stone-400 uppercase tracking-widest mt-2">Daftar project fotography yang sedang berjalan</p>
          </header>

          <div className="bg-white rounded-[2.5rem] border border-stone-100 p-6">
            <div className="flex items-center gap-3">
              <input
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder="Cari project: nama klien / kode / status..."
                className="flex-1 bg-stone-50 border border-stone-100 px-6 py-4 rounded-2xl outline-none font-bold"
              />
              {projectSearch.trim().length > 0 && (
                <button
                  onClick={() => setProjectSearch('')}
                  className="px-6 py-4 bg-stone-50 hover:bg-stone-900 hover:text-white rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all"
                  type="button"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${statusFilter === 'all' ? 'bg-stone-900 text-white' : 'bg-stone-50 text-stone-500 hover:bg-stone-100'}`}
                type="button"
              >
                All
              </button>
              <button
                onClick={() => setStatusFilter('open')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${statusFilter === 'open' ? 'bg-stone-900 text-white' : 'bg-stone-50 text-stone-500 hover:bg-stone-100'}`}
                type="button"
              >
                Open
              </button>
              <button
                onClick={() => setStatusFilter('submitted')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${statusFilter === 'submitted' ? 'bg-stone-900 text-white' : 'bg-stone-50 text-stone-500 hover:bg-stone-100'}`}
                type="button"
              >
                Submitted
              </button>
              <button
                onClick={() => setStatusFilter('confirmed')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${statusFilter === 'confirmed' ? 'bg-stone-900 text-white' : 'bg-stone-50 text-stone-500 hover:bg-stone-100'}`}
                type="button"
              >
                Confirmed
              </button>
              <button
                onClick={() => setStatusFilter('editing')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${statusFilter === 'editing' ? 'bg-stone-900 text-white' : 'bg-stone-50 text-stone-500 hover:bg-stone-100'}`}
                type="button"
              >
                Editing
              </button>
              <button
                onClick={() => setStatusFilter('edited')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${statusFilter === 'edited' ? 'bg-stone-900 text-white' : 'bg-stone-50 text-stone-500 hover:bg-stone-100'}`}
                type="button"
              >
                Edited
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setSortMode('default')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${sortMode === 'default' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
                type="button"
              >
                Default
              </button>
              <button
                onClick={() => setSortMode('baru_submit')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${sortMode === 'baru_submit' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
                type="button"
              >
                Baru Submit
              </button>
              <button
                onClick={() => setSortMode('unread')}
                className={`px-4 py-2 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${sortMode === 'unread' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
                type="button"
              >
                Unread Messages
              </button>
            </div>

            {projectSearch.trim().length > 0 && (
              <p className="text-[9px] font-bold text-stone-400 uppercase tracking-widest mt-3">Menampilkan {visibleSessions.length} hasil</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6">
            {visibleSessions.length === 0 && (
              <div className="bg-white rounded-[2.5rem] border border-stone-100 p-10 text-center">
                <h3 className="text-xl font-black tracking-tight text-stone-900">Tidak ada data</h3>
                <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mt-3">
                  {projectSearch.trim().length > 0 ? 'Coba kata kunci lain.' : 'Belum ada project di tab ini.'}
                </p>
              </div>
            )}

            {visibleSessions.map(session => {
              const client = clients.find(c => c.id === session.client_id);
              const unreadCount = getUnreadCount(session);
              const showUnreadPriority = sortMode === 'unread' && unreadCount > 0;
              const showSubmitPriority = sortMode === 'baru_submit' && session.status === 'submitted';
              return (
                <div key={session.id} className="bg-white rounded-[2.5rem] border border-stone-100 p-8 flex items-center justify-between soft-shadow group hover:border-stone-200 transition-all relative">
                   {unreadCount > 0 && (
                      <div className="absolute top-6 left-6 w-3 h-3 bg-rose-500 rounded-full border-2 border-white animate-pulse"></div>
                   )}
                   <div className="flex-1">
                      <div className="flex items-center gap-4 mb-4">
                         <h3 className="text-2xl font-black tracking-tighter text-stone-900">{client?.client_name || '...'}</h3>
                         <span className={`px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest ${session.status === 'submitted' ? 'bg-emerald-50 text-emerald-600' : 'bg-stone-50 text-stone-400'}`}>
                            {getStatusLabel(session.status)}
                         </span>
                         {showSubmitPriority && (
                           <span className="bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest">
                             Baru Submit
                           </span>
                         )}
                         {showUnreadPriority && (
                           <span className="bg-rose-50 text-rose-700 px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest">
                             Prioritas Unread
                           </span>
                         )}
                         {unreadCount > 0 && (
                            <span className="bg-rose-50 text-rose-600 px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest">
                               {unreadCount} Pesan Baru
                            </span>
                         )}
                      </div>
                      <div className="flex items-center gap-8 text-[9px] font-bold text-stone-400 uppercase tracking-widest">
                         <div><span className="text-stone-900">{session.selected_files.length}</span> / {session.max_selection} Dipilih</div>
                         <div className="flex items-center gap-2">
                            Kode: <span className="text-stone-900">{session.access_code}</span>
                            <button onClick={() => copyToClipboard(session.access_code)} className="opacity-0 group-hover:opacity-100 text-stone-300 hover:text-stone-900 transition-all"><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg></button>
                         </div>
                         <div>{getTimeRemaining(session.expiry_date)}</div>
                      </div>
                   </div>
                   <div className="flex items-center gap-4">
                      <button onClick={(e) => handleDeleteProject(session.id, e)} className="p-4 text-stone-200 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                      <button onClick={() => setSelectedProject(session)} className="bg-stone-50 text-stone-900 px-8 py-4 rounded-xl text-[10px] font-bold uppercase tracking-widest hover:bg-stone-900 hover:text-white transition-all">Manage</button>
                   </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* Floating Chat (Facebook-like) */}
      <div className="fixed bottom-6 right-6 z-[120]">
        {isFloatingChatOpen && (
          <div className="mb-3 w-[320px] bg-white rounded-2xl shadow-2xl border border-stone-100 overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-black text-stone-900 uppercase tracking-widest">Chats</p>
                <p className="text-[11px] text-stone-500">Klik untuk buka project</p>
              </div>
              <button
                onClick={() => setIsFloatingChatOpen(false)}
                className="w-9 h-9 rounded-full bg-stone-50 hover:bg-stone-100 flex items-center justify-center text-stone-500"
                type="button"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="max-h-[320px] overflow-y-auto custom-scroll">
              {sessionsWithUnread.length === 0 && (
                <div className="p-6 text-sm text-stone-500">Tidak ada pesan baru.</div>
              )}

              {sessionsWithUnread.map(s => {
                const client = clients.find(c => c.id === s.client_id);
                const unread = getUnreadCount(s);
                const lastTs = getLastClientMessageTs(s);
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSelectedProject(s);
                      setIsFloatingChatOpen(false);
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-stone-50 border-b border-stone-50"
                    type="button"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-stone-900 truncate">{client?.client_name || '...'}</p>
                        <p className="text-[11px] text-stone-500 truncate">{s.access_code} • {new Date(lastTs || Date.now()).toLocaleString()}</p>
                      </div>
                      <div className="shrink-0">
                        <span className="inline-flex items-center justify-center min-w-7 h-7 px-2 rounded-full bg-rose-500 text-white text-xs font-bold">
                          {unread}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          onClick={() => setIsFloatingChatOpen(v => !v)}
          className="relative w-14 h-14 rounded-full bg-stone-900 text-white shadow-2xl flex items-center justify-center hover:bg-black transition-colors"
          type="button"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h8m-8 4h5m8 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {unreadTotal > 0 && (
            <span className="absolute -top-1 -right-1 min-w-6 h-6 px-2 rounded-full bg-rose-500 text-white text-[11px] font-black flex items-center justify-center">
              {unreadTotal}
            </span>
          )}
        </button>
      </div>

      {/* Detail Modal */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm animate-in fade-in duration-300">
           <div className="w-full h-[90vh] max-w-7xl bg-white rounded-[3rem] shadow-2xl flex overflow-hidden relative">
              <button onClick={() => setSelectedProject(null)} className="absolute top-8 right-8 z-50 p-2 bg-stone-50 rounded-full text-stone-400 hover:text-stone-900"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg></button>
              
              <div className="flex-1 overflow-y-auto p-12 border-r border-stone-100 custom-scroll">
                 <h2 className="text-4xl font-black tracking-tighter text-stone-900 mb-12">{clients.find(c => c.id === selectedProject.client_id)?.client_name}</h2>
                 
                 <div className="grid grid-cols-2 gap-8 mb-12">
                    <div className="bg-stone-50 p-8 rounded-3xl relative group">
                       <span className="text-[8px] font-black text-stone-400 uppercase tracking-widest block mb-2">Akses Klien</span>
                       <div className="flex items-center justify-between">
                          <span className="text-2xl font-black text-stone-900 tracking-widest">{selectedProject.access_code}</span>
                          <button onClick={() => copyToClipboard(selectedProject.access_code)} className="text-stone-300 hover:text-stone-900"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg></button>
                       </div>
                    </div>
                    <div className="bg-stone-50 p-8 rounded-3xl">
                       <span className="text-[8px] font-black text-stone-400 uppercase tracking-widest block mb-2">Pilihan Klien</span>
                       <span className="text-2xl font-black text-stone-900">{selectedProject.selected_files.length} Foto Terpilih</span>
                    </div>
                 </div>

                 <div className="bg-white border border-stone-100 rounded-[2.5rem] p-8 mb-12">
                   <div className="flex items-center justify-between gap-4">
                     <div>
                       <h4 className="text-[10px] font-black text-stone-900 uppercase tracking-widest">List Nama File Terpilih</h4>
                       <p className="text-[11px] text-stone-500 mt-1">Untuk retouch / export / QC</p>
                     </div>
                     <button
                       onClick={() => {
                         const idSet = new Set(selectedProject.selected_files || []);
                         const names = (selectedProject.drive_files || [])
                           .filter(f => idSet.has(f.fileId))
                           .map(f => f.name)
                           .filter(Boolean);
                         copyToClipboard(names.join('\n'));
                       }}
                       className="px-4 py-3 bg-stone-50 hover:bg-stone-900 hover:text-white rounded-2xl text-[10px] font-bold uppercase tracking-widest transition-all"
                       type="button"
                     >
                       Copy Names
                     </button>
                   </div>

                   <div className="mt-6 max-h-56 overflow-y-auto custom-scroll">
                     {selectedProject.selected_files.length === 0 && (
                       <div className="text-sm text-stone-500 py-6">Belum ada pilihan dari client.</div>
                     )}

                     {selectedProject.selected_files.length > 0 && (() => {
                       const idSet = new Set(selectedProject.selected_files || []);
                       const items = (selectedProject.drive_files || [])
                         .filter(f => idSet.has(f.fileId))
                         .map(f => ({ id: f.fileId, name: f.name }));

                       return (
                         <div className="space-y-2">
                           {items.map((it, idx) => (
                             <div key={it.id} className="flex items-center justify-between gap-4 bg-stone-50 rounded-2xl px-4 py-3">
                               <div className="min-w-0">
                                 <p className="text-[11px] font-bold text-stone-900 truncate">{idx + 1}. {it.name}</p>
                               </div>
                               <button
                                 onClick={() => copyToClipboard(it.name)}
                                 className="text-stone-300 hover:text-stone-900"
                                 type="button"
                               >
                                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                                 </svg>
                               </button>
                             </div>
                           ))}
                         </div>
                       );
                     })()}
                   </div>
                 </div>

                 <div className="space-y-8">
                    <div className="bg-indigo-50/50 p-10 rounded-[2.5rem] border border-indigo-100">
                       <h4 className="text-[10px] font-black text-indigo-900 uppercase tracking-widest mb-6">Step 1: Sortir RAW Lokal</h4>
                       <div className="flex gap-4 mb-4">
                          <input placeholder="Path folder RAW lokal..." value={localSourcePath} onChange={(e) => setLocalSourcePath(e.target.value)} className="flex-1 bg-white border border-indigo-100 px-6 py-4 rounded-2xl text-sm outline-none" />
                          <button onClick={() => pasteFromClipboard(setLocalSourcePath)} className="bg-white border border-indigo-100 p-4 rounded-2xl text-indigo-400 hover:text-indigo-900"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></button>
                          <button onClick={async () => setLocalSourcePath(await fileSorterService.pickLocalFolder() || '')} className="bg-white border border-indigo-100 p-4 rounded-2xl"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2H6l-2-2H5a2 2 0 00-2 2z" /></svg></button>
                       </div>
                       <button onClick={handleAutoSortFromDetail} className="w-full bg-indigo-600 text-white py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg hover:bg-indigo-700 transition-all">Generate Sorted Folder</button>
                    </div>

                    <div className="bg-emerald-50/50 p-10 rounded-[2.5rem] border border-emerald-100">
                       <h4 className="text-[10px] font-black text-emerald-900 uppercase tracking-widest mb-6">Step 2: Upload Hasil Retouch</h4>
                       <div className="flex gap-4 mb-4">
                          <input placeholder="Link Drive folder hasil edit..." value={editedDriveUrl} onChange={(e) => setEditedDriveUrl(e.target.value)} className="flex-1 bg-white border border-emerald-100 px-6 py-4 rounded-2xl text-sm outline-none" />
                          <button onClick={() => pasteFromClipboard(setEditedDriveUrl)} className="bg-white border border-emerald-100 p-4 rounded-2xl text-emerald-400 hover:text-emerald-900"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></button>
                       </div>
                       <button onClick={handlePushEditedFolder} className="w-full bg-emerald-600 text-white py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg hover:bg-emerald-700">Publish ke Klien</button>
                    </div>
                 </div>
              </div>

              <div className="w-96 bg-stone-50 flex flex-col">
                 <div className="px-6 py-4 border-b border-stone-100 bg-gradient-to-r from-stone-50 to-white flex items-center justify-between">
                   <div>
                     <h4 className="text-[10px] font-black text-stone-900 uppercase tracking-widest">Chat Support</h4>
                     <p className="text-[11px] text-emerald-600 font-medium">Real-time messaging</p>
                   </div>
                   <div className="text-[10px] text-stone-400 font-bold uppercase tracking-widest">{selectedProject.access_code}</div>
                 </div>

                 <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-gradient-to-b from-white to-stone-50/30 custom-scroll">
                    {(selectedProject.messages || []).length === 0 && (
                      <div className="text-center py-12">
                        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-stone-100 flex items-center justify-center">
                          <svg className="w-8 h-8 text-stone-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                          </svg>
                        </div>
                        <p className="text-sm font-medium text-stone-900 mb-1">No messages yet</p>
                        <p className="text-xs text-stone-500">Start a conversation with your client</p>
                      </div>
                    )}

                    {(selectedProject.messages || []).map((msg, i) => {
                      const mine = msg.sender === 'admin';
                      const ts = typeof msg.timestamp === 'number' ? new Date(msg.timestamp) : null;
                      return (
                        <div key={msg.id || i} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                          <div className="max-w-[85%]">
                            <div className={`px-4 py-3 text-[13px] font-medium leading-relaxed shadow-sm ${
                              mine 
                                ? 'bg-blue-600 text-white rounded-2xl rounded-br-sm' 
                                : 'bg-white border border-stone-200 text-stone-900 rounded-2xl rounded-bl-sm'
                            }`}>
                              {msg.text}
                            </div>
                            <div className={`mt-1 flex items-center gap-2 text-[10px] text-stone-400 ${mine ? 'justify-end' : 'justify-start'}`}>
                              {ts && <span>{ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
                              {mine && (
                                <span className={`font-bold uppercase tracking-widest ${
                                  msg.read ? 'text-emerald-600' : 'text-stone-400'
                                }`}>
                                  {msg.read ? 'READ' : 'SENT'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={chatEndRef}></div>
                 </div>

                 <div className="p-4 bg-white border-t border-stone-100">
                    <div className="flex gap-2">
                       <button
                         className="w-10 h-10 rounded-full hover:bg-stone-100 flex items-center justify-center transition-colors"
                         type="button"
                         aria-label="Attach"
                       >
                         <svg className="w-5 h-5 text-stone-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                         </svg>
                       </button>
                       <input
                         placeholder="Type a message..."
                         value={chatInput}
                         onChange={(e) => setChatInput(e.target.value)}
                         onKeyDown={async (e) => {
                           if (e.key !== 'Enter') return;
                           await sendAdminChat();
                         }}
                         className="flex-1 bg-stone-50 border border-stone-200 px-4 py-3 rounded-full outline-none text-sm placeholder:text-stone-400 focus:border-blue-400 focus:bg-white transition-colors"
                       />
                       <button
                         onClick={sendAdminChat}
                         disabled={!chatInput.trim()}
                         className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-700 disabled:bg-stone-200 disabled:cursor-not-allowed text-white flex items-center justify-center transition-colors"
                         type="button"
                         aria-label="Send"
                       >
                         <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                         </svg>
                       </button>
                    </div>
                 </div>
              </div>
           </div>
        </div>
      )}

      {/* New Project Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-white/90 backdrop-blur-xl animate-in fade-in">
           <div className="w-full max-w-2xl bg-white border border-stone-100 rounded-[3rem] shadow-2xl p-14 relative">
              <button onClick={() => setIsModalOpen(false)} className="absolute top-10 right-10 text-stone-300 hover:text-stone-900"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg></button>
              <h3 className="text-3xl font-black tracking-tighter text-stone-900 mb-10">New Project Setup</h3>
              <div className="space-y-6 mb-10">
                 <div>
                    <label className="text-[9px] font-black text-stone-400 uppercase tracking-widest block mb-2 px-1">Nama Klien</label>
                    <div className="flex gap-2">
                       <input type="text" className="flex-1 bg-stone-50 border border-stone-100 px-6 py-4 rounded-2xl outline-none font-bold" value={newClient.client_name} onChange={e => setNewClient({...newClient, client_name: e.target.value})} />
                       <button onClick={() => pasteFromClipboard((val) => setNewClient({...newClient, client_name: val}))} className="p-4 bg-stone-50 text-stone-300 hover:text-stone-900 rounded-2xl transition-all"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></button>
                    </div>
                 </div>
                 <div>
                    <label className="text-[9px] font-black text-stone-400 uppercase tracking-widest block mb-2 px-1">Link Drive Katalog</label>
                    <div className="flex gap-2">
                       <input type="text" className="flex-1 bg-stone-50 border border-stone-100 px-6 py-4 rounded-2xl outline-none font-bold" value={driveUrl} onChange={e => setDriveUrl(e.target.value)} />
                       <button onClick={() => pasteFromClipboard(setDriveUrl)} className="p-4 bg-stone-50 text-stone-300 hover:text-stone-900 rounded-2xl transition-all"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg></button>
                    </div>
                 </div>
                 <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-[9px] font-black text-stone-400 uppercase tracking-widest block mb-2 px-1">Batas Foto</label><input type="number" className="w-full bg-stone-50 border border-stone-100 px-6 py-4 rounded-2xl outline-none font-bold" value={maxSelection} onChange={e => setMaxSelection(Number(e.target.value))} /></div>
                    <div><label className="text-[9px] font-black text-stone-400 uppercase tracking-widest block mb-2 px-1">Tanggal Acara</label><input type="date" className="w-full bg-stone-50 border border-stone-100 px-6 py-4 rounded-2xl outline-none font-bold" value={newClient.event_date} onChange={e => setNewClient({...newClient, event_date: e.target.value})} /></div>
                 </div>

                 <div>
                  <label className="text-[9px] font-black text-stone-400 uppercase tracking-widest block mb-2 px-1">Masa Berlaku (hari)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      className="flex-1 bg-stone-50 border border-stone-100 px-6 py-4 rounded-2xl outline-none font-bold"
                      value={expiryDays}
                      onChange={e => setExpiryDaysSafe(Number(e.target.value))}
                    />
                    <button onClick={() => setExpiryDaysSafe(7)} className="px-4 bg-stone-50 text-stone-500 hover:text-stone-900 rounded-2xl transition-all text-[10px] font-black uppercase tracking-widest" type="button">7</button>
                    <button onClick={() => setExpiryDaysSafe(30)} className="px-4 bg-stone-50 text-stone-500 hover:text-stone-900 rounded-2xl transition-all text-[10px] font-black uppercase tracking-widest" type="button">30</button>
                    <button onClick={() => setExpiryDaysSafe(60)} className="px-4 bg-stone-50 text-stone-500 hover:text-stone-900 rounded-2xl transition-all text-[10px] font-black uppercase tracking-widest" type="button">60</button>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-2 px-1">Auto-expire setelah {expiryDays} hari. Range 1-365.</p>
                </div>
              </div>
              <button onClick={handleCreateSession} disabled={loadingAction} className="w-full bg-stone-900 text-white py-6 rounded-2xl font-black text-sm tracking-[0.2em] shadow-xl hover:bg-black uppercase">{loadingAction ? 'CREATING...' : 'ACTIVATE CLIENT PORTAL'}</button>
           </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
