import React, { useEffect, useEffectEvent, useState, useRef, Suspense } from "react";
import { useParams, useNavigate, Link, Navigate, useLocation } from "react-router-dom";
import { getMediaDetails, getTVSeasonDetails } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { isUpcomingContent, formatReleaseDate, getCountdownDays, getCountdownLabel } from "../utils/releaseUtils";
import {
  SEOHead,
  generateMovieKeywords,
  generateTVKeywords,
  generateMovieJsonLd,
  generateTVSeriesJsonLd,
  generateBreadcrumbJsonLd,
  generateSlug,
  extractIdFromSlug,
  formatReleaseYear,
  truncateDescription
} from "../seo";
const VideoPlayer = React.lazy(() => import("../components/VideoPlayer"));

import "./DetailsPage.css";
import Loader from "../components/Loader";
import MediaSlider from "../components/MediaSlider";
import ProgressiveImage from "../components/ProgressiveImage";
import { Swiper, SwiperSlide } from "swiper/react";
import "swiper/css";
import "swiper/css/free-mode";
import { FreeMode } from "swiper/modules";

const EpisodeSkeleton = () => (
  <div className="space-y-4 py-4 animate-pulse">
    {[1, 2, 3].map((n) => (
      <div key={n} className="flex flex-col sm:flex-row gap-4 items-start border-b border-gray-800 pb-4">
        <div className="w-full sm:w-44 aspect-[16/9] bg-gray-900 rounded-lg shrink-0"></div>
        <div className="flex-1 space-y-2 w-full">
          <div className="h-4 bg-gray-900 rounded w-1/3"></div>
          <div className="h-3 bg-gray-900 rounded w-1/4"></div>
          <div className="h-3 bg-gray-900 rounded w-3/4"></div>
        </div>
      </div>
    ))}
  </div>
);

