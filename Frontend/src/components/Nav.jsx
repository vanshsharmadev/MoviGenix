import { useFeatures } from "../context/FeatureContext";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";


const destinations = [
  { label: "Watch Together", path: "/watch-party", icon: "ri-group-line" },
  { label: "Explore", path: "/explore", icon: "ri-compass-3-line" },
  { label: "Movies", path: "/", icon: "ri-movie-2-line" },
  { label: "Web Series", path: "/web-series", icon: "ri-stack-line" },
  { label: "TV Shows", path: "/tv", icon: "ri-tv-2-line" },
  { label: "Cartoons", path: "/cartoon", icon: "ri-palette-line" },
  { label: "Anime", path: "/anime", icon: "ri-sparkling-line" },
];

function CategoryLinks({ links, pathname, onNavigate }) {
  const section = pathname.split("/")[1];
  return links.map(({ label, path, icon }) => {
    const exact = pathname === path;
    const within = path === "/" ? ["movie", "movies"].includes(section) : path === "/" + section;
    return (
      <Link key={path} to={path} className="site-nav__link" onClick={onNavigate}
        aria-current={exact ? "page" : within ? "location" : undefined}>
        <i className={icon} aria-hidden="true" />{label}
      </Link>
    );
  });
}

function Avatar({ user }) {
  return user.avatar
    ? <img className="site-nav__avatar" src={user.avatar} alt="" width="30" height="30" />
    : <span className="site-nav__avatar" aria-hidden="true">{(user.name || user.email || "M").trim().slice(0, 1).toUpperCase()}</span>;
}

export default function Nav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout, contentPreferences, isAdmin } = useAuth();
  const { enabled } = useFeatures();
  const links = destinations.filter(({ path }) => path !== "/watch-party" || enabled("watchTogether")).filter(({ path }) => path !== "/anime" || contentPreferences?.showAnime !== false);
  const [panel, setPanel] = useState(null);
  const header = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    const bar = header.current;
    let previous = window.scrollY;
    const onScroll = () => {
      const current = Math.max(0, window.scrollY);
      if (current > 100 && current > previous) bar.dataset.hidden = "true";
      else delete bar.dataset.hidden;
      previous = current;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!panel) return;
    const outside = event => {
      if (!header.current?.contains(event.target)) setPanel(null);
    };
    const breakpoint = window.matchMedia("(min-width: 1024px)");
    const close = () => setPanel(null);
    document.addEventListener("pointerdown", outside);
    breakpoint.addEventListener("change", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      breakpoint.removeEventListener("change", close);
    };
  }, [panel]);

  function toggle(event, name) {
    trigger.current = event.currentTarget;
    setPanel(panel === name ? null : name);
  }

  function closePanel() { setPanel(null); }

  return (
    <header className="site-nav" ref={header} data-open={panel ? true : undefined}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closePanel(); }}
      onKeyDown={event => {
        if (event.key === "Escape" && panel) {
          event.preventDefault();
          closePanel();
          trigger.current?.focus();
        }
      }}>
      <div className="site-nav__bar">
        <Link to="/" className="site-nav__brand" aria-label="MoviGenix Home" onClick={closePanel}>
          <img src="/assets/movigenix-m-logo.png" alt="" width="40" height="40" />
          <span>MoviGenix</span>
        </Link>
        <nav className="site-nav__categories" aria-label="Browse catalog">
          <CategoryLinks links={links} pathname={pathname} onNavigate={closePanel} />
        </nav>
        <div className="site-nav__tools">
          {isAdmin && (
            <Link to="/admin" className="site-nav__icon site-nav__admin" aria-label="Admin dashboard" title="Admin dashboard">
              <i className="ri-shield-user-line" aria-hidden="true" />
            </Link>
          )}
          <NavLink to="/search" className="site-nav__icon" aria-label="Search movies and shows" onClick={closePanel}>
            <i className="ri-search-line" aria-hidden="true" />
          </NavLink>
          {user ? (
            <button type="button" className="site-nav__account" aria-label="User account menu"
              aria-expanded={panel === "account"} aria-controls={panel === "account" ? "nav-panel" : undefined}
              onClick={event => toggle(event, "account")}>
              <Avatar user={user} />
              <span className="site-nav__name">{user.name || "My account"}</span>
              <i className="ri-arrow-down-s-line" aria-hidden="true" />
            </button>
          ) : <Link to="/login" className="site-nav__signin">Sign In</Link>}
          <button type="button" className="site-nav__icon site-nav__menu" aria-label={panel === "browse" ? "Close menu" : "Open menu"}
            aria-expanded={panel === "browse"} aria-controls={panel === "browse" ? "nav-panel" : undefined}
            onClick={event => toggle(event, "browse")}>
            <i className={panel === "browse" ? "ri-close-line" : "ri-menu-line"} aria-hidden="true" />
          </button>
        </div>
        {panel && (
          <div id="nav-panel" className="site-nav__panel" data-lenis-prevent="">
            {panel === "browse" && (
              <nav className="site-nav__mobile-links" aria-label="Browse catalog">
                <CategoryLinks links={links} pathname={pathname} onNavigate={closePanel} />
              </nav>
            )}
            {user && (
              <div className="site-nav__account-links">
                <div className="site-nav__identity"><Avatar user={user} /><div><strong>{user.name || "My account"}</strong><small>{user.email}</small></div></div>
                {isAdmin && <Link to="/admin" onClick={closePanel}><i className="ri-shield-user-line" aria-hidden="true" />Admin Dashboard</Link>}
                <Link to="/profile" onClick={closePanel}><i className="ri-user-line" aria-hidden="true" />My Profile</Link>
                <Link to="/profile?tab=preferences" onClick={closePanel}><i className="ri-settings-3-line" aria-hidden="true" />Content Preferences</Link>
                <button type="button" onClick={() => {
                  closePanel();
                  logout();
                  navigate(panel === "browse" ? "/" : "/profile");
                }}><i className="ri-logout-box-r-line" aria-hidden="true" />Log Out</button>
              </div>
            )}
            {panel === "browse" && (
              <div className="site-nav__social">
                <a href="https://twitter.com" target="_blank" rel="noopener noreferrer">Twitter</a>
                <a href="https://instagram.com" target="_blank" rel="noopener noreferrer">Instagram</a>
                <a href="https://discord.com" target="_blank" rel="noopener noreferrer">Discord</a>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
