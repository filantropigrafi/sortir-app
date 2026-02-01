
import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Camera, Image, Layers } from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';
import { firebaseService } from '../services/firebase';
import { AppRole } from '../types/index';

// Interface for AdminLogin component props
interface AdminLoginProps {
  onLoginSuccess: () => void;
  onBack: () => void;
}

const AppLogo = () => (
  <div className="relative">
    <motion.div
      initial={{ rotate: 0 }}
      animate={{ rotate: 360 }}
      transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
      className="absolute inset-0"
    >
      <Layers className="w-10 h-10 text-stone-200" />
    </motion.div>
    <Camera className="w-10 h-10 text-stone-900 relative z-10" />
  </div>
);

const AdminLogin: React.FC<AdminLoginProps> = ({ onLoginSuccess, onBack }) => {
  const [email, setEmail] = useState('admin@studio.com');
  const [password, setPassword] = useState('password123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Check for existing session on mount
  useEffect(() => {
    const checkAuthStatus = async () => {
      try {
        // Check if user is already authenticated
        const auth = firebaseService.getAuth();
        if (auth.currentUser) {
          onLoginSuccess();
        }
      } catch (err) {
        // User not authenticated, continue with login flow
      }
    };
    
    checkAuthStatus();
  }, [onLoginSuccess]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await firebaseService.loginAdmin(email, password);
      toast.success('Login successful! Redirecting...');
      onLoginSuccess();
    } catch (err: any) {
      const errorMessage = err?.message || "Authentication failed";
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FDFDFD] flex flex-col items-center justify-center p-4 sm:p-6 md:p-8 lg:p-12 relative overflow-hidden">
      {/* Background decoration */}
      <motion.div 
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 0.6, scale: 1 }}
        transition={{ duration: 1 }}
        className="absolute top-[-20%] right-[-10%] w-[60%] h-[60%] bg-stone-50 rounded-full blur-[140px]"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 0.4, scale: 1 }}
        transition={{ duration: 1, delay: 0.2 }}
        className="absolute bottom-[-20%] left-[-10%] w-[40%] h-[40%] bg-stone-100 rounded-full blur-[100px]"
      />

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-xs sm:max-w-sm md:max-w-md lg:max-w-lg relative z-10"
      >
        {/* Logo and Title Section */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.2 }}
          className="text-center mb-8 sm:mb-12 md:mb-16"
        >
           <motion.div 
             whileHover={{ scale: 1.05 }}
             whileTap={{ scale: 0.95 }}
             className="inline-block p-4 sm:p-5 md:p-7 bg-white shadow-sm border border-stone-100 rounded-[2rem] sm:rounded-[2.5rem] mb-6 sm:mb-8"
           >
              <AppLogo />
           </motion.div>
           <motion.h1 
             initial={{ opacity: 0 }}
             animate={{ opacity: 1 }}
             transition={{ duration: 0.6, delay: 0.4 }}
             className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tighter text-stone-900 mb-2"
           >
             PhotoSort Studio
           </motion.h1>
           <motion.p 
             initial={{ opacity: 0 }}
             animate={{ opacity: 1 }}
             transition={{ duration: 0.6, delay: 0.6 }}
             className="text-[8px] sm:text-[9px] md:text-[10px] font-bold text-stone-400 uppercase tracking-[0.3em] sm:tracking-[0.4em]"
           >
             Internal Management Workspace
           </motion.p>
        </motion.div>

        {/* Login Form */}
        <motion.form 
          onSubmit={handleLogin} 
          className="space-y-3 sm:space-y-4"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.8 }}
        >
          {error && (
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="bg-red-50 text-red-500 p-3 sm:p-4 rounded-2xl text-[8px] sm:text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-center border border-red-100 mb-4 sm:mb-6"
            >
              {error}
            </motion.div>
          )}
          
          <div className="space-y-3 sm:space-y-4">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.9 }}
            >
              <input 
                type="email" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)} 
                className="w-full bg-white border border-stone-200 px-4 sm:px-6 md:px-8 py-3 sm:py-4 md:py-5 rounded-2xl sm:rounded-3xl outline-none font-semibold text-sm sm:text-base focus:border-stone-400 transition-all shadow-sm" 
                placeholder="Email" 
                required 
              />
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 1.0 }}
            >
              <input 
                type="password" 
                value={password} 
                onChange={(e) => setPassword(e.target.value)} 
                className="w-full bg-white border border-stone-200 px-4 sm:px-6 md:px-8 py-3 sm:py-4 md:py-5 rounded-2xl sm:rounded-3xl outline-none font-semibold text-sm sm:text-base focus:border-stone-400 transition-all shadow-sm" 
                placeholder="Password" 
                required 
              />
            </motion.div>
          </div>
          
          <motion.button 
            type="submit" 
            disabled={loading} 
            className="w-full bg-stone-900 hover:bg-black text-white font-bold py-3 sm:py-4 md:py-6 rounded-2xl sm:rounded-[2rem] text-[8px] sm:text-[9px] md:text-[10px] tracking-[0.15em] sm:tracking-[0.2em] uppercase shadow-xl transition-all active:scale-[0.98] mt-4 sm:mt-6"
            whileHover={{ scale: loading ? 1 : 1.02 }}
            whileTap={{ scale: loading ? 1 : 0.98 }}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.1 }}
          >
            {loading ? (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                className="inline-block"
              >
                ⏳
              </motion.div>
            ) : 'SIGN IN TO WORKSPACE'}
          </motion.button>
        </motion.form>

        {/* Back Button */}
        <motion.div 
          className="text-center mt-8 sm:mt-12"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.2 }}
        >
           <motion.button 
             onClick={onBack} 
             className="text-stone-300 hover:text-stone-600 text-[8px] sm:text-[9px] font-bold uppercase tracking-[0.25em] sm:tracking-[0.3em] transition-colors"
             whileHover={{ scale: 1.05 }}
             whileTap={{ scale: 0.95 }}
           >
             ← Return to Client Portal
           </motion.button>
        </motion.div>
      </motion.div>
      
      {/* Footer */}
      <motion.div 
        className="absolute bottom-4 sm:bottom-6 md:bottom-8 text-[7px] sm:text-[8px] md:text-[9px] font-bold text-stone-300 uppercase tracking-widest text-center px-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.4 }}
      >
        <div className="hidden sm:block">PhotoSort Studio v3.0 • Make it Simple</div>
        <div className="sm:hidden">PhotoSort Studio v3.0</div>
      </motion.div>
    </div>
  );
};

export default AdminLogin;