const DetailsPage = ({ type: propType }) => {
  const { type: paramType, id: rawId } = useParams();
  const type = propType || paramType;
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, loading: authLoading, toggleFavorite, toggleWatchlist, toggleNotifyMe, isNotifiedFor, addContinueWatching, getWatchlist, getContinueWatching } = useAuth();
  
  const [details, setDetails] = useState(null);
  const media = details?.path === location.pathname ? details.media : null;
  const handledPlayRequest = useRef(null);
  const id = media ? String(media.id) : rawId;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [loadTrailer, setLoadTrailer] = useState(false);

  // Accordion state for seasons/episodes
  const [expandedSeason, setExpandedSeason] = useState(null);
  const [seasonEpisodes, setSeasonEpisodes] = useState({});
  const [loadingSeason, setLoadingSeason] = useState(null);

  // Player state
  const [playingVideo, setPlayingVideo] = useState(null); // { type, season, episode, title, duration }
  const [playbackTime, setPlaybackTime] = useState(0);
  const [selectedAudio, setSelectedAudio] = useState("original");

  const lastSavedProgressRef = useRef(0);
  const lastSavedTimeRef = useRef(0);

  // Map "anime" and "web-series" to "tv" since the TMDB backend uses the TV show schema for Anime and Web Series
  const apiType = (type === "anime" || type === "web-series" || type === "webSeries") ? "tv" : type;
  const isMovie = type === "movie" || (media && !media.seasons);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    const fetchDetails = async () => {
      try {
        setLoading(true);
        setError(null);
        setExpandedSeason(null);
        setSeasonEpisodes({});
        setLoadTrailer(false);
        const data = await getMediaDetails(apiType, rawId);
        if (!cancelled) setDetails({ path: location.pathname, media: data });
      } catch (err) {
        if (cancelled) return;
        console.error("Error fetching media details:", err);
        if (err.response && err.response.status === 403) {
          setError("restricted");
        } else {
          setError("Failed to load details. Please try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchDetails();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return () => { cancelled = true; };
  }, [apiType, rawId, authLoading, isAuthenticated, location.pathname]);

  // Get user watchlist & continue watching specifically for this content type
  const watchlist = getWatchlist(type);
  const continueWatching = getContinueWatching(type);

  const isFavorite = user?.favorites?.some((item) => String(item.id) === String(id) && item.type === type) || false;
  const isWatchlisted = watchlist.some((item) => String(item.id) === String(id)) || false;

  // Retrieve continue watching item for this media item if it exists
  const currentContinueItem = continueWatching.find(
    (item) => String(item.id) === String(id) || String(item.showId) === String(id) || String(item.animeId) === String(id)
  );

  const handleFavoriteClick = (e) => {
    if (e) e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    toggleFavorite({
      id: String(id),
      type,
      title: media.title,
      name: media.name,
      poster_path: media.poster_path,
      vote_average: media.vote_average,
      release_date: media.release_date,
      first_air_date: media.first_air_date,
    });
  };

  const handleWatchlistClick = (e) => {
    if (e) e.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    toggleWatchlist({
      id: String(id),
      type,
      title: media.title,
      name: media.name,
      poster_path: media.poster_path,
      vote_average: media.vote_average,
      release_date: media.release_date,
      first_air_date: media.first_air_date,
    });
  };

  const handleBack = () => {
    navigate(-1);
  };

  const toggleSeason = async (seasonNumber) => {
    if (expandedSeason === seasonNumber) {
      setExpandedSeason(null);
      return;
    }

    setExpandedSeason(seasonNumber);

    if (!seasonEpisodes[seasonNumber]) {
      try {
        setLoadingSeason(seasonNumber);
        const data = await getTVSeasonDetails(id, seasonNumber);
        setSeasonEpisodes((prev) => ({
          ...prev,
          [seasonNumber]: data.episodes || [],
        }));
      } catch (err) {
        console.error("Error fetching season episodes:", err);
      } finally {
        setLoadingSeason(null);
      }
    }
  };

  const redirectToPlaybackLogin = (params) => {
    params.set("play", "true");
    const destination = location.pathname + "?" + params + location.hash;
    navigate("/login?" + new URLSearchParams({ redirect: destination }));
  };

  const startPlayback = (item, forceStartFromBeginning = false) => {
    if (isUpcomingContent(media)) return;
    if (!user) {
      const params = new URLSearchParams(location.search);
      if (item.season != null && item.episode != null) {
        params.set("season", item.season);
        params.set("episode", item.episode);
      }
      if (forceStartFromBeginning) params.set("restart", "true");
      redirectToPlaybackLogin(params);
      return;
    }
    // Initialize playback time
    let initialTime = 0;
    let initialAudio = "original";
    const isItemMovie = item.type === "movie" || (item.type === "cartoon" && !item.season);
    if (!forceStartFromBeginning && currentContinueItem) {
      if (isItemMovie) {
        initialTime = currentContinueItem.progress || 0;
        initialAudio = currentContinueItem.selectedAudio || "original";
      } else if (
        currentContinueItem.season === item.season &&
        currentContinueItem.episode === item.episode
      ) {
        initialTime = currentContinueItem.progress || 0;
        initialAudio = currentContinueItem.selectedAudio || "original";
      }
    }

    // Auto-select dub from user preferences if no saved audio
    if (initialAudio === "original" && user?.preferences?.autoSelectDub && user?.preferences?.audioLanguage) {
      const preferredLang = user.preferences.audioLanguage;
      if (preferredLang !== "original" && media?.available_audio_languages) {
        const langExists = media.available_audio_languages.some((l) => l.iso_639_1 === preferredLang);
        if (langExists) {
          initialAudio = preferredLang;
        }
      }
    }

    lastSavedProgressRef.current = initialTime;
    lastSavedTimeRef.current = Date.now();

    setPlayingVideo(item);
    setPlaybackTime(initialTime);
    setSelectedAudio(initialAudio);

    const mediaPayload = {
      id: String(id),
      type: item.type,
      title: media.title || media.name,
      name: media.name,
      poster_path: media.poster_path,
      progress: Math.floor(initialTime),
      duration: Math.floor(item.duration || 0),
      selectedAudio: initialAudio,
    };
    if (!isItemMovie) {
      mediaPayload.season = item.season;
      mediaPayload.episode = item.episode;
    }

    if (!isItemMovie && item.season && !seasonEpisodes[item.season]) {
      getTVSeasonDetails(id, item.season)
        .then((data) => {
          setSeasonEpisodes((prev) => ({
            ...prev,
            [item.season]: data.episodes || [],
          }));
        })
        .catch((err) => console.error("Error prefetching episodes for player:", err));
    }

    addContinueWatching(mediaPayload);
  };

  const openRequestedPlayback = useEffectEvent((params) => {
    if (!user) {
      if (!isUpcomingContent(media)) redirectToPlaybackLogin(params);
      return;
    }
    const item = { type, title: media.title || media.name };
    if (isMovie) {
      item.duration = (media.runtime || 120) * 60;
    } else {
      const season = params.get("season");
      const episode = params.get("episode");
      const selectedEpisode = /^\d+$/.test(season) && /^[1-9]\d*$/.test(episode);
      item.season = selectedEpisode ? Number(season) : currentContinueItem?.season ?? 1;
      item.episode = selectedEpisode ? Number(episode) : currentContinueItem?.episode ?? 1;
      item.title = `S${item.season}E${item.episode}`;
      item.duration = type === "anime" ? 1440 : 2700;
    }
    startPlayback(item, params.get("restart") === "true");
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!media || loading || authLoading || error || handledPlayRequest.current === location.key) return;
    if (!location.state?.autoplay && params.get("play") !== "true") return;
    handledPlayRequest.current = location.key;
    openRequestedPlayback(params);
    if (isAuthenticated) {
      for (const param of ["play", "season", "episode", "restart"]) params.delete(param);
      navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true });
    }
  }, [media, loading, authLoading, error, location, isAuthenticated, navigate]);

  const handlePlayerProgress = (progress, duration, eventType) => {
    if (!playingVideo) return;

    setPlaybackTime(progress);

    const now = Date.now();
    const timeSinceLastSave = now - lastSavedTimeRef.current;
    const progressDiff = Math.abs(progress - lastSavedProgressRef.current);

    const isSignificantEvent = ["pause", "seeked", "ended"].includes(eventType);
    const isFiveSecondsPassed = timeSinceLastSave >= 5000 || progressDiff >= 5;

    if (isSignificantEvent || isFiveSecondsPassed) {
      lastSavedTimeRef.current = now;
      lastSavedProgressRef.current = progress;

      const isMoviePlay = playingVideo.type === "movie" || (playingVideo.type === "cartoon" && !playingVideo.season);
      const mediaPayload = {
        id: String(id),
        type: playingVideo.type,
        title: media.title || media.name,
        name: media.name,
        poster_path: media.poster_path,
        progress: Math.floor(progress),
        duration: Math.floor(duration || playingVideo.duration || 0),
        selectedAudio,
      };
      if (!isMoviePlay) {
        mediaPayload.season = playingVideo.season;
        mediaPayload.episode = playingVideo.episode;
      }
      addContinueWatching(mediaPayload);
    }
  };

  const handleClosePlayer = () => {
    setPlayingVideo(null);
  };

  const handleAudioChange = (newAudioLang) => {
    setSelectedAudio(newAudioLang);
  };

  const playNextEpisode = () => {
    if (nextEpisode) {
      startPlayback({
        type,
        season: nextEpisode.season,
        episode: nextEpisode.episode,
        title: `S${nextEpisode.season}E${nextEpisode.episode}`,
        duration: type === "anime" ? 1440 : 2700,
      });
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // TV / Anime Next Episode Logic
  const getNextEpisodeInfo = () => {
    if (isMovie || !media || !currentContinueItem) return null;
    const s = currentContinueItem.season || 1;
    const e = currentContinueItem.episode || 1;

    const currentSeason = media.seasons?.find((season) => season.season_number === s);
    if (!currentSeason) return null;

    if (e < currentSeason.episode_count) {
      return { season: s, episode: e + 1 };
    } else {
      const nextSeason = media.seasons?.find((season) => season.season_number === s + 1);
      if (nextSeason) {
        return { season: s + 1, episode: 1 };
      }
    }
    return null;
  };

  const nextEpisode = getNextEpisodeInfo();

  if (loading || authLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <Loader />
      </div>
    );
  }

  if (error === "restricted") {
    if (!isAuthenticated) {
      const params = new URLSearchParams(location.search);
      if (location.state?.autoplay) params.set("play", "true");
      const redirect = location.pathname + (params.size ? "?" + params : "") + location.hash;
      return <Navigate to={"/login?" + new URLSearchParams({ redirect })} replace />;
    }
    const isUnderage = user && user.age < 18;
    return (
      <div className="min-h-screen bg-black relative flex items-center justify-center font-[Inter] overflow-hidden text-white px-4">
        {/* Floating Blobs for visual excellence */}
        <div className="absolute top-1/4 left-1/4 w-72 h-72 rounded-full bg-red-600/10 blur-[100px] pointer-events-none"></div>
        <div className="absolute bottom-1/4 right-1/4 w-72 h-72 rounded-full bg-zinc-800/20 blur-[100px] pointer-events-none"></div>
        
        {/* Glassmorphism Restricted Card */}
        <div className="relative z-10 w-full max-w-md p-8 sm:p-10 rounded-2xl bg-zinc-950/60 border border-white/10 backdrop-blur-xl shadow-2xl text-center">
          <div className="mb-6 flex justify-center">
            <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shadow-[0_0_15px_rgba(239,68,68,0.1)]">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
              </svg>
            </div>
          </div>
          
          <h2 className="text-2xl font-bold font-['ROSSTEN'] tracking-wider text-white mb-2">
            ðŸ”’ Age Restricted
          </h2>
          <p className="text-xs text-zinc-400 mb-8 leading-relaxed">
            {isUnderage
              ? "This content is available only for users aged 18 or above."
              : "This content is rated mature (18+) and is locked. You must be at least 18 years old and have content filters disabled to view this page."
            }
          </p>

          <div className="flex flex-col sm:flex-row gap-3 text-center justify-center items-center">
            <button
              onClick={handleBack}
              className="w-full sm:flex-1 py-3 rounded-xl bg-zinc-900 border border-white/5 hover:border-white/15 hover:bg-zinc-850 text-white font-semibold text-sm cursor-pointer transition-all duration-200"
            >
              Go Back
            </button>
            <button
              onClick={() => navigate("/profile")}
              className="w-full sm:flex-1 gradient-btn py-3.5 rounded-xl text-white font-semibold text-sm cursor-pointer shadow-lg hover:shadow-blue-500/20 active:scale-[0.98] transition-all duration-200"
            >
              Update Profile
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (error || !media) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center text-white px-4">
        <p className="text-xl text-red-500 mb-4">{error || "Media not found"}</p>
        <button
          onClick={handleBack}
          className="bg-yellow-400 hover:bg-yellow-300 text-black px-6 py-2 rounded-lg font-bold transition duration-200 cursor-pointer"
        >
          Go Back
        </button>
      </div>
    );
  }

  const title = media.title || media.name || "Untitled";
  const tagline = media.tagline;
  const overview = media.overview;
  const rating = media.vote_average ? media.vote_average.toFixed(1) : "N/A";
  const releaseDate = media.release_date || media.first_air_date || "";

  // Release gate
  const upcoming = isUpcomingContent(media);
  const isNotified = isNotifiedFor ? isNotifiedFor(String(id)) : false;

  const handleNotifyMeClick = () => {
    if (!user) {
      navigate("/login");
      return;
    }
    toggleNotifyMe({
      contentId: String(id),
      contentType: type,
      title: media.title || media.name,
      releaseDate: media.release_date || media.first_air_date,
    });
  };
  const genres = media.genres || [];
  const runtime = media.runtime; // For movie
  const posterPath = media.poster_path;
  const backdropPath = media.backdrop_path;
  const status = media.status || "Unknown";

  const formatCurrency = (amount) => {
    if (!amount) return "N/A";
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  // Find YouTube trailer
  const trailerVideo = media.videos?.results?.find(
    (v) => v.type === "Trailer" && v.site === "YouTube"
  );
  const trailerKey = trailerVideo?.key;

  // Format runtime
  const formatRuntime = (mins) => {
    if (!mins) return "";
    const hrs = Math.floor(mins / 60);
    const remainingMins = mins % 60;
    return hrs > 0 ? `${hrs}h ${remainingMins}m` : `${remainingMins}m`;
  };

  const cast = media.credits?.cast || [];
  const director = media.credits?.crew?.find((member) => member.job === "Director");

  const releaseYear = formatReleaseYear(media.release_date || media.first_air_date);
  
  let seoTitle = "";
  let categoryLabel = "";
  let keywords = "";
  let jsonLd = null;

  if (type === "movie") {
    categoryLabel = "Movie";
    seoTitle = `${title} ${releaseYear} | Movie Details, Cast & Recommendations`;
    keywords = generateMovieKeywords(media, media.credits);
    jsonLd = generateMovieJsonLd(media, media.credits);
  } else {
    if (type === "anime") {
      categoryLabel = "Anime";
      seoTitle = `${title} | Anime Details`;
    } else if (type === "cartoon") {
      categoryLabel = "Cartoon";
      seoTitle = `${title} | Cartoon Details`;
    } else if (type === "web-series") {
      categoryLabel = "Web Series";
      seoTitle = `${title} | Web Series Details`;
    } else {
      categoryLabel = "TV Show";
      seoTitle = `${title} | TV Show Details`;
    }
    keywords = generateTVKeywords(media, media.credits, categoryLabel);
    jsonLd = generateTVSeriesJsonLd(media, media.credits);
  }

  const slug = generateSlug(title, media.id);
  const canonicalPath = `/${type}/${slug}`;

  const breadcrumbList = generateBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: categoryLabel === "Movie" ? "Movies" : (categoryLabel === "TV Show" ? "TV Shows" : categoryLabel), path: `/${type}` },
    { name: title, path: canonicalPath }
  ]);

  const combinedJsonLd = jsonLd ? [jsonLd, breadcrumbList] : breadcrumbList;

  const seoDescription = media.overview 
    ? truncateDescription(media.overview)
    : `Explore ${title} ${categoryLabel.toLowerCase()} details, cast, ratings, trailers, similar titles and recommendations.`;

  const ogImageUrl = media.backdrop_path 
    ? `https://image.tmdb.org/t/p/w780${media.backdrop_path}`
    : (media.poster_path ? `https://image.tmdb.org/t/p/w500${media.poster_path}` : undefined);

  return (
    <div className="min-h-screen bg-black text-white pb-16 font-[Inter]">
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        keywords={keywords}
        canonicalPath={canonicalPath}
        ogType={type === "movie" ? "video.movie" : "video.tv_show"}
        ogImage={ogImageUrl}
        jsonLd={combinedJsonLd}
      />
      <header className="title-hero">
        {backdropPath && (
          <img src={`https://image.tmdb.org/t/p/original${backdropPath}`} alt="" className="title-hero__image" />
        )}
        <div className="title-hero__inner">
          <button onClick={handleBack} className="title-back" aria-label="Go back">
            <span aria-hidden="true">←</span> Back
          </button>
          <div className="title-intro">
            <div className="title-kicker">
              <span>{categoryLabel}</span>
              {upcoming && <span>Upcoming</span>}
            </div>
            <h1>{title}</h1>
            <div className="title-meta">
              {rating !== "N/A" && <span className="title-score" aria-label={`Rated ${rating} out of 10`}>
                <span aria-hidden="true">★</span> {rating}<small>/10</small>
              </span>}
              {releaseYear && <span>{releaseYear}</span>}
              {isMovie && runtime > 0 && <span>{formatRuntime(runtime)}</span>}
            </div>
            {genres.length > 0 && <div className="title-genres">{genres.map(g => <span key={g.id}>{g.name}</span>)}</div>}
            {tagline && <p className="title-tagline">{tagline}</p>}
            <div className={upcoming ? "title-actions" : "title-actions title-actions--released"}>
                {/* Play / Upcoming CTA buttons */}
                {upcoming ? (
                  /* ===== UPCOMING CONTENT UI ===== */
                  <>
                    {/* Release date & countdown */}
                    <div className="flex flex-col gap-1 mb-1 w-full">
                      <div className="flex items-center gap-2 bg-violet-600/10 border border-violet-500/30 rounded-lg px-4 py-2.5">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-violet-400 shrink-0">
                          <path d="M17 3H21C21.5523 3 22 3.44772 22 4V20C22 20.5523 21.5523 21 21 21H3C2.44772 21 2 20.5523 2 20V4C2 3.44772 2.44772 3 3 3H7V1H9V3H15V1H17V3ZM19 11H5V19H19V11ZM15 3H9V5H15V3ZM4 9H20V5H4V9Z" />
                        </svg>
                        <div>
                          <p className="text-[11px] text-violet-400 font-semibold uppercase tracking-wider">Release Date</p>
                          <p className="text-white font-bold text-sm">{formatReleaseDate(releaseDate)}</p>
                        </div>
                        <span className="ml-auto bg-violet-600/30 text-violet-300 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-violet-500/40">
                          {getCountdownLabel(media)}
                        </span>
                      </div>
                    </div>

                    {/* Notify Me button */}
                    <button
                      onClick={handleNotifyMeClick}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                        isNotified
                          ? "bg-violet-600/20 border-violet-500 text-violet-300"
                          : "bg-violet-600 border-violet-600 text-white hover:bg-violet-500"
                      }`}
                      title={isNotified ? "Remove notification" : "Notify me when released"}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                        <path d="M20 17H22V19H2V17H4V10C4 5.58172 7.58172 2 12 2C16.4183 2 20 5.58172 20 10V17ZM18 17V10C18 6.68629 15.3137 4 12 4C8.68629 4 6 6.68629 6 10V17H18ZM9 21H15V23H9V21Z" />
                      </svg>
                      {isNotified ? "Notified \u2713" : "Notify Me"}
                    </button>

                    {/* Watchlist button */}
                    <button
                      onClick={handleWatchlistClick}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                        isWatchlisted
                          ? "bg-yellow-400/10 border-yellow-400 text-yellow-400"
                          : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/15"
                      }`}
                      title={isWatchlisted ? "Remove from Watchlist" : "Add to Watchlist"}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill={isWatchlisted ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                        <path d="M5 3H19C20.1046 3 21 3.89543 21 5V21L12 17L3 21V5C3 3.89543 3.89543 3 5 3Z"></path>
                      </svg>
                      {isWatchlisted ? "In Watchlist" : "Watchlist"}
                    </button>

                    {/* Trailer button (only if trailerKey exists) */}
                    {trailerKey && (
                      <button
                        onClick={() => setLoadTrailer(true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-gray-300 hover:bg-white/15 text-xs font-semibold backdrop-blur-sm transition cursor-pointer"
                        title="Watch Trailer"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                          <path d="M2 3.9934C2 3.44476 2.45531 3 2.9918 3H21.0082C21.556 3 22 3.44495 22 3.9934V20.0066C22 20.5552 21.5447 21 21.0082 21H2.9918C2.44405 21 2 20.5551 2 20.0066V3.9934ZM8 7V17L16 12L8 7Z" />
                        </svg>
                        Watch Trailer
                      </button>
                    )}
                  </>
                ) : (
                  /* ===== RELEASED CONTENT UI ===== */
                  <>
                    {isMovie ? (
                      <>
                        <button
                          onClick={() => startPlayback({ type: type, title, duration: (runtime || 120) * 60 }, true)}
                          className="title-play"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                            <path d="M8 5V19L19 12L8 5Z" />
                          </svg>
                          Watch Now
                        </button>

                        {currentContinueItem && currentContinueItem.progress > 0 && (
                          <button
                            onClick={() => startPlayback({ type: type, title, duration: (runtime || 120) * 60 })}
                            className="gradient-btn text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-1.5 active:scale-95 transition-all shadow-lg hover:shadow-blue-500/20 cursor-pointer"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                              <path d="M8 5V19L19 12L8 5Z" />
                            </svg>
                            Resume Watching ({formatTime(currentContinueItem.progress)})
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() =>
                            startPlayback({
                              type,
                              season: 1,
                              episode: 1,
                              title: `S1E1`,
                              duration: type === "anime" ? 1440 : 2700,
                            }, true)
                          }
                          className="title-play"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                            <path d="M8 5V19L19 12L8 5Z" />
                          </svg>
                          Play Episode
                        </button>

                        {currentContinueItem && (
                          <button
                            onClick={() =>
                              startPlayback({
                                type,
                                season: currentContinueItem.season || 1,
                                episode: currentContinueItem.episode || 1,
                                title: `S${currentContinueItem.season}E${currentContinueItem.episode}`,
                                duration: currentContinueItem.duration || (type === "anime" ? 1440 : 2700),
                              })
                            }
                            className="gradient-btn text-white text-xs font-bold px-4 py-2.5 rounded-lg flex items-center gap-1.5 active:scale-95 transition-all shadow-lg hover:shadow-blue-500/20 cursor-pointer"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                              <path d="M8 5V19L19 12L8 5Z" />
                            </svg>
                            Continue Episode S{currentContinueItem.season}E{currentContinueItem.episode}
                          </button>
                        )}
                      </>
                    )}

                    {/* Watchlist button (released) */}
                    <button
                      onClick={handleWatchlistClick}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                        isWatchlisted
                          ? "bg-yellow-400/10 border-yellow-400 text-yellow-400"
                          : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/15"
                      }`}
                      title={isWatchlisted ? "Remove from Watchlist" : "Add to Watchlist"}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill={isWatchlisted ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                        <path d="M5 3H19C20.1046 3 21 3.89543 21 5V21L12 17L3 21V5C3 3.89543 3.89543 3 5 3Z"></path>
                      </svg>
                      {isWatchlisted ? "In Watchlist" : "Watchlist"}
                    </button>

                    {/* Favorite button (released) */}
                    <button
                      onClick={handleFavoriteClick}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                        isFavorite
                          ? "bg-red-500/10 border-red-500 text-red-500"
                          : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/15"
                      }`}
                      title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill={isFavorite ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                        <path d="M12.001 4.52853C14.35 2.42 17.98 2.49 20.2426 4.75736C22.5053 7.02472 22.583 10.6373 20.4786 12.993L12.0014 21.485L3.52138 12.993C1.41705 10.6373 1.49471 7.01901 3.75736 4.75736C6.02002 2.49571 9.6531 2.41165 12.001 4.52853Z"></path>
                      </svg>
                      {isFavorite ? "Favorited" : "Favorite"}
                    </button>
                  </>
                )}
            </div>
          </div>
        </div>
      </header>

      <section className="title-summary" aria-label="Title details">
        {posterPath && <img className="title-poster" src={`https://image.tmdb.org/t/p/w342${posterPath}`}
          alt={`${title} poster`} width="160" height="240" />}
        <div className="title-summary__body">
          {overview && (
            <div className="title-overview">
              <h2>Overview</h2>
              <p>{overview}</p>
            </div>
          )}
          <div className="title-facts">
              {isMovie ? (
                <>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Release Date</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{formatReleaseDate(releaseDate) || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Runtime</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{formatRuntime(runtime) || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Budget</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{formatCurrency(media.budget)}</p>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Box Office (Revenue)</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{formatCurrency(media.revenue)}</p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Air Status</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{status}</p>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Total Seasons</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{media.number_of_seasons || "N/A"} Seasons</p>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-xs uppercase font-bold">Total Episodes</span>
                    <p className="text-gray-200 font-semibold mt-0.5">{media.number_of_episodes || "N/A"} Episodes</p>
                  </div>
                  {type === "anime" ? (
                    <div>
                      <span className="text-zinc-500 text-xs uppercase font-bold">Studio</span>
                      <p className="text-gray-200 font-semibold mt-0.5">
                        {media.production_companies?.[0]?.name || "Unknown"}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <span className="text-zinc-500 text-xs uppercase font-bold">Network</span>
                      <p className="text-gray-200 font-semibold mt-0.5">
                        {media.networks?.[0]?.name || "Unknown"}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Available Audio Languages Display */}
            {media?.available_audio_languages && media.available_audio_languages.length > 1 && (
              <div className="mt-5 w-full max-w-xl">
                <div className="flex items-center gap-2 mb-2">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-blue-400">
                    <path d="M12 3C7.03 3 3 7.03 3 12C3 16.97 7.03 21 12 21C16.97 21 21 16.97 21 12C21 7.03 16.97 3 12 3ZM12 19C8.13 19 5 15.87 5 12C5 8.13 8.13 5 12 5C15.87 5 19 8.13 19 12C19 15.87 15.87 19 12 19ZM10 8V16L15 12L10 8Z" />
                  </svg>
                  <span className="text-zinc-500 text-xs uppercase font-bold tracking-wider">Available Audio</span>
                  <span className="text-zinc-600 text-[10px] font-medium">({media.available_audio_languages.length} languages)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {media.available_audio_languages.slice(0, 12).map((lang) => {
                    const isOriginal = lang.iso_639_1 === media.original_language;
                    return (
                      <span
                        key={`${lang.iso_639_1}-${lang.iso_3166_1}`}
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition ${
                          isOriginal
                            ? "bg-blue-500/10 border-blue-500/20 text-blue-400"
                            : "bg-white/5 border-white/10 text-zinc-300"
                        }`}
                      >
                        ðŸŽ§ {lang.english_name || lang.name || lang.iso_639_1}
                        {isOriginal && <span className="ml-1 opacity-60">(Original)</span>}
                      </span>
                    );
                  })}
                  {media.available_audio_languages.length > 12 && (
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-zinc-500">
                      +{media.available_audio_languages.length - 12} more
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* TV & Anime Episode Details (Next Episode & Last Watched) */}
            {type !== "movie" && (currentContinueItem || nextEpisode) && (
              <div className="mt-6 w-full max-w-xl space-y-3">
                {currentContinueItem && (
                  <div className="p-3.5 bg-white/5 border border-white/5 rounded-xl text-xs flex justify-between items-center">
                    <div>
                      <span className="text-yellow-400 font-bold uppercase tracking-wider text-[10px]">Last Watched Episode</span>
                      <h4 className="font-bold text-white mt-0.5 text-sm">
                        Season {currentContinueItem.season}, Episode {currentContinueItem.episode}
                      </h4>
                      {currentContinueItem.progress > 0 && (
                        <p className="text-zinc-400 mt-0.5">
                          Progress: {formatTime(currentContinueItem.progress)} / {formatTime(currentContinueItem.duration || (type === "anime" ? 1440 : 2700))}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() =>
                        startPlayback({
                          type,
                          season: currentContinueItem.season,
                          episode: currentContinueItem.episode,
                          title: `S${currentContinueItem.season}E${currentContinueItem.episode}`,
                          duration: currentContinueItem.duration || (type === "anime" ? 1440 : 2700),
                        })
                      }
                      className="bg-yellow-400 text-black font-bold px-3 py-1.5 rounded-lg active:scale-95 transition-all text-xs hover:bg-yellow-300 cursor-pointer"
                    >
                      Resume
                    </button>
                  </div>
                )}
                {!isMovie && nextEpisode && (
                  <div className="p-3.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-xs flex justify-between items-center">
                    <div>
                      <span className="text-blue-400 font-bold uppercase tracking-wider text-[10px]">Next Episode</span>
                      <h4 className="font-bold text-white mt-0.5 text-sm">
                        Season {nextEpisode.season}, Episode {nextEpisode.episode}
                      </h4>
                    </div>
                    <button
                      onClick={() =>
                        startPlayback({
                          type: "tv",
                          season: nextEpisode.season,
                          episode: nextEpisode.episode,
                          title: `S${nextEpisode.season}E${nextEpisode.episode}`,
                          duration: 2700,
                        })
                      }
                      className="bg-blue-500 text-white font-bold px-3 py-1.5 rounded-lg active:scale-95 transition-all text-xs hover:bg-blue-400 cursor-pointer"
                    >
                      Play Next
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Movie Collection */}
            {isMovie && media.belongs_to_collection && (
              <div className="mt-6 w-full max-w-xl bg-zinc-900/40 p-4 rounded-xl border border-white/5 flex items-center gap-4">
                <img
                  src={`https://image.tmdb.org/t/p/w92${media.belongs_to_collection.poster_path}`}
                  alt=""
                  width={48}
                  height={72}
                  className="w-12 h-18 object-cover rounded shadow"
                />
                <div>
                  <span className="text-[10px] text-yellow-400 uppercase font-bold tracking-wider">Part of the Collection</span>
                  <h4 className="text-sm font-bold text-white mt-0.5">{media.belongs_to_collection.name}</h4>
                </div>
              </div>
            )}
        </div>
      </section>

      {/* Content sections */}
      <div className="title-sections space-y-12">
        {/* Cast & Crew Horizontal Slider */}
        {cast.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold mb-4 border-l-4 border-yellow-400 pl-3">
              Cast & Actors
            </h2>
            <div className="select-none py-2">
              <Swiper
                modules={[FreeMode]}
                freeMode={true}
                grabCursor={true}
                spaceBetween={16}
                slidesPerView={"auto"}
                className="mySwiper"
              >
                {cast.slice(0, 15).map((actor) => {
                  const profileImg = actor.profile_path
                    ? `https://image.tmdb.org/t/p/w185${actor.profile_path}`
                    : "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=185&q=80";

                  return (
                    <SwiperSlide key={actor.id} style={{ width: "128px" }}>
                      <Link
                        to={`/person/${generateSlug(actor.name, actor.id)}`}
                        className="group flex flex-col gap-2 cursor-pointer"
                      >
                        <div className="aspect-[2/3] rounded-lg overflow-hidden border border-white/10 bg-gray-950 shadow-md">
                          <img
                            src={profileImg}
                            alt={actor.name}
                            width={128}
                            height={192}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            loading="lazy"
                          />
                        </div>
                        <p className="text-xs font-bold text-gray-200 truncate group-hover:text-yellow-400 transition">
                          {actor.name}
                        </p>
                        <p className="text-[10px] text-gray-400 truncate italic leading-tight">
                          {actor.character}
                        </p>
                      </Link>
                    </SwiperSlide>
                  );
                })}
              </Swiper>
            </div>
          </div>
        )}

        {/* YouTube Trailer Section (Movies only) */}
        {isMovie && (
          trailerKey ? (
            <div>
              <h2 className="text-2xl font-bold mb-4 border-l-4 border-yellow-400 pl-3">
                Official Trailer
              </h2>
              <div className="relative w-full aspect-video rounded-xl overflow-hidden shadow-2xl border border-white/5 bg-zinc-950">
                {loadTrailer ? (
                  <iframe
                    className="absolute inset-0 w-full h-full"
                    src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0&modestbranding=1`}
                    title={`${title} Trailer`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  ></iframe>
                ) : (
                  <div 
                    onClick={() => setLoadTrailer(true)}
                    className="absolute inset-0 w-full h-full cursor-pointer group flex items-center justify-center bg-cover bg-center"
                    style={{ backgroundImage: backdropPath ? `url(https://image.tmdb.org/t/p/w780${backdropPath})` : "none" }}
                  >
                    {/* Dark overlay */}
                    <div className="absolute inset-0 bg-black/40 group-hover:bg-black/60 transition-colors duration-300"></div>
                    
                    {/* Play Icon */}
                    <div className="relative z-10 w-16 h-16 rounded-full bg-red-600 group-hover:bg-red-500 text-white flex items-center justify-center shadow-xl group-hover:scale-110 transition-all duration-300">
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8 ml-1">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-8 text-center text-gray-400">
              No official trailer available.
            </div>
          )
        )}

        {/* TV/Anime Seasons Section */}
        {type !== "movie" && media.seasons && media.seasons.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold mb-6 border-l-4 border-yellow-400 pl-3">
              Seasons & Episodes
            </h2>
            <div className="space-y-4">
              {media.seasons
                .filter((season) => season.season_number > 0)
                .map((season) => {
                  const seasonPoster = season.poster_path
                    ? `https://image.tmdb.org/t/p/w92${season.poster_path}`
                    : posterPath
                    ? `https://image.tmdb.org/t/p/w92${posterPath}`
                    : "https://images.unsplash.com/photo-1594909122845-11baa439b7bf?auto=format&fit=crop&w=92&q=60";

                  const isExpanded = expandedSeason === season.season_number;
                  const currentEpisodes = seasonEpisodes[season.season_number] || [];
                  const isEpisodesLoading = loadingSeason === season.season_number;

                  return (
                    <div
                      key={season.id}
                      className="border border-gray-800 rounded-xl bg-gray-900/20 overflow-hidden"
                    >
                      <button
                        onClick={() => toggleSeason(season.season_number)}
                        className="w-full flex items-center justify-between p-4 text-left hover:bg-white/5 transition duration-200 cursor-pointer"
                      >
                        <div className="flex gap-4 items-center min-w-0">
                          <img
                            src={seasonPoster}
                            alt={season.name}
                            width={48}
                            height={72}
                            className="w-12 aspect-[2/3] object-cover rounded shadow"
                            loading="lazy"
                          />
                          <div className="min-w-0">
                            <h3 className="font-bold text-white text-sm md:text-base truncate">
                              {season.name}
                            </h3>
                            <p className="text-xs text-yellow-400 font-medium mt-0.5">
                              {season.episode_count} Episodes {"\u2022"}{" "}
                              {season.air_date ? season.air_date.slice(0, 4) : "TBA"}
                            </p>
                          </div>
                        </div>

                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          className={`w-6 h-6 text-gray-400 transition-transform duration-300 shrink-0 ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        >
                          <path d="M11.9997 13.1714L16.9495 8.22168L18.3637 9.63589L11.9997 15.9999L5.63574 9.63589L7.04996 8.22168L11.9997 13.1714Z"></path>
                        </svg>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-gray-800 bg-black/40 px-6 py-4">
                          {isEpisodesLoading ? (
                            <EpisodeSkeleton />
                          ) : currentEpisodes.length > 0 ? (
                            <div className="space-y-6">
                              {currentEpisodes.map((episode) => {
                                const stillUrl = episode.still_path
                                  ? `https://image.tmdb.org/t/p/w185${episode.still_path}`
                                  : "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=185&q=80";

                                // Check if this specific episode is currently being watched
                                const isCurrentEpisodeActive =
                                  currentContinueItem &&
                                  currentContinueItem.season === season.season_number &&
                                  currentContinueItem.episode === episode.episode_number;

                                const epDuration = type === "anime" ? 1440 : 2700;
                                const epProgress = isCurrentEpisodeActive ? currentContinueItem.progress : 0;
                                const progressPercentage = epProgress ? Math.min((epProgress / epDuration) * 100, 100) : 0;

                                return (
                                  <div
                                    key={episode.id}
                                    className="flex flex-col sm:flex-row gap-4 items-start border-b border-gray-800/50 pb-6 last:border-b-0 last:pb-0"
                                  >
                                    {/* Still & Progress Bar */}
                                    <div 
                                      onClick={() =>
                                        startPlayback({
                                          type,
                                          season: season.season_number,
                                          episode: episode.episode_number,
                                          title: `S${season.season_number}E${episode.episode_number} - ${episode.name}`,
                                          duration: epDuration,
                                        })
                                      }
                                      className="relative w-full sm:w-44 aspect-[16/9] rounded-lg overflow-hidden shrink-0 bg-gray-950 border border-white/5 shadow-md group cursor-pointer"
                                    >
                                      <img
                                        src={stillUrl}
                                        alt={episode.name}
                                        width={176}
                                        height={99}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-all duration-300"
                                        loading="lazy"
                                      />
                                      {/* Play Overlay Hover */}
                                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all duration-300">
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8 text-white">
                                          <path d="M8 5V19L19 12L8 5Z" />
                                        </svg>
                                      </div>

                                      {/* Episode Progress Bar */}
                                      {progressPercentage > 0 && (
                                        <div className="absolute bottom-0 left-0 w-full h-1.5 bg-white/20">
                                          <div
                                            className="h-full bg-yellow-400 transition-all duration-300"
                                            style={{ width: `${progressPercentage}%` }}
                                          ></div>
                                        </div>
                                      )}
                                    </div>

                                    {/* Info */}
                                    <div className="flex-1 min-w-0">
                                      <h4 className="font-bold text-gray-100 text-sm md:text-base leading-snug">
                                        Ep {episode.episode_number}: {episode.name}
                                      </h4>
                                      <div className="flex gap-2 text-xs text-yellow-400 font-medium mt-1">
                                        {episode.air_date && (
                                          <span>
                                            {new Date(episode.air_date).toLocaleDateString("en-US", {
                                              year: "numeric",
                                              month: "short",
                                              day: "numeric",
                                            })}
                                          </span>
                                        )}
                                        {episode.runtime && (
                                          <>
                                            <span className="text-gray-700">{"\u2022"}</span>
                                            <span>{episode.runtime}m</span>
                                          </>
                                        )}
                                      </div>
                                      {episode.overview && (
                                        <p className="text-xs md:text-sm text-gray-400 mt-2 leading-relaxed">
                                          {episode.overview}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-sm text-gray-500 text-center py-4">
                              No episodes found for this season.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Similar & Recommendations Slider lists */}
      <div className="mt-6">
        {(type === "movie" || type === "cartoon") && media.similar?.results && media.similar.results.length > 0 && (
          <MediaSlider
            title={type === "cartoon" ? "Similar Cartoons" : "Similar Movies"}
            items={media.similar.results}
            type={type}
          />
        )}

        {(type === "tv" || type === "web-series") && media.similar?.results && media.similar.results.length > 0 && (
          <MediaSlider
            title={type === "web-series" ? "Similar Web Series" : "Similar TV Shows"}
            items={media.similar.results.filter(item => !item.genre_ids || !item.genre_ids.includes(16))}
            type={type}
          />
        )}

        {(type === "movie" || type === "cartoon") && media.recommendations?.results && media.recommendations.results.length > 0 && (
          <MediaSlider
            title="People also watched"
            items={media.recommendations.results}
            type={type}
          />
        )}

        {(type === "tv" || type === "web-series") && media.recommendations?.results && media.recommendations.results.length > 0 && (
          <MediaSlider
            title="People also watched"
            items={media.recommendations.results.filter(item => !item.genre_ids || !item.genre_ids.includes(16))}
            type={type}
          />
        )}

        {type === "anime" && media.recommendations?.results && media.recommendations.results.length > 0 && (
          <MediaSlider
            title="People also watched"
            items={media.recommendations.results.filter(item => item.genre_ids && item.genre_ids.includes(16))}
            type={type}
          />
        )}
      </div>

      {/* Dynamic SEO Internal Linking System */}
      <div className="max-w-6xl mx-auto px-6 md:px-12 mt-12 pt-8 border-t border-gray-800 space-y-10">
        
        {/* Movies Like This (Text-based links for search crawlers) */}
        {media.similar?.results && media.similar.results.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <span className="w-1 h-5 bg-yellow-400 rounded-full"></span>
              {type === "movie" ? "Movies Like This" : "Shows Like This"}
            </h3>
            <div className="flex flex-wrap gap-2 text-sm text-gray-400">
              {media.similar.results.slice(0, 10).map((item, idx) => {
                const itemTitle = item.title || item.name;
                const slug = generateSlug(itemTitle, item.id);
                return (
                  <React.Fragment key={item.id}>
                    <Link to={`/${type}/${slug}`} className="hover:text-yellow-400 transition font-medium">
                      {itemTitle}
                    </Link>
                    {idx < Math.min(media.similar.results.length, 10) - 1 && <span>•</span>}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {/* More From Same Genre */}
        {genres.length > 0 && (
          <div className="space-y-4">
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <span className="w-1 h-5 bg-yellow-400 rounded-full"></span>
              More From Same Genre
            </h3>
            <div className="flex flex-wrap gap-3">
              {genres.map((g) => {
                const pathType = type === "movie" ? "movies" : (type === "web-series" ? "web-series" : type);
                return (
                  <Link
                    key={g.id}
                    to={`/${pathType}/popular?genre=${g.id}`}
                    className="bg-[#111] hover:bg-[#222] border border-gray-800 hover:border-yellow-400 text-gray-300 hover:text-yellow-400 text-xs sm:text-sm px-4 py-2 rounded-xl transition duration-200"
                  >
                    Best {g.name} {type === "movie" ? "Movies" : "Shows"}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* More From Same Director */}
        {director && (
          <div className="space-y-4">
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <span className="w-1 h-5 bg-yellow-400 rounded-full"></span>
              More From Same Director
            </h3>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <Link
                to={`/person/${generateSlug(director.name, director.id)}`}
                className="inline-flex items-center gap-3 bg-[#111] hover:bg-[#222] border border-gray-800 hover:border-yellow-400 text-gray-300 hover:text-yellow-400 px-5 py-3 rounded-xl transition duration-200 w-fit"
              >
                {director.profile_path && (
                  <img
                    src={`https://image.tmdb.org/t/p/w185${director.profile_path}`}
                    alt={director.name}
                    className="w-10 h-10 rounded-full object-cover border border-white/10"
                    loading="lazy"
                  />
                )}
                <div className="text-left">
                  <p className="text-[10px] text-gray-500 font-semibold uppercase tracking-wider">Director</p>
                  <p className="font-bold text-sm">{director.name}</p>
                </div>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-yellow-400 ml-2">
                  <path d="M16.1716 10.9999L10.8076 5.63589L12.2218 4.22168L20 11.9999L12.2218 19.778L10.8076 18.3638L16.1716 12.9999H4V10.9999H16.1716Z"></path>
                </svg>
              </Link>
            </div>
          </div>
        )}

        {/* Entertainment Categories & Global Internal Navigation */}
        <div className="space-y-4 pt-4">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <span className="w-1 h-5 bg-yellow-400 rounded-full"></span>
            Explore Entertainment
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            <Link to="/movies/trending" className="block bg-[#111] hover:bg-[#222] border border-gray-800 hover:border-yellow-400 p-4 rounded-xl text-center transition duration-200">
              <p className="text-sm font-bold text-white">Trending Movies</p>
              <p className="text-xs text-gray-500 mt-1">What's hot today</p>
            </Link>
            <Link to="/movies/new-releases" className="block bg-[#111] hover:bg-[#222] border border-gray-800 hover:border-yellow-400 p-4 rounded-xl text-center transition duration-200">
              <p className="text-sm font-bold text-white">Latest Releases</p>
              <p className="text-xs text-gray-500 mt-1">Newly added movies</p>
            </Link>
            <Link to="/movies/top-rated" className="block bg-[#111] hover:bg-[#222] border border-gray-800 hover:border-yellow-400 p-4 rounded-xl text-center transition duration-200">
              <p className="text-sm font-bold text-white">Top Rated Movies</p>
              <p className="text-xs text-gray-500 mt-1">All-time masterpieces</p>
            </Link>
            <Link to="/explore" className="block bg-[#111] hover:bg-[#222] border border-gray-800 hover:border-yellow-400 p-4 rounded-xl text-center transition duration-200">
              <p className="text-sm font-bold text-white">Interactive Catalog</p>
              <p className="text-xs text-gray-500 mt-1">3D catalog search</p>
            </Link>
          </div>
        </div>
      </div>


      {/* Premium Media Player Modal Overlay */}
      {playingVideo && (
        <Suspense fallback={
          <div className="fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center gap-3">
            <Loader />
            <p className="text-yellow-400 font-bold font-[Inter] text-sm animate-pulse">Loading Premium Player...</p>
          </div>
        }>
          <VideoPlayer
            type={playingVideo.type}
            id={id}
            season={playingVideo.season}
            episode={playingVideo.episode}
            title={playingVideo.type === "movie" ? (media.title || media.name) : `${media.name || media.title} - S${playingVideo.season}E${playingVideo.episode}`}
            posterPath={media.poster_path}
            initialProgress={playbackTime}
            onProgressUpdate={handlePlayerProgress}
            onClose={handleClosePlayer}
            onNextEpisode={playNextEpisode}
            nextEpisodeAvailable={!!nextEpisode}
            availableLanguages={media?.available_audio_languages || []}
            originalLanguage={media?.original_language || ""}
            initialAudio={selectedAudio}
            onAudioChange={handleAudioChange}
            episodes={seasonEpisodes[playingVideo.season] || []}
            onPlayEpisode={(episodeNumber) => {
              startPlayback({
                type: playingVideo.type,
                season: playingVideo.season,
                episode: episodeNumber,
                title: `S${playingVideo.season}E${episodeNumber}`,
                duration: playingVideo.type === "anime" ? 1440 : 2700,
              });
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default DetailsPage;
