import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { searchMedia } from "../services/api";
import { trackSearch } from "../services/telemetry";
import { useAuth } from "../context/AuthContext";
import { SEOHead, generateBreadcrumbJsonLd } from "../seo";
import "./SearchOverlay.css";

const categories = [
  { key: "movie", label: "Movies" },
  { key: "web-series", label: "Web series" },
  { key: "tv", label: "TV shows" },
  { key: "anime", label: "Anime" },
  { key: "cartoon", label: "Cartoons" },
];

const shelves = [
  { path: "/movies/trending", label: "Trending movies", icon: "ri-fire-line" },
  { path: "/tv", label: "TV shows", icon: "ri-tv-line" },
  { path: "/web-series", label: "Web series", icon: "ri-film-line" },
];

function ResultCard({ item, type }) {
  const title = item.title || item.name || "Untitled";
  const year = (item.release_date || item.first_air_date || "").slice(0, 4);
  const rating = Number(item.vote_average);
  const [failedPoster, setFailedPoster] = useState(null);
  return (
    <Link className="search-card" to={`/${type}/${item.id}`}>
      <div className="search-poster">
        {item.poster_path && item.poster_path !== failedPoster ? (
          <img src={`https://image.tmdb.org/t/p/w342${item.poster_path}`} alt="" loading="lazy"
            onError={() => setFailedPoster(item.poster_path)} />
        ) : <i aria-hidden="true" className="ri-film-line" />}
        {rating > 0 && <span aria-label={`Rated ${rating.toFixed(1)} out of 10`}>★ {rating.toFixed(1)}</span>}
      </div>
      <strong>{title}</strong>
      {year && <small>{year}</small>}
    </Link>
  );
}

export default function SearchOverlay() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { contentPreferences } = useAuth();
  const options = categories.filter(({ key }) => key !== "anime" || contentPreferences?.showAnime !== false);
  const category = options.find(({ key }) => key === params.get("type")) || options[0];
  const type = category.key;
  const text = params.get("q") ?? params.get("query") ?? "";
  const query = text.trim();
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const input = useRef(null);
  const requestKey = JSON.stringify([type, query, attempt]);
  const current = response?.key === requestKey ? response : null;
  const loading = query.length >= 2 && !current;

  function changeSearch(nextText, nextType = type) {
    const next = new URLSearchParams(params);
    next.delete("query");
    if (nextText) next.set("q", nextText);
    else next.delete("q");
    if (nextType === "movie") next.delete("type");
    else next.set("type", nextType);
    setParams(next, { replace: true, preventScrollReset: true });
  }

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, []);

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await searchMedia(type, query, 1, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const items = data.results || [];
        setResponse({ key: requestKey, items });
        trackSearch(query, items.length);
      } catch {
        if (!controller.signal.aborted) setResponse({ key: requestKey, error: true });
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, type, requestKey]);

  return (
    <div className="catalog-search">
      <SEOHead title={query ? `Search results for “${query}”` : "Search movies and shows"}
        description="Search the MoviGenix catalog for movies and shows."
        canonicalPath={query ? `/search?q=${encodeURIComponent(query)}` : "/search"} noIndex
        jsonLd={generateBreadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Search", path: "/search" }])} />
      <div className="search-shell">
        <button className="search-back" onClick={() => window.history.state?.idx > 0 ? navigate(-1) : navigate("/")}>
          <i aria-hidden="true" className="ri-arrow-left-line" /> Back
        </button>
        <h1>Search the catalog</h1>
        <div role="search">
          <div className="search-field">
            <i aria-hidden="true" className="ri-search-line" />
            <input ref={input} type="search" aria-label={`Search ${category.label.toLowerCase()}`}
              value={text} placeholder={`Search ${category.label.toLowerCase()} by title…`}
              onChange={event => changeSearch(event.target.value)} />
            {text && <button aria-label="Clear search" onClick={() => { changeSearch(""); input.current?.focus(); }}>
              <i aria-hidden="true" className="ri-close-line" /></button>}
          </div>
          <div className="search-filters" role="group" aria-label="Search category">
            {options.map(option => <button key={option.key} aria-pressed={type === option.key}
              onClick={() => changeSearch(text, option.key)}>{option.label}</button>)}
          </div>
        </div>
        <div className="search-content">
          <p role="status" className="search-feedback">
            {!query ? "" : query.length < 2 ? "Enter at least two characters to search." :
              loading ? "Searching…" : current.error ? "Search is unavailable right now." :
              current.items.length ? `Showing ${current.items.length} ${current.items.length === 1 ? "match" : "matches"} for “${query}”` :
              `No matches for “${query}” in ${category.label.toLowerCase()}. Try another title or category.`}
          </p>
          {!query && <section><h2>Browse instead</h2><div className="search-shelves">
            {shelves.map(shelf => <Link key={shelf.path} to={shelf.path}>
              <i aria-hidden="true" className={shelf.icon} />{shelf.label}
              <i aria-hidden="true" className="ri-arrow-right-line" /></Link>)}
          </div></section>}
          {query.length >= 2 && current?.error && <button className="search-retry" onClick={() => setAttempt(n => n + 1)}>Try again</button>}
          {loading && <div className="search-grid" aria-hidden="true">{Array.from({length: 6}, (_, i) =>
            <div className="search-poster search-skeleton" key={i} />)}</div>}
          {current?.items?.length > 0 && <div className="search-grid">{current.items.map(item =>
            <ResultCard key={item.id} item={item} type={type} />)}</div>}
        </div>
      </div>
    </div>
  );
}
