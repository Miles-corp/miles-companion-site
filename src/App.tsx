import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import { ToastProvider } from "./toast";
import { PublicCopyBanner } from "./components/PublicCopyBanner";
import { captureReferralFromUrl } from "./lib/referral";

const Layout = lazy(() =>
  import("./components/Layout").then((m) => ({ default: m.Layout })),
);

const PUBLIC_COPY = import.meta.env.VITE_PUBLIC_COPY === "1";
const LoginPage = lazy(() =>
  PUBLIC_COPY
    ? import("./pages/ConnectBox").then((m) => ({ default: m.ConnectBoxPage }))
    : import("./pages/Login").then((m) => ({ default: m.LoginPage })),
);
const HomePage = lazy(() => import("./pages/Home").then((m) => ({ default: m.HomePage })));
const DevicePage = lazy(() => import("./pages/Device").then((m) => ({ default: m.DevicePage })));
const MissionsPage = lazy(() => import("./pages/Missions").then((m) => ({ default: m.MissionsPage })));
const MissionDetailPage = lazy(() => import("./pages/MissionDetail").then((m) => ({ default: m.MissionDetailPage })));
const MemoryPage = lazy(() => import("./pages/Memory").then((m) => ({ default: m.MemoryPage })));
const RoutinesPage = lazy(() => import("./pages/Routines").then((m) => ({ default: m.RoutinesPage })));
const ProvidersPage = lazy(() => import("./pages/Providers").then((m) => ({ default: m.ProvidersPage })));
const PlansPage = lazy(() => import("./pages/Plans").then((m) => ({ default: m.PlansPage })));
const CameraPage = lazy(() => import("./pages/Camera").then((m) => ({ default: m.CameraPage })));
const ChatPage = lazy(() => import("./pages/Chat").then((m) => ({ default: m.ChatPage })));
const DiscoverPage = lazy(() => import("./pages/Discover").then((m) => ({ default: m.DiscoverPage })));
const PairPage = lazy(() => import("./pages/Pair").then((m) => ({ default: m.PairPage })));
const SettingsPage = lazy(() => import("./pages/Settings").then((m) => ({ default: m.SettingsPage })));
const JournalPage = lazy(() => import("./pages/Journal").then((m) => ({ default: m.JournalPage })));
const DevPage = lazy(() => import("./pages/Dev").then((m) => ({ default: m.DevPage })));
const NetworkPage = lazy(() => import("./pages/Network").then((m) => ({ default: m.NetworkPage })));
const GatePage = lazy(() => import("./pages/Gate").then((m) => ({ default: m.GatePage })));
const PresentationPage = lazy(() => import("./pages/Presentation").then((m) => ({ default: m.PresentationPage })));
const SupportPage = lazy(() => import("./pages/Support").then((m) => ({ default: m.SupportPage })));
const CardPage = lazy(() => import("./pages/Card").then((m) => ({ default: m.CardPage })));
const PartnersPage = lazy(() => import("./pages/Partners").then((m) => ({ default: m.PartnersPage })));
const ApercuPage = lazy(() => import("./pages/Apercu").then((m) => ({ default: m.ApercuPage })));
const SystemePage = lazy(() => import("./pages/Systeme").then((m) => ({ default: m.SystemePage })));
const AdminIdeasPage = lazy(() =>
  import("./pages/AdminIdeas").then((m) => ({ default: m.AdminIdeasPage })),
);
const PublicActionGate = lazy(() =>
  import("./components/PublicActionGate").then((m) => ({ default: m.PublicActionGate })),
);

const PUBLIC_PATHS = ["/", "/presentation", "/systeme", "/soutenir", "/carte", "/partenaires", "/apercu"];

function Splash() {
  return (
    <main className="splash" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>Ouverture de la session locale…</p>
    </main>
  );
}

/** Attente d'un module de route : discret et neutre pour les pages publiques. */
function RouteFallback() {
  const { pathname } = useLocation();
  if (pathname === "/admin") return <Splash />;
  const isPublic = PUBLIC_PATHS.includes(pathname);
  if (isPublic) {
    return <main className="mp-public-loading" role="status" aria-label="Chargement de la page" />;
  }
  return <Splash />;
}

/**
 * Remixicon ne sert qu'au cockpit authentifié et aux écrans de compte : la
 * page publique n'en charge ni le CSS ni la police. Le lien est ajouté à la
 * première route qui en a besoin.
 */
