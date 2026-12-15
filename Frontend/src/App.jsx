import PartyToasts from "./party/PartyToasts";
import { useFeatures } from "./context/FeatureContext";
import "./components/Nav.css";
import React, { Suspense, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import Lenis from "lenis";
import Loader from "./components/Loader";
import ProfileCompletionModal from "./components/ProfileCompletionModal";
import { useAuth } from "./context/AuthContext";
import { trackHeartbeat } from "./services/telemetry";

const Nav = React.lazy(() => import("./components/Nav"));
const Approute = React.lazy(() => import("./routes/Approute"));

// Initialize Lenis
const lenis = new Lenis();

// Use requestAnimationFrame to continuously update the scroll
function raf(time) {
  lenis.raf(time);
  requestAnimationFrame(raf);
}

requestAnimationFrame(raf);

const getActivityFromPath = (pathname) => {
  if (pathname === "/") return "Browsing Home";
  if (pathname === "/tv") return "Browsing TV Shows";
  if (pathname === "/movies") return "Browsing Movies";
  if (pathname === "/anime") return "Browsing Anime";
  if (pathname === "/cartoon") return "Browsing Cartoons";
  if (pathname === "/search") return "Searching Content";
  if (pathname === "/profile") return "Viewing Profile";
  if (pathname.startsWith("/movie/")) return "Watching Movie";
  if (pathname.startsWith("/tv/")) return "Watching TV Show";
  if (pathname.startsWith("/anime/")) return "Watching Anime Series";
  if (pathname.startsWith("/cartoon/")) return "Watching Cartoon";
  if (pathname.startsWith("/admin")) return "Admin Dashboard";
  return "Browsing";
};

const App = () => {
  const location = useLocation();
  const { enabled } = useFeatures();
  const { isAuthenticated, user } = useAuth();
  const isAuthPage = /^\/(login|signup)\/*$/i.test(location.pathname);
  const playbackTab=/^\/watch-party\/[^/]+\/playback\/?$/.test(location.pathname);
  const isAdminRoute = location.pathname.startsWith("/admin");

  useEffect(() => {
    if (!isAuthenticated) return;

    const activity = getActivityFromPath(location.pathname);
    // Send heartbeat immediately on route change
    trackHeartbeat(location.pathname, activity);

    // Also send periodic heartbeat every 30 seconds
    const interval = setInterval(() => {
      trackHeartbeat(location.pathname, activity);
    }, 30000);

    return () => clearInterval(interval);
  }, [location.pathname, isAuthenticated, user?._id]);

  return (
    <Suspense fallback={<Loader />}>
      {isAuthPage && (
        <nav aria-label="Account navigation" className="site-nav site-nav--auth">
          <span className="site-nav__brand">
            <img src="/assets/movigenix-m-logo.png" alt="" width="40" height="40" />
            <span>MoviGenix</span>
          </span>
          <Link
            to={{ pathname: "/login", search: location.search }}
            className="site-nav__signin"
          >
            Sign In
          </Link>
        </nav>
      )}
      {!playbackTab && !isAdminRoute && !isAuthPage && <Nav key={location.pathname} />}
      {user && enabled("watchTogether") && !isAuthPage && !isAdminRoute && <PartyToasts key={user._id || user.id} />}
      <main id="main-content" className="min-h-screen bg-black">
        {((/^\/watch-party(?:\/|$)/.test(location.pathname) && !enabled("watchTogether")) || (location.pathname === "/search" && !enabled("search")) || (location.pathname === "/forgot-password" && !enabled("passwordReset"))) ? <div className="min-h-screen grid place-content-center text-center text-white gap-4 px-6"><h1 className="text-2xl font-semibold">Temporarily unavailable</h1><p className="text-gray-400">This feature is currently paused. Please try again later.</p><Link to="/" className="text-blue-400">Back to home</Link></div> : <Approute />}
      </main>
      {!playbackTab && <ProfileCompletionModal />}
    </Suspense>
  );
};

export default App;
