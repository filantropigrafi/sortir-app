import { lazy, Suspense, useEffect, useState } from "react";
import toast from "react-hot-toast";
import type { PhotoSession } from "./types/index";
import { firebaseService } from "./services/firebase";
import ErrorBoundary from "./components/ErrorBoundary";
const AdminDashboard = lazy(() => import("./components/AdminDashboard"));
const AdminLogin = lazy(() => import("./components/AdminLogin"));
const ClientAccess = lazy(() => import("./components/ClientAccess"));
const ClientGallery = lazy(() => import("./components/ClientGallery"));
const ManualSorter = lazy(() => import("./components/ManualSorter"));
function Loading({ text = "Menyiapkan ruang foto…" }: { text?: string }) {
  return (
    <div className="app-loading" role="status">
      <span className="loader" />
      <p>{text}</p>
    </div>
  );
}
function savedSession() {
  try {
    return localStorage.getItem("clientSessionId");
  } catch {
    return null;
  }
}
function rememberSession(id: string | null) {
  try {
    if (id) localStorage.setItem("clientSessionId", id);
    else localStorage.removeItem("clientSessionId");
  } catch {
    /* Gallery access remains available when browser storage is blocked. */
  }
}
export default function App() {
  const [authenticated, setAuthenticated] = useState(false),
    [authChecked, setAuthChecked] = useState(false);
  const [adminPath, setAdminPath] = useState(
    () => window.location.hash === "#admin",
  );
  const [session, setSession] = useState<PhotoSession | null>(null),
    [restoring, setRestoring] = useState(true);
  const [sorter, setSorter] = useState(false);
  useEffect(() => {
    let mounted = true;
    const timeout = window.setTimeout(() => {
      if (mounted) setAuthChecked(true);
    }, 5000);
    const unsubscribe = firebaseService.getAuth().onAuthStateChanged((user) => {
      if (!mounted) return;
      setAuthenticated(!!user);
      setAuthChecked(true);
      window.clearTimeout(timeout);
    });
    return () => {
      mounted = false;
      window.clearTimeout(timeout);
      unsubscribe();
    };
  }, []);
  useEffect(() => {
    const changed = () => {
      setAdminPath(window.location.hash === "#admin");
      setSorter(false);
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    const restore = async () => {
      const id = savedSession();
      if (id) {
        try {
          const restored = await Promise.race([
            firebaseService.getSessionById(id),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error("Timeout")), 4000);
            }),
          ]);
          if (!mounted) return;
          if (restored) setSession(restored);
          else rememberSession(null);
        } catch (err) {
          if (mounted && err instanceof Error && err.message === "EXPIRED")
            rememberSession(null);
        } finally {
          clearTimeout(timer);
        }
      }
      if (mounted) setRestoring(false);
    };
    restore();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, []);
  const logout = async () => {
    try {
      await firebaseService.logoutAdmin();
      setAuthenticated(false);
      setSorter(false);
      toast.success("Anda sudah keluar akun.");
    } catch {
      toast.error("Belum berhasil keluar akun. Periksa koneksi dan coba lagi.");
    }
  };
  if ((adminPath && !authChecked) || (!adminPath && restoring))
    return <Loading />;
  return (
    <ErrorBoundary>
      <Suspense fallback={<Loading />}>
        {adminPath ? (
          !authenticated ? (
            <AdminLogin
              onLoginSuccess={() => setAuthenticated(true)}
              onBack={() => {
                window.location.hash = "";
              }}
            />
          ) : sorter ? (
            <ManualSorter onBack={() => setSorter(false)} />
          ) : (
            <AdminDashboard
              onLogout={logout}
              onOpenManualSorter={() => setSorter(true)}
            />
          )
        ) : !session ? (
          <ClientAccess
            onAccessSuccess={(value) => {
              rememberSession(value.id);
              setSession(value);
            }}
            onBack={() => {}}
          />
        ) : (
          <ClientGallery
            key={session.id}
            session={session}
            onExit={() => {
              rememberSession(null);
              setSession(null);
            }}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}
