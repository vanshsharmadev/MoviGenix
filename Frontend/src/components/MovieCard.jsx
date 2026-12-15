import "./MovieCard.css";
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ProgressiveImage from "./ProgressiveImage";
import { isUpcomingContent, formatReleaseDate } from "../utils/releaseUtils";
import { generateSlug } from "../seo";

const MovieCard = ({ movie, type = "movie" }) => {
  const navigate = useNavigate();
  const { user, toggleWatchlist, getWatchlist } = useAuth();

  const title = movie.title || movie.name || "Untitled";
  const rating = movie.vote_average ? movie.vote_average.toFixed(1) : "N/A";

  // Responsive Image urls (w92 for tiny preview, w342 for high-res cards)
  const lowResPosterUrl = movie.poster_path
    ? `https://image.tmdb.org/t/p/w92${movie.poster_path}`
    : "https://images.unsplash.com/photo-1594909122845-11baa439b7bf?auto=format&fit=crop&w=92&q=60";

  const highResPosterUrl = movie.poster_path
    ? `https://image.tmdb.org/t/p/w342${movie.poster_path}`
    : "https://images.unsplash.com/photo-1594909122845-11baa439b7bf?auto=format&fit=crop&w=342&q=80";

  const srcSet = movie.poster_path
    ? `https://image.tmdb.org/t/p/w185${movie.poster_path} 1x, https://image.tmdb.org/t/p/w342${movie.poster_path} 2x`
    : undefined;

  const cardType = type === "anime" ? "anime" : (type === "web-series" ? "web-series" : (movie.media_type || type));

  // Check if item is in user's watchlist
  const watchlist = getWatchlist(cardType);
  const isInWatchlist = watchlist.some((item) => String(item.id || item.movieId || item.showId || item.animeId) === String(movie.id));

  // Release gate check
  const upcoming = isUpcomingContent(movie);
  const releaseDateStr = movie.release_date || movie.first_air_date;

  const handlePlayClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (upcoming) return; // Block play for unreleased content
    navigate(`/${cardType}/${generateSlug(title, movie.id)}`, { state: { autoplay: true } });
  };

  const handleWatchlistClick = async (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      navigate("/login");
      return;
    }

    await toggleWatchlist({
      id: movie.id,
      title: movie.title || movie.name,
      name: movie.name,
      poster_path: movie.poster_path,
      backdrop_path: movie.backdrop_path,
      vote_average: movie.vote_average,
      release_date: movie.release_date || movie.first_air_date,
      type: cardType
    });
  };

  const detailsUrl = `/${cardType}/${generateSlug(title, movie.id)}`;
  return (
    <article className="poster-tile">
      <div className="poster-tile__art">
        <Link to={detailsUrl} aria-label={title} className="block h-full">
          <ProgressiveImage lowResSrc={lowResPosterUrl} highResSrc={highResPosterUrl}
          srcSet={srcSet} sizes="180px" alt="" width={180} height={270}
          loading="lazy" className="h-full w-full object-cover" />
        </Link>
        {rating !== "N/A" && <span className="poster-tile__rating" aria-label={`Rated ${rating} out of 10`}>
          <i aria-hidden="true" className="ri-star-fill" />{rating}
        </span>}
      </div>
      <div className="poster-tile__body">
        <Link className="poster-tile__title" to={detailsUrl} title={title}>{title}</Link>
        {upcoming && <small>{upcoming
          ? ["Coming soon", releaseDateStr && formatReleaseDate(releaseDateStr)].filter(Boolean).join(" · ")
          : releaseDateStr.slice(0, 4)}</small>}
        <div className="poster-tile__actions">
          {upcoming ? <Link to={detailsUrl}>Details</Link> :
            <button type="button" onClick={handlePlayClick} aria-label={`Play ${title}`}>
              <i aria-hidden="true" className="ri-play-fill" /> Play
            </button>}
          <button type="button" onClick={handleWatchlistClick} aria-pressed={isInWatchlist}
            aria-label={`${isInWatchlist ? "Remove from" : "Add to"} watchlist: ${title}`}
            title={isInWatchlist ? "Remove from watchlist" : "Add to watchlist"}>
            <i aria-hidden="true" className={isInWatchlist ? "ri-check-line" : "ri-add-line"} />
          </button>
        </div>
      </div>
    </article>
  );
};

export default React.memo(MovieCard);
