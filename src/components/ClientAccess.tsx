
import React, { useState } from 'react';
import { firebaseService } from '../services/firebase';
import { PhotoSession } from '../types/index';

interface ClientAccessProps {
  onAccessSuccess: (session: PhotoSession) => void;
  onBack: () => void;
}

const AppLogo = () => (
  <svg className="w-12 h-12 text-stone-900" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 4C8 2.89543 8.89543 2 10 2H18C19.1046 2 20 2.89543 20 4V14C20 15.1046 19.1046 16 18 16H10C8.89543 16 8 15.1046 8 14V4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M4 8H6V18C6 19.1046 6.89543 20 8 20H16V22C16 23.1046 15.1046 24 14 24H6C4.89543 24 4 23.1046 4 22V8Z" fill="currentColor" fillOpacity="0.2"/>
    <path d="M4 8H14C15.1046 8 16 8.89543 16 10V20C16 21.1046 15.1046 22 14 22H6C4.89543 22 4 21.1046 4 20V10C4 8.89543 4.89543 8 6 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

const ClientAccess: React.FC<ClientAccessProps> = ({ onAccessSuccess, onBack }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    
    setLoading(true);
    setError('');
    try {
      const session = await firebaseService.validateAccessCode(code);
      if (session) {
        onAccessSuccess(session);
      } else {
        setError("Kode tidak ditemukan. Silakan periksa kembali.");
      }
    } catch (err: any) {
      if (err.message === 'EXPIRED') {
        setError("Masa berlaku kode ini telah berakhir.");
      } else {
        setError("Masalah koneksi. Silakan coba lagi.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSecretAccess = () => {
    window.location.hash = '#admin';
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setCode(text.trim().toUpperCase());
      }
    } catch (err) {
      console.warn("Clipboard access denied");
    }
  };

  return (
    <div className="min-h-screen bg-[#FDFDFD] flex flex-col items-center justify-center p-6 md:p-12 relative overflow-hidden">
      <div className="fixed inset-0 pointer-events-none opacity-30">
        <div className="absolute -top-[10%] -right-[10%] w-[60%] h-[60%] bg-stone-100 rounded-full blur-[120px]"></div>
        <div className="absolute -bottom-[10%] -left-[10%] w-[50%] h-[50%] bg-stone-50 rounded-full blur-[100px]"></div>
      </div>

      <div className="w-full max-w-lg relative z-10">
        <div className="text-center mb-16">
           <div 
             onDoubleClick={handleAdminSecretAccess}
             className="inline-block p-8 bg-white shadow-sm border border-stone-100 rounded-[2.5rem] mb-10 cursor-default select-none transition-transform active:scale-95"
           >
              <AppLogo />
           </div>
           <h1 className="text-4xl font-extrabold tracking-tight text-stone-900 mb-4">Sortir App</h1>
           <p className="text-stone-400 text-[10px] font-bold uppercase tracking-[0.5em] leading-relaxed mb-1">Make it Simple</p>
           <p className="text-stone-300 text-[8px] font-bold uppercase tracking-[0.3em]">Masukkan kode akses Galeri Anda</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
           <div className="relative group">
              <input 
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="PRO-XXXXX"
                className="w-full bg-white border border-stone-200 rounded-[2.5rem] px-8 py-10 text-center text-4xl md:text-5xl font-light text-stone-800 tracking-[0.15em] focus:outline-none focus:border-stone-400 transition-all soft-shadow placeholder:opacity-10"
                maxLength={12}
                required
                autoFocus
              />
              <button 
                type="button"
                onClick={handlePaste}
                className="absolute right-8 top-1/2 -translate-y-1/2 p-3 text-stone-300 hover:text-stone-900 transition-all opacity-40 group-hover:opacity-100"
                title="Paste Code"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
              </button>
              {error && (
                <div className="absolute -bottom-12 left-0 right-0 text-center text-red-500 text-[10px] font-bold uppercase tracking-widest animate-in fade-in slide-in-from-top-1">
                  {error}
                </div>
              )}
           </div>

           <button 
             type="submit"
             disabled={loading}
             className="w-full bg-stone-900 hover:bg-black text-white font-bold py-7 rounded-[2.5rem] text-[10px] tracking-[0.3em] uppercase shadow-xl hover:shadow-2xl transition-all active:scale-[0.98] disabled:opacity-50"
           >
             {loading ? 'MENGAKSES...' : 'BUKA GALERI SAYA'}
           </button>
        </form>

        <div className="mt-24 text-center">
           <div className="h-px w-8 bg-stone-100 mx-auto mb-8"></div>
           <p className="text-stone-300 text-[8px] font-bold uppercase tracking-[0.4em]">Sortir App • Alur Kerja Profesional</p>
        </div>
      </div>
    </div>
  );
};

export default ClientAccess;
