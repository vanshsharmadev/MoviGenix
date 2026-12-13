import React, { useEffect, useRef, useState } from "react";
import {
  getTrendingMovies,
  getPopularMovies,
  getTVPopular,
  getMovieTopRated,
  getNowPlayingMovies,
  getPersonalizedRecommendations,
  searchMedia,
  getTVSeasonDetails,
  getMediaDetails,
  getGenres,
  discoverMedia,
} from "../services/api";

import { useAuth } from "../context/AuthContext";

export function Modal({ title, close, children, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"party-dialog "+className}
      aria-label={title}
      onCancel={close}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close dialog" onClick={close}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Settings({ room = {}, save, close }) {
  const [visibility, setVisibility] = useState(room.visibility || "public");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    values.capacity = Number(values.capacity);
    for (const field of ["chat", "voting", "locked", "autoplay"])
      values[field] = form.elements[field].checked;
    setBusy(true);
    try {
      await save(values);
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={room.code ? "Room settings" : "Create a watch party"}
      close={close}
    >
      <form className="party-settings" onSubmit={submit}>
        <label>
          Room name
          <input required name="name" maxLength={80} defaultValue={room.name} />
        </label>
        <label>
          Description (optional)
          <textarea
            name="description"
            maxLength={300}
            defaultValue={room.description}
          />
        </label>
        <label>
          Visibility
          <select
            name="visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
          >
            <option value="public">Public · Listed in public rooms</option>
            <option value="private">Private · Password required</option>
          </select>
        </label>
        {visibility === "private" && (
          <label>
            {room.visibility === "private"
              ? "New password (optional)"
              : "Room password"}
            <input
              type="password"
              autoComplete="new-password"
              name="password"
              minLength={8}
              required={room.visibility !== "private"}
            />
          </label>
        )}
        <label>
          Participant limit
          <input
            type="number"
            name="capacity"
            required
            min={Math.max(2, room.members?.length || 0)}
            max={100}
            defaultValue={room.capacity || 10}
          />
        </label>
        <details open={room.code ? true : undefined}>
          <summary>Permissions and room options</summary>
          {[
            ["queuing", "Queue titles", ["host", "everyone", "approval"]],
          ].map(([key, label, choices]) => (
            <label key={key}>
              {label}
              <select
                name={key}
                defaultValue={
                  room[key] || (key === "queuing" ? "everyone" : "host")
                }
              >
                {choices.map((o) => (
                  <option value={o} key={o}>
                    {
                      {
                        host: "Host only",
                        everyone: "Everyone in the room",
                        voting: "Members vote, host chooses",
                        approval: "Host approval required",
                      }[o]
                    }
                  </option>
                ))}
              </select>
            </label>
          ))}
          {[
            ["chat", "Live chat"],
            ["voting", "Movie voting"],
            ["locked", "Lock room"],
            ["autoplay", "Autoplay next (supported players)"],
          ].map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                name={key}
                defaultChecked={room[key] ?? ["chat", "voting"].includes(key)}
              />
              {label}
            </label>
          ))}
        </details>
        <p role="alert">{error}</p>
        <button disabled={busy}>
          {room.code ? "Save settings" : "Create room"}
        </button>
      </form>
    </Modal>
  );
}
function EpisodeSelector({ id }) {
  const [open, setOpen] = useState(false),
    [seasons, setSeasons] = useState([]),
    [season, setSeason] = useState(1);
  const [episodes, setEpisodes] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    getMediaDetails("tv", id)
      .then((data) => {
        if (active) setSeasons(data.seasons || []);
      })
      .catch(() => {
        if (active) setError("Season information is unavailable.");
      });
    return () => {
      active = false;
    };
  }, [open, id]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setEpisodes([]);
    getTVSeasonDetails(id, season)
      .then((data) => {
        if (active) setEpisodes(data.episodes || []);
      })
      .catch(() => {
        if (active) setError("Episode information is unavailable.");
      });
    return () => {
      active = false;
    };
  }, [open, id, season]);
  if (!open)
    return (
      <>
        <input type="hidden" name="season" value={1} />
        <input type="hidden" name="episode" value={1} />
        <button type="button" onClick={() => setOpen(true)}>
          Season 1 · Episode 1 · Change
        </button>
      </>
    );
  return (
    <div>
      <label>
        Season
        <select
          name="season"
          value={season}
          onChange={(e) => setSeason(Number(e.target.value))}
        >
          {seasons.length ? (
            seasons.map((s) => (
              <option key={s.season_number} value={s.season_number}>
                {s.name}
              </option>
            ))
          ) : (
            <option value={season}>{season}</option>
          )}
        </select>
      </label>
      <label>
        Episode
        <select name="episode" required key={season}>
          {episodes.length ? (
            episodes.map((e) => (
              <option key={e.episode_number} value={e.episode_number}>
                {e.episode_number} · {e.name}
              </option>
            ))
          ) : (
            <option value="">Select episode</option>
          )}
        </select>
      </label>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

const sections = {
  Trending: getTrendingMovies,
  "Popular movies": getPopularMovies,
  "Popular TV": getTVPopular,
  "New releases": getNowPlayingMovies,
  "Top rated": getMovieTopRated,
  Recommended: (page) => getPersonalizedRecommendations("movie", page),
};
export function Browser({ room, host, act, close }) {
  const [query, setQuery] = useState(""),
    [section, setSection] = useState("Trending"),
    [type, setType] = useState("movie"),
    [page, setPage] = useState(1);
  const { user } = useAuth();
  const [genre, setGenre] = useState(""),
    [language, setLanguage] = useState(""),
    [genres, setGenres] = useState([]);
  useEffect(() => {
    let active = true;
    if (section === "Discover")
      getGenres(type)
        .then((data) => {
          if (active) setGenres(data);
        })
        .catch(() => {
          if (active) setGenres([]);
        });
    return () => {
      active = false;
    };
  }, [type, section]);
  const [notice,setNotice]=useState("");
  const [pending,setPending]=useState(null);
  const results=useRef(null);
  const [rows, setRows] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setRows(null);setNotice("");
    if(results.current) results.current.scrollTop=0;
    setError("");
    const timer = setTimeout(async () => {
      try {
        let result;
        if (query.trim()) result = await searchMedia(type, query.trim(), page);
        else if (section === "Discover")
          result = await discoverMedia(
            type,
            genre,
            page,
            language ? { with_original_language: language } : {},
          );
        else if (section === "Watchlist" || section === "Favorites") {
          const saved = user?.[section.toLowerCase()] || {};
          const entries = Array.isArray(saved)
            ? saved
            : Object.values(saved).flat();
          result = entries.slice((page - 1) * 24, page * 24).map((item) => ({
            ...item,
            media_type:
              item.type === "movie" ||
              (item.type === "cartoon" && !item.first_air_date)
                ? "movie"
                : "tv",
          }));
        } else result = await sections[section](page);
        if (alive)
          setRows(Array.isArray(result) ? result : result.results || []);
      } catch (err) {
        if (alive) setError(err.message);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, type, section, page, genre, language, user]);
  return (
    <Modal title="Browse content" close={close} className="catalog-dialog"><div className="catalog-tools">
      <label className="catalog-search"><i aria-hidden="true" className="ri-search-line"/>
        <input
          type="search" aria-label="Search catalog" placeholder="Search movies and TV shows"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
      </label>
      {query ? (
        <select
          aria-label="Media type"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
        >
          <option value="movie">Movies</option>
          <option value="tv">TV shows</option>
        </select>
      ) : (
        <select
          aria-label="Collection"
          value={section}
          onChange={(e) => {
            setSection(e.target.value);
            setPage(1);
          }}
        >
          {[...Object.keys(sections), "Discover", "Watchlist", "Favorites"].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      )}
      {!query && section === "Discover" && (
        <div className="catalog-facets">
          <label>
            Type
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setGenre("");
                setPage(1);
              }}
            >
              <option value="movie">Movies</option>
              <option value="tv">TV</option>
            </select>
          </label>
          <label>
            Genre
            <select
              value={genre}
              onChange={(e) => {
                setGenre(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All genres</option>
              {genres.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Original language
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All languages</option>
              {["en", "hi", "ta", "te", "ko", "ja", "fr", "es"].map((code) => (
                <option key={code} value={code}>
                  {new Intl.DisplayNames(["en"], { type: "language" }).of(code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      </div><div className="catalog-feedback" role="status">{notice}</div><p role="alert">{error}</p><div className="catalog-scroll" ref={results} data-lenis-prevent=""><div className="catalog-grid">
      {!rows && !error && <p>Loading titles…</p>}
      {rows?.length === 0 && <p>No titles found.</p>}
      {rows?.map((item) => {
        const kind =
          item.media_type ||
          (item.first_air_date ||
          (section === "Popular TV" && !query) ||
          (query && type === "tv")
            ? "tv"
            : "movie");
        return (
          <form
            key={kind + item.id}
            className="party-result"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                action = e.nativeEvent.submitter?.value;
              if(!action || pending) return;
              setPending(kind+item.id);setError("");setNotice("");
              try {
                await act(action, {
                  media: {
                    type: kind,
                    id: Number(item.id),
                    title: item.title || item.name,
                    poster: item.poster_path,
                    overview: item.overview?.slice(0, 1000),
                    minutes: item.runtime || null,
                    season: Number(form.elements.season?.value),
                    episode: Number(form.elements.episode?.value),
                  },
                });
                if (action === "media") close();
                else setNotice((item.title || item.name)+(action==="suggest"?" suggested.":!host && room.queuing==="approval"?" submitted for approval.":" added to the queue."));
              } catch (err) {
                setError(err.message);
              } finally {setPending(null);}
            }}
          >
            {item.poster_path ? (
              <img
                loading="lazy"
                alt=""
                src={"https://image.tmdb.org/t/p/w154" + item.poster_path}
              />
            ) : <span className="catalog-no-poster" aria-hidden="true"><i className="ri-film-line"/></span>}
            <div className="catalog-info">
              <strong>{item.title || item.name}</strong>
              <small>
                {kind==="tv"?"TV show":"Movie"} ·{" "}
                {(item.release_date || item.first_air_date || "").slice(0, 4)} ·
                ★ {item.vote_average ?? "—"}
              </small>
              <p className="catalog-overview">{item.overview}</p>
              {kind === "tv" && <EpisodeSelector id={item.id} />}
              <fieldset className="catalog-actions" disabled={!!pending} aria-label={"Actions for "+(item.title || item.name)}>{host && (
                <button value="media"><i aria-hidden="true" className="ri-play-fill"/> Watch now</button>
              )}
              {(host || room.queuing !== "host") && (
                <button value="queue"><i aria-hidden="true" className="ri-play-list-add-line"/> 
                  {!host && room.queuing === "approval"
                    ? "Request queue"
                    : "Add to queue"}
                </button>
              )}
              {room.voting && <button value="suggest">Suggest</button>}</fieldset>
            </div>
          </form>
        );
      })}
      </div></div><footer className="catalog-pages"><button disabled={page === 1} onClick={() => setPage(page - 1)}>
        Previous
      </button>
      <span> Page {page} </span>
      <button disabled={!rows?.length} onClick={() => setPage(page + 1)}>
        Next
      </button></footer>
    </Modal>
  );
}