function RemixiconStyles() {
  const { pathname } = useLocation();
  const needed = !PUBLIC_PATHS.includes(pathname) && pathname !== "/admin";
  useEffect(() => {
    if (!needed) return undefined;
    const id = "remixicon-css";
    if (document.getElementById(id)) return undefined;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "/assets/remixicon/remixicon.min.css";
    document.head.appendChild(link);
    return () => {
      link.remove();
    };
  }, [needed]);
  return null;
}

function Protected({ children }: { children: React.ReactNode }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    // La page publique ne dépend pas de la session : on l'affiche tout de
    // suite, la réponse d'authentification ne fera que mettre à jour le CTA.
    if (location.pathname === "/") return <PresentationPage key={location.pathname} />;
    return <Splash />;
  }
  if (!me) {
    // La racine présente le produit ; les autres pages renvoient à la connexion.
    if (location.pathname === "/") return <PresentationPage key={location.pathname} />;
    return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

function NotFound() {
  return (
    <main className="login-page">
      <section className="login-card">
        <p className="eyebrow">404</p>
        <h1>Page introuvable</h1>
        <p className="page-lead">Cette route ne correspond à aucune vue du site.</p>
        <a className="btn btn-primary" href="/">
          Revenir à l'accueil
        </a>
      </section>
    </main>
  );
}

/**
 * Les liens historiques/confirmations arrivent sur /soutenir?confirmation=...
 * ou ?recuperation=/ ?verification=. On les redirige vers la page dédiée
 * /carte en conservant la query : la popup globale PublicActionGate reste
 * maîtresse du traitement du jeton.
 */
function SupportRoute() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const hasGateToken = ["confirmation", "recuperation", "verification"].some((key) =>
    Boolean(params.get(key)?.trim()),
  );
  if (hasGateToken) {
    return <Navigate to={{ pathname: "/carte", search: location.search, hash: location.hash }} replace />;
  }
  return <SupportPage />;
}

function GuardedRoutes() {
  const { gateRequired } = useAuth();
  return (
    <Routes>
      {/* Pages publiques : toujours accessibles, même quand la porte de la
          box est active (le portail ne doit pas bloquer le site vitrine). */}
      <Route path="/presentation" element={<PresentationPage />} />
      <Route path="/systeme" element={<SystemePage />} />
      <Route path="/soutenir" element={<SupportRoute />} />
      <Route path="/carte" element={<CardPage />} />
      <Route path="/partenaires" element={<PartnersPage />} />
      <Route path="/apercu" element={<ApercuPage />} />
      {/* Administration des idées : hors navigation publique, noindex, jeton en sessionStorage. */}
      <Route path="/admin" element={<AdminIdeasPage />} />
      {gateRequired ? (
        <>
          <Route path="/connexion" element={<GatePage />} />
          <Route path="*" element={<GatePage />} />
        </>
      ) : (
        <>
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/appairer" element={<PairPage />} />
          <Route
            element={
              <Protected>
                <Layout />
              </Protected>
            }
          >
            <Route index element={<HomePage />} />
            <Route path="/boitier" element={<DevicePage />} />
            <Route path="/missions" element={<MissionsPage />} />
            <Route path="/missions/:id" element={<MissionDetailPage />} />
            <Route path="/memoire" element={<MemoryPage />} />
            <Route path="/routines" element={<RoutinesPage />} />
            <Route path="/ia" element={<ProvidersPage />} />
            <Route path="/forfaits" element={<PlansPage />} />
            <Route path="/camera" element={<CameraPage />} />
            <Route path="/miles" element={<ChatPage />} />
            <Route path="/decouvrir" element={<DiscoverPage />} />
            <Route path="/reglages" element={<SettingsPage />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/developpeur" element={<DevPage />} />
            <Route path="/reseau" element={<NetworkPage />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </>
      )}
    </Routes>
  );
}

/** Le bandeau de la copie publique ne concerne pas la page de présentation. */
function PublicCopyBannerGate() {
  const { pathname } = useLocation();
  if (PUBLIC_PATHS.includes(pathname) || pathname === "/admin") return null;
  return <PublicCopyBanner />;
}

function ReferralCapture() {
  useEffect(() => {
    captureReferralFromUrl();
  }, []);
  return null;
}

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [location.pathname]);
  return null;
}

export function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <ReferralCapture />
      {/* Liens e-mail : /soutenir?confirmation=… | ?recuperation=… | ?verification=…
          validés dans une popup modale par-dessus le site, sans page séparée. */}
      <Suspense fallback={null}>
        <PublicActionGate />
      </Suspense>
      <AuthProvider>
        <ToastProvider>
          <RemixiconStyles />
          {PUBLIC_COPY ? <PublicCopyBannerGate /> : null}
          <Suspense fallback={<RouteFallback />}>
            <GuardedRoutes />
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
