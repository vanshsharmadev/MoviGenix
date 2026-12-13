const { canViewAnime } = require("../utils/animeAccess");
const crypto = require("node:crypto");
const { sendEmail, isEmailConfigured } = require("../utils/sendEmail");
const { migrationTicket, requestCode, verifyCode } = require("./phone.controller");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User.model");
const Content = require("../models/Content.model");
const Notification = require("../models/Notification.model");
const { clearUserCache } = require("../middlewares/auth.middleware");
const { getMediaMinimalDetails } = require("./movie.controller");
const axios = require("axios");
const {
  shouldRequireCaptcha,
  incrementFailedAttempts,
  clearFailedAttempts,
} = require("../utils/security");

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const getApiKey = () => process.env.TMDB_API_KEY;

const getParams = (extraParams = {}) => ({
  params: {
    api_key: getApiKey(),
    ...extraParams,
  },
});

const ADULT_RATINGS = [
  "NC-17",
  "R",
  "TV-MA",
  "18",
  "18+",
  "R18",
  "A",
  "X",
  "18R",
  "18TC",
  "M18",
];

const calculateAge = (dobString) => {
  if (!dobString) return 0;
  const today = new Date();
  const birthDate = new Date(dobString);
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
};

const fetchWithRetry = async (
  url,
  options = {},
  retries = 3,
  delayMs = 200,
) => {
  for (let i = 0; i < retries; i++) {
    try {
      return await axios.get(url, options);
    } catch (error) {
      if (i === retries - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
};

const EXPLICIT_RATINGS = ["NC-17", "R18", "X", "18R", "18+"];

const getOrFetchContentRating = async (id, type) => {
  const actualType = type === "anime" ? "tv" : type;
  let content = await Content.findOne({ id, type });
  if (content) {
    return content;
  }

  let isAdult = false;
  let ageRating = "G";
  let title = "";

  try {
    if (actualType === "movie") {
      const response = await fetchWithRetry(
        `${TMDB_BASE_URL}/movie/${id}`,
        getParams({ append_to_response: "release_dates" }),
      );
      const movieData = response.data;
      isAdult = movieData.adult || false;
      title = movieData.title || movieData.original_title || `Movie ID ${id}`;

      if (movieData.release_dates && movieData.release_dates.results) {
        const usRelease = movieData.release_dates.results.find(
          (r) => r.iso_3166_1 === "US",
        );
        const inRelease = movieData.release_dates.results.find(
          (r) => r.iso_3166_1 === "IN",
        );
        const ukRelease = movieData.release_dates.results.find(
          (r) => r.iso_3166_1 === "GB",
        );

        const certs = [];
        if (usRelease && usRelease.release_dates)
          certs.push(...usRelease.release_dates.map((d) => d.certification));
        if (inRelease && inRelease.release_dates)
          certs.push(...inRelease.release_dates.map((d) => d.certification));
        if (ukRelease && ukRelease.release_dates)
          certs.push(...ukRelease.release_dates.map((d) => d.certification));

        if (certs.length === 0) {
          for (const res of movieData.release_dates.results) {
            if (res.release_dates) {
              certs.push(...res.release_dates.map((d) => d.certification));
            }
          }
        }

        const activeCerts = certs.filter(Boolean);
        const adultCert = activeCerts.find((c) =>
          ADULT_RATINGS.includes(c.toUpperCase()),
        );
        if (adultCert) {
          isAdult = true;
          ageRating = adultCert;
        } else if (activeCerts.length > 0) {
          ageRating = activeCerts[0];
        }
      }
    } else {
      const response = await fetchWithRetry(
        `${TMDB_BASE_URL}/tv/${id}`,
        getParams({ append_to_response: "content_ratings" }),
      );
      const tvData = response.data;
      title = tvData.name || tvData.original_name || `Show ID ${id}`;

      if (tvData.content_ratings && tvData.content_ratings.results) {
        const usRating = tvData.content_ratings.results.find(
          (r) => r.iso_3166_1 === "US",
        );
        const inRating = tvData.content_ratings.results.find(
          (r) => r.iso_3166_1 === "IN",
        );
        const ukRating = tvData.content_ratings.results.find(
          (r) => r.iso_3166_1 === "GB",
        );

        const ratings = [];
        if (usRating) ratings.push(usRating.rating);
        if (inRating) ratings.push(inRating.rating);
        if (ukRating) ratings.push(ukRating.rating);

        if (ratings.length === 0) {
          ratings.push(...tvData.content_ratings.results.map((r) => r.rating));
        }

        const activeRatings = ratings.filter(Boolean);
        const adultRating = activeRatings.find((r) =>
          ADULT_RATINGS.includes(r.toUpperCase()),
        );
        if (adultRating) {
          isAdult = true;
          ageRating = adultRating;
        } else if (activeRatings.length > 0) {
          ageRating = activeRatings[0];
        }
      }
    }
  } catch (error) {
    console.error(`Error fetching rating for ${type} ${id}:`, error.message);
  }

  const isExplicit = isAdult || (ageRating && EXPLICIT_RATINGS.includes(String(ageRating).toUpperCase()));

  content = await Content.create({ 
    id, 
    type, 
    title, 
    isAdult: isAdult || isExplicit, 
    isExplicitAdult: isExplicit, 
    ageRating 
  });
  return content;
};

const enrichContinueWatchingLists = async (continueWatching) => {
  if (!continueWatching) return continueWatching;
  const categories = ["movie", "cartoon", "tv", "anime", "webSeries"];
  for (const cat of categories) {
    const list = continueWatching[cat];
    if (Array.isArray(list) && list.length > 0) {
      continueWatching[cat] = await Promise.all(
        list.map(async (item) => {
          const itemId = item.id || item.movieId || item.showId || item.animeId;
          const details = await getMediaMinimalDetails(itemId, cat);
          return {
            id: itemId,
            progress: item.progress || 0,
            duration: item.duration || 0,
            timestamp: item.timestamp || item.watchedAt || new Date(),
            season: item.season,
            episode: item.episode,
            selectedAudio: item.selectedAudio || "",
            title: details?.title || item.title || "",
            name: details?.name || item.name || "",
            poster_path: details?.poster_path || item.poster_path || "",
            backdrop_path: details?.backdrop_path || item.backdrop_path || "",
            vote_average: details?.vote_average || item.vote_average || 0,
          };
        })
      );
    }
  }
  return continueWatching;
};

const filterUserMediaLists = async (user) => {
  if (!user) return null;

  const userAge = user ? user.age : 0;
  const isMinor = !user || userAge < 18;
  const needsFiltering = isMinor || user.safeMode || user.hideMature;

  const userObj = user.toObject ? user.toObject() : user;
  if (!canViewAnime(user)) {
    if (userObj.watchlist) userObj.watchlist.anime = [];
    if (userObj.continueWatching) userObj.continueWatching.anime = [];
    if (userObj.favorites) userObj.favorites = userObj.favorites.filter(item => item.type !== "anime");
  }

  if (userObj.password) delete userObj.password;

  // Computed field: only adults can access content preferences
  userObj.showContentPreferences = user && user.isAdult && user.age >= 18;

  if (!needsFiltering) {
    if (userObj.continueWatching) {
      userObj.continueWatching = await enrichContinueWatchingLists(userObj.continueWatching);
    }
    return userObj;
  }

  const mediaItems = [];

  if (userObj.favorites) {
    mediaItems.push(
      ...userObj.favorites.map((f) => ({ id: String(f.id), type: f.type })),
    );
  }
  if (userObj.watchlist) {
    if (userObj.watchlist.movie) {
      mediaItems.push(
        ...userObj.watchlist.movie.map((m) => ({
          id: String(m.id),
          type: "movie",
        })),
      );
    }
    if (userObj.watchlist.cartoon) {
      mediaItems.push(
        ...userObj.watchlist.cartoon.map((m) => ({
          id: String(m.id),
          type: "cartoon",
        })),
      );
    }
    if (userObj.watchlist.tv) {
      mediaItems.push(
        ...userObj.watchlist.tv.map((t) => ({ id: String(t.id), type: "tv" })),
      );
    }
    if (userObj.watchlist.anime) {
      mediaItems.push(
        ...userObj.watchlist.anime.map((a) => ({
          id: String(a.id),
          type: "anime",
        })),
      );
    }
    if (userObj.watchlist.webSeries) {
      mediaItems.push(
        ...userObj.watchlist.webSeries.map((w) => ({
          id: String(w.id),
          type: "web-series",
        })),
      );
    }
  }
  if (userObj.continueWatching) {
    if (userObj.continueWatching.movie) {
      mediaItems.push(
        ...userObj.continueWatching.movie.map((m) => ({
          id: String(m.movieId || m.id),
          type: "movie",
        })),
      );
    }
    if (userObj.continueWatching.cartoon) {
      mediaItems.push(
        ...userObj.continueWatching.cartoon.map((m) => ({
          id: String(m.cartoonId || m.id),
          type: "cartoon",
        })),
      );
    }
    if (userObj.continueWatching.tv) {
      mediaItems.push(
        ...userObj.continueWatching.tv.map((t) => ({
          id: String(t.showId || t.id),
          type: "tv",
        })),
      );
    }
    if (userObj.continueWatching.anime) {
      mediaItems.push(
        ...userObj.continueWatching.anime.map((a) => ({
          id: String(a.animeId || a.id),
          type: "anime",
        })),
      );
    }
    if (userObj.continueWatching.webSeries) {
      mediaItems.push(
        ...userObj.continueWatching.webSeries.map((w) => ({
          id: String(w.id),
          type: "web-series",
        })),
      );
    }
  }

  if (mediaItems.length === 0) {
    if (userObj.continueWatching) {
      userObj.continueWatching = await enrichContinueWatchingLists(userObj.continueWatching);
    }
    return userObj;
  }

  const uniqueMedia = Array.from(
    new Set(mediaItems.map((m) => `${m.type}:${m.id}`)),
  ).map((s) => {
    const [type, id] = s.split(":");
    return { type, id };
  });

  const ids = uniqueMedia.map((m) => m.id);
  const cached = await Content.find({ id: { $in: ids } });
  const cachedMap = new Map(
    cached.map((c) => [`${c.type}:${c.id}`, c]),
  );

  const missing = uniqueMedia.filter(
    (m) => !cachedMap.has(`${m.type}:${m.id}`),
  );
  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (m) => {
        try {
          const content = await getOrFetchContentRating(m.id, m.type);
          cachedMap.set(`${m.type}:${m.id}`, content);
        } catch (err) {
          cachedMap.set(`${m.type}:${m.id}`, { isAdult: false, isExplicitAdult: false, ageRating: "G" });
        }
      }),
    );
  }

  const checkAccessDenied = (contentObj) => {
    if (!contentObj) return false;
    
    // Rule 1: Explicit Adult check (minors under 18 blocked)
    const isExplicit = contentObj.isExplicitAdult || ["NC-17", "R18", "X", "18R", "18+"].includes(String(contentObj.ageRating).toUpperCase());
    if (isExplicit && isMinor) return true;

    // Rule 2: General mature filter check (based on safeMode/hideMature)
    if (contentObj.isAdult && (user.safeMode || user.hideMature)) return true;

    return false;
  };

  if (userObj.favorites) {
    userObj.favorites = userObj.favorites.filter(
      (f) => !checkAccessDenied(cachedMap.get(`${f.type}:${f.id}`)),
    );
  }
  if (userObj.watchlist) {
    if (userObj.watchlist.movie) {
      userObj.watchlist.movie = userObj.watchlist.movie.filter(
        (m) => !checkAccessDenied(cachedMap.get(`movie:${m.id}`)),
      );
    }
    if (userObj.watchlist.cartoon) {
      userObj.watchlist.cartoon = userObj.watchlist.cartoon.filter(
        (m) => !checkAccessDenied(cachedMap.get(`cartoon:${m.id}`)),
      );
    }
    if (userObj.watchlist.tv) {
      userObj.watchlist.tv = userObj.watchlist.tv.filter(
        (t) => !checkAccessDenied(cachedMap.get(`tv:${t.id}`)),
      );
    }
    if (userObj.watchlist.anime) {
      userObj.watchlist.anime = userObj.watchlist.anime.filter(
        (a) => !checkAccessDenied(cachedMap.get(`anime:${a.id}`)),
      );
    }
    if (userObj.watchlist.webSeries) {
      userObj.watchlist.webSeries = userObj.watchlist.webSeries.filter(
        (w) => !checkAccessDenied(cachedMap.get(`web-series:${w.id}`)),
      );
    }
  }
  if (userObj.continueWatching) {
    if (userObj.continueWatching.movie) {
      userObj.continueWatching.movie = userObj.continueWatching.movie.filter(
        (m) => !checkAccessDenied(cachedMap.get(`movie:${m.movieId || m.id}`)),
      );
    }
    if (userObj.continueWatching.cartoon) {
      userObj.continueWatching.cartoon =
        userObj.continueWatching.cartoon.filter(
          (m) => !checkAccessDenied(cachedMap.get(`cartoon:${m.cartoonId || m.id}`)),
        );
    }
    if (userObj.continueWatching.tv) {
      userObj.continueWatching.tv = userObj.continueWatching.tv.filter(
        (t) => !checkAccessDenied(cachedMap.get(`tv:${t.showId || t.id}`)),
      );
    }
    if (userObj.continueWatching.anime) {
      userObj.continueWatching.anime = userObj.continueWatching.anime.filter(
        (a) => !checkAccessDenied(cachedMap.get(`anime:${a.animeId || a.id}`)),
      );
    }
    if (userObj.continueWatching.webSeries) {
      userObj.continueWatching.webSeries = userObj.continueWatching.webSeries.filter(
        (w) => !checkAccessDenied(cachedMap.get(`web-series:${w.id}`)),
      );
    }
  }

  if (userObj.continueWatching) {
    userObj.continueWatching = await enrichContinueWatchingLists(userObj.continueWatching);
  }

  return userObj;
};

// Initialize Google OAuth client with the client ID from environment variables
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: "30d",
  });
};

const setCookieToken = (res, token) => {
  const isProduction = process.env.NODE_ENV === "production";
  res.cookie("token", token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });
};

const verifyPhone = verifyCode(async (user, res) => {
  if (user.dob) {
    user.age = calculateAge(user.dob);
    user.isAdult = user.age >= 18;
    if (!user.isAdult) {
      user.safeMode = true;
      user.hideMature = true;
    }
    if (user.isModified()) await user.save();
  }
  const profile = await filterUserMediaLists(user);
  const token = generateToken(user._id);
  setCookieToken(res, token);
  return res.json({ token, user: profile });
});

// @desc    Authenticate user & get token
// @route   POST /api/auth/login
// @access  Public
const login = async (req, res) => {
  const { email, password } = req.body;

  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  // Check if throttling is required (due to >5 failures)
  const shouldThrottle = await shouldRequireCaptcha(req.ip, email);
  if (shouldThrottle) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      await incrementFailedAttempts(req.ip, email, "login");
      return res.status(400).json({ error: "Invalid email or password." });
    }

    if (user.suspended) {
      return res.status(403).json({ error: "Your account has been suspended. Please contact support." });
    }

    // Google-only users might not have a password
    if (!user.password) {
      await incrementFailedAttempts(req.ip, email, "login");
      return res.status(400).json({
        error:
          "Use phone or Google sign-in for this account.",
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      await incrementFailedAttempts(req.ip, email, "login");
      return res.status(400).json({ error: "Invalid email or password." });
    }

    // Success! Clear failed attempts
    await clearFailedAttempts(req.ip, email);

    return res.json({ migrationTicket: migrationTicket(user) });
  } catch (error) {
    console.error("Login Error:", error.message);
    return res.status(500).json({ error: "Server error during login." });
  }
};

// @desc    Google Authentication
// @route   POST /api/auth/google
// @access  Public
const adminLogin = async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password || password.length > 256) {
    return res.status(400).json({ error: "Enter your admin email and password." });
  }
  const normalizedEmail = email.trim().toLowerCase();
  try {
    if (await shouldRequireCaptcha(req.ip, normalizedEmail)) {
      res.set("Retry-After", "900");
      return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
    }
    const user = await User.findOne({ email: normalizedEmail });
    const valid = user?.password && await bcrypt.compare(password, user.password);
    if (!valid || user.suspended || !["admin", "superadmin"].includes(user.role)) {
      await incrementFailedAttempts(req.ip, normalizedEmail, "login");
      return res.status(401).json({ error: "Invalid admin credentials." });
    }
    await clearFailedAttempts(req.ip, normalizedEmail);
    const profile = await filterUserMediaLists(user);
    const token = generateToken(user._id);
    setCookieToken(res, token);
    return res.json({ token, user: profile });
  } catch (error) {
    return res.status(503).json({ error: "Admin sign-in is temporarily unavailable." });
  }
};

const googleLogin = async (req, res) => {
  const { credential } = req.body;

  if (!credential) {
    return res
      .status(400)
      .json({ error: "Google credential token is missing." });
  }

  if (!GOOGLE_CLIENT_ID) {
    return res.status(503).json({ error: "Google sign-in is not configured on the server.", code: "GOOGLE_CONFIG_MISSING" });
  }

  // Throttle request if they failed too many times from this IP
  const shouldThrottle = await shouldRequireCaptcha(req.ip, null);
  if (shouldThrottle) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  try {
    // Verify the Google ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;

    // 1. Find user by googleId
    let user = await User.findOne({ googleId });

    if (!user) {
      // 2. If not found by googleId, check by email
      user = await User.findOne({ email: email.toLowerCase() });

      if (user) {
        // Link googleId to existing email account
        user.googleId = googleId;
        if (!user.avatar) user.avatar = picture || user.avatar;
        await user.save();
      } else {
        // 3. Create a new account if first time user
        user = await User.create({
          name,
          email: email.toLowerCase(),
          googleId,
          avatar:
            picture ||
            `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`,
        });
      }
    }

    if (user.suspended) {
      return res.status(403).json({ error: "Your account has been suspended. Please contact support." });
    }

    // Recalculate age on every Google login
    if (user.dob) {
      const currentAge = calculateAge(user.dob);
      user.age = currentAge;
      user.isAdult = currentAge >= 18;

      if (!user.isAdult) {
        user.safeMode = true;
        user.hideMature = true;
      }
      await user.save();
    }

    // Success! Clear failed attempts
    await clearFailedAttempts(req.ip, email);

    const token = generateToken(user._id);
    setCookieToken(res, token);

    const userResponse = await filterUserMediaLists(user);

    return res.json({
      message: "Authenticated with Google successfully.",
      user: userResponse,
      token,
    });
  } catch (error) {
    console.error("Google Auth Error:", error.message);
    await incrementFailedAttempts(req.ip, null, "google");
    const nextShouldThrottle = await shouldRequireCaptcha(req.ip, null);
    if (nextShouldThrottle) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    return res.status(400).json({
      error: "Google authentication failed.",
    });
  }
};

// @desc    Log user out / clear cookie
// @route   POST /api/auth/logout
// @access  Public
const logout = (req, res) => {
  const isProduction = process.env.NODE_ENV === "production";
  res.clearCookie("token", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  });
  return res.json({ message: "Logged out successfully." });
};

// @desc    Get user profile
// @route   GET /api/auth/profile
// @access  Private
const getProfile = async (req, res) => {
  const userResponse = await filterUserMediaLists(req.user);
  return res.json({ user: userResponse });
};

// @desc    Update user profile & preferences
// @route   PUT /api/auth/profile
// @access  Private
const updateProfile = async (req, res) => {
  const {
    name,
    avatar,
    preferences,
    dob,
    confirmPassword,
    safeMode,
    hideMature,
  } = req.body;

  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    // If changing DOB and user has a password set, require verification
    if (dob && dob !== user.dob && user.password) {
      if (!confirmPassword) {
        return res
          .status(400)
          .json({
            error: "Password confirmation is required to change Date of Birth.",
          });
      }
      const isMatch = await bcrypt.compare(confirmPassword, user.password);
      if (!isMatch) {
        return res
          .status(400)
          .json({ error: "Incorrect password. Verification failed." });
      }
    }

    if (name) user.name = name.trim();
    if (avatar) user.avatar = avatar;
    if (req.body.country) user.country = req.body.country.trim();
    if (preferences) {
      if (preferences.theme) user.preferences.theme = preferences.theme;
      if (preferences.language)
        user.preferences.language = preferences.language;
      if (preferences.audioLanguage !== undefined)
        user.preferences.audioLanguage = preferences.audioLanguage;
      if (preferences.subtitleLanguage !== undefined)
        user.preferences.subtitleLanguage = preferences.subtitleLanguage;
      if (typeof preferences.autoSelectDub === "boolean")
        user.preferences.autoSelectDub = preferences.autoSelectDub;
      if (preferences.volume !== undefined)
        user.preferences.volume = preferences.volume;
      if (preferences.audioMode !== undefined)
        user.preferences.audioMode = preferences.audioMode;
      if (canViewAnime(user) && typeof preferences.showAnime === "boolean")
        user.preferences.showAnime = preferences.showAnime;
    }

    if (dob) {
      user.dob = dob;
      const age = calculateAge(dob);
      user.age = age;
      user.isAdult = age >= 18;

      // Force filters for underage users
      if (!user.isAdult) {
        user.safeMode = true;
        user.hideMature = true;
      }
    }

    if (typeof safeMode === "boolean" || typeof hideMature === "boolean") {
      // Minors cannot change content restriction settings
      if (!user.isAdult) {
        if (
          (typeof safeMode === "boolean" && safeMode === false) ||
          (typeof hideMature === "boolean" && hideMature === false)
        ) {
          return res.status(403).json({
            error: "Content preferences are restricted for users under 18.",
          });
        }
      }
      if (typeof safeMode === "boolean") {
        user.safeMode = user.isAdult ? safeMode : true;
      }
      if (typeof hideMature === "boolean") {
        user.hideMature = user.isAdult ? hideMature : true;
      }
    }

    await user.save();
    clearUserCache(user._id);

    const userResponse = await filterUserMediaLists(user);

    return res.json({
      message: "Profile updated successfully.",
      user: userResponse,
    });
  } catch (error) {
    console.error("Update Profile Error:", error.message);
    return res.status(500).json({ error: "Failed to update profile." });
  }
};

// @desc    Toggle item in Favorites list
// @route   POST /api/auth/favorites/toggle
// @access  Private
const toggleFavorite = async (req, res) => {
  const {
    id,
    type,
    title,
    name,
    poster_path,
    vote_average,
    release_date,
    first_air_date,
  } = req.body;

  if (!id || !type) {
    return res.status(400).json({ error: "Media ID and type are required." });
  }

  try {
    const user = await User.findById(req.user._id);

    const shouldFilter = !user.isAdult || user.safeMode || user.hideMature;
    if (shouldFilter) {
      const contentRating = await getOrFetchContentRating(id, type);
      if (contentRating.isAdult) {
        return res
          .status(403)
          .json({ error: "Access denied. This content is age restricted." });
      }
    }

    const index = user.favorites.findIndex(
      (item) => item.id === String(id) && item.type === type,
    );

    if (index > -1) {
      user.favorites.splice(index, 1);
    } else {
      user.favorites.push({
        id: String(id),
        type,
        title,
        name,
        poster_path,
        vote_average: vote_average || 0,
        release_date,
        first_air_date,
      });
    }

    await user.save();
    clearUserCache(user._id);
    const filteredUser = await filterUserMediaLists(user);
    return res.json({
      message: index > -1 ? "Removed from Favorites" : "Added to Favorites",
      favorites: filteredUser.favorites,
    });
  } catch (error) {
    console.error("Toggle Favorite Error:", error.message);
    return res.status(500).json({ error: "Failed to modify favorites." });
  }
};

// @desc    Toggle item in Watchlist
// @route   POST /api/auth/watchlist/toggle
// @access  Private
const toggleWatchlist = async (req, res) => {
  const {
    id,
    type,
    title,
    name,
    poster_path,
    vote_average,
    release_date,
    first_air_date,
  } = req.body;

  if (!id || !type) {
    return res.status(400).json({ error: "Media ID and type are required." });
  }

  try {
    const user = await User.findById(req.user._id);

    const shouldFilter = !user.isAdult || user.safeMode || user.hideMature;
    if (shouldFilter) {
      const contentRating = await getOrFetchContentRating(id, type);
      if (contentRating.isAdult) {
        return res
          .status(403)
          .json({ error: "Access denied. This content is age restricted." });
      }
    }

    // Ensure structure exists
    if (!user.watchlist)
      user.watchlist = { movie: [], cartoon: [], tv: [], anime: [], webSeries: [] };
    if (!user.watchlist.movie) user.watchlist.movie = [];
    if (!user.watchlist.cartoon) user.watchlist.cartoon = [];
    if (!user.watchlist.tv) user.watchlist.tv = [];
    if (!user.watchlist.anime) user.watchlist.anime = [];
    if (!user.watchlist.webSeries) user.watchlist.webSeries = [];

    const listKey =
      type === "movie"
        ? "movie"
        : type === "cartoon"
          ? "cartoon"
          : type === "tv"
            ? "tv"
            : type === "web-series" || type === "webSeries"
              ? "webSeries"
              : "anime";
    const targetList = user.watchlist[listKey];

    const index = targetList.findIndex((item) => item.id === String(id));

    if (index > -1) {
      targetList.splice(index, 1);
    } else {
      targetList.push({
        id: String(id),
        type: listKey,
        title,
        name,
        poster_path,
        vote_average: vote_average || 0,
        release_date,
        first_air_date,
      });
    }

    user.markModified(`watchlist.${listKey}`);

    await user.save();
    clearUserCache(user._id);
    const filteredUser = await filterUserMediaLists(user);
    return res.json({
      message: index > -1 ? "Removed from Watchlist" : "Added to Watchlist",
      watchlist: filteredUser.watchlist,
    });
  } catch (error) {
    console.error("Toggle Watchlist Error:", error.message);
    return res.status(500).json({ error: "Failed to modify watchlist." });
  }
};

// @desc    Add item to Continue Watching (or update its timestamp)
// @route   POST /api/auth/continue-watching
// @access  Private
const addContinueWatching = async (req, res) => {
  const {
    id,
    type,
    progress,
    duration,
    season,
    episode,
    selectedAudio,
  } = req.body;

  if (!id || !type) {
    return res.status(400).json({ error: "Media ID and type are required." });
  }

  try {
    const user = await User.findById(req.user._id);

    const shouldFilter = !user.isAdult || user.safeMode || user.hideMature;
    if (shouldFilter) {
      const contentRating = await getOrFetchContentRating(id, type);
      if (contentRating.isAdult) {
        return res
          .status(403)
          .json({ error: "Access denied. This content is age restricted." });
      }
    }

    if (!user.continueWatching)
      user.continueWatching = { movie: [], cartoon: [], tv: [], anime: [], webSeries: [] };
    if (!user.continueWatching.movie) user.continueWatching.movie = [];
    if (!user.continueWatching.cartoon) user.continueWatching.cartoon = [];
    if (!user.continueWatching.tv) user.continueWatching.tv = [];
    if (!user.continueWatching.anime) user.continueWatching.anime = [];
    if (!user.continueWatching.webSeries) user.continueWatching.webSeries = [];

    const stringId = String(id);

    if (type === "movie") {
      const targetList = user.continueWatching.movie;
      const filteredList = targetList.filter(
        (item) => (item.id !== stringId && item.movieId !== stringId),
      );
      filteredList.unshift({
        id: stringId,
        progress: Number(progress) || 0,
        duration: Number(duration) || 0,
        selectedAudio: selectedAudio || "",
        timestamp: new Date(),
      });
      user.continueWatching.movie = filteredList.slice(0, 20);
      user.markModified("continueWatching.movie");
    } else if (type === "cartoon") {
      const targetList = user.continueWatching.cartoon;
      const filteredList = targetList.filter(
        (item) => (item.id !== stringId && item.cartoonId !== stringId),
      );
      filteredList.unshift({
        id: stringId,
        season: season !== undefined ? Number(season) : undefined,
        episode: episode !== undefined ? Number(episode) : undefined,
        progress: Number(progress) || 0,
        duration: Number(duration) || 0,
        selectedAudio: selectedAudio || "",
        timestamp: new Date(),
      });
      user.continueWatching.cartoon = filteredList.slice(0, 20);
      user.markModified("continueWatching.cartoon");
    } else if (type === "tv") {
      const targetList = user.continueWatching.tv;
      const filteredList = targetList.filter(
        (item) => (item.id !== stringId && item.showId !== stringId),
      );
      filteredList.unshift({
        id: stringId,
        season: Number(season) || 1,
        episode: Number(episode) || 1,
        progress: Number(progress) || 0,
        duration: Number(duration) || 0,
        selectedAudio: selectedAudio || "",
        timestamp: new Date(),
      });
      user.continueWatching.tv = filteredList.slice(0, 20);
      user.markModified("continueWatching.tv");
    } else if (type === "anime") {
      const targetList = user.continueWatching.anime;
      const filteredList = targetList.filter(
        (item) => (item.id !== stringId && item.animeId !== stringId),
      );
      filteredList.unshift({
        id: stringId,
        season: Number(season) || 1,
        episode: Number(episode) || 1,
        progress: Number(progress) || 0,
        duration: Number(duration) || 0,
        selectedAudio: selectedAudio || "",
        timestamp: new Date(),
      });
      user.continueWatching.anime = filteredList.slice(0, 20);
      user.markModified("continueWatching.anime");
    } else if (type === "web-series" || type === "webSeries") {
      const targetList = user.continueWatching.webSeries || [];
      const filteredList = targetList.filter(
        (item) => (item.id !== stringId),
      );
      filteredList.unshift({
        id: stringId,
        season: Number(season) || 1,
        episode: Number(episode) || 1,
        progress: Number(progress) || 0,
        duration: Number(duration) || 0,
        selectedAudio: selectedAudio || "",
        timestamp: new Date(),
      });
      user.continueWatching.webSeries = filteredList.slice(0, 20);
      user.markModified("continueWatching.webSeries");
    }

    await user.save();
    clearUserCache(user._id);
    const filteredUser = await filterUserMediaLists(user);
    return res.json({
      message: "Updated Continue Watching",
      continueWatching: filteredUser.continueWatching,
    });
  } catch (error) {
    console.error("Continue Watching Error:", error.message);
    return res
      .status(500)
      .json({ error: "Failed to update Continue Watching list." });
  }
};

// @desc    Remove item from Continue Watching
// @route   POST /api/auth/continue-watching/remove
// @access  Private
const removeContinueWatching = async (req, res) => {
  const { id, type } = req.body;

  if (!id || !type) {
    return res.status(400).json({ error: "Media ID and type are required." });
  }

  try {
    const user = await User.findById(req.user._id);

    if (!user.continueWatching) {
      user.continueWatching = { movie: [], cartoon: [], tv: [], anime: [], webSeries: [] };
    }
    if (!user.continueWatching.movie) user.continueWatching.movie = [];
    if (!user.continueWatching.cartoon) user.continueWatching.cartoon = [];
    if (!user.continueWatching.tv) user.continueWatching.tv = [];
    if (!user.continueWatching.anime) user.continueWatching.anime = [];
    if (!user.continueWatching.webSeries) user.continueWatching.webSeries = [];

    const stringId = String(id);
    const continueKey =
      type === "movie"
        ? "movie"
        : type === "cartoon"
          ? "cartoon"
          : type === "tv"
            ? "tv"
            : type === "web-series" || type === "webSeries"
              ? "webSeries"
              : "anime";
    const targetList = user.continueWatching[continueKey] || [];

    if (type === "movie") {
      user.continueWatching.movie = targetList.filter(
        (item) => item.id !== stringId && item.movieId !== stringId,
      );
      user.markModified("continueWatching.movie");
    } else if (type === "cartoon") {
      user.continueWatching.cartoon = targetList.filter(
        (item) => item.id !== stringId && item.cartoonId !== stringId,
      );
      user.markModified("continueWatching.cartoon");
    } else if (type === "tv") {
      user.continueWatching.tv = targetList.filter(
        (item) => item.id !== stringId && item.showId !== stringId,
      );
      user.markModified("continueWatching.tv");
    } else if (type === "anime") {
      user.continueWatching.anime = targetList.filter(
        (item) => item.id !== stringId && item.animeId !== stringId,
      );
      user.markModified("continueWatching.anime");
    } else if (type === "web-series" || type === "webSeries") {
      user.continueWatching.webSeries = targetList.filter(
        (item) => item.id !== stringId,
      );
      user.markModified("continueWatching.webSeries");
    }

    await user.save();
    clearUserCache(user._id);
    const filteredUser = await filterUserMediaLists(user);
    return res.json({
      message: "Removed from Continue Watching",
      continueWatching: filteredUser.continueWatching,
    });
  } catch (error) {
    console.error("Remove Continue Watching Error:", error.message);
    return res
      .status(500)
      .json({ error: "Failed to remove item from Continue Watching list." });
  }
};

const sendResetEmail = (email, link) => sendEmail({
  to: email,
  subject: "Reset your MoviGenix password",
  text: `Use this link within 15 minutes to choose a new MoviGenix password:\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
});

// @desc    Request forgot password reset link
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = async (req, res) => {
  const email = req.body?.email;
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }

  try {
    if (!isEmailConfigured()) {
      return res.status(503).json({ error: "Password recovery email is not configured yet." });
    }
    const link = new URL("/forgot-password", process.env.FRONTEND_URL);
    const token = crypto.randomBytes(32).toString("hex");
    link.hash = new URLSearchParams({ token }).toString();
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const now = Date.now();
    const lifetime = 15 * 60_000;
    const user = await User.findOneAndUpdate({
      email: email.trim().toLowerCase(),
      password: { $type: "string" },
      $or: [
        { resetExpiresAt: null },
        { resetExpiresAt: { $lte: new Date(now + lifetime - 60_000) } },
      ],
    }, { $set: { resetTokenHash: hash, resetExpiresAt: new Date(now + lifetime) } }).select("email");
    if (user) {
      try {
        await sendResetEmail(user.email, link.href);
      } catch {
        await User.updateOne({ _id: user._id, resetTokenHash: hash }, {
          $unset: { resetTokenHash: 1, resetExpiresAt: 1 },
        });
        console.error("Password reset email delivery failed.");
      }
    }
    return res.json({ message: "If this email has a password account, you’ll receive a reset link shortly." });
  } catch {
    return res.status(503).json({ error: "Password recovery is temporarily unavailable." });
  }
};

const resetPassword = async (req, res) => {
  const { token, password } = req.body || {};
  const invalid = "This reset link is invalid or has expired. Request a new link.";
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ error: invalid });
  }
  if (typeof password !== "string" || password.length < 6 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "Use at least 6 characters and at most 72 bytes for your password." });
  }
  try {
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.exists({ resetTokenHash: hash, resetExpiresAt: { $gt: new Date() } });
    if (!user) return res.status(400).json({ error: invalid });
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await User.updateOne({
      _id: user._id, resetTokenHash: hash, resetExpiresAt: { $gt: new Date() },
    }, {
      $set: { password: hashedPassword },
      $unset: { resetTokenHash: 1, resetExpiresAt: 1 },
    });
    if (!result.modifiedCount) return res.status(400).json({ error: invalid });
    clearUserCache(user._id);
    return res.json({ message: "Password updated. You can now sign in with your new password." });
  } catch {
    return res.status(503).json({ error: "Unable to reset your password. Try again." });
  }
};

/**
 * Toggle a "Notify Me" subscription for upcoming content.
 * POST /api/auth/notify-me
 * Body: { contentId, contentType, title, releaseDate }
 */
const toggleNotifyMe = async (req, res) => {
  try {
    const userId = req.user._id;
    const { contentId, contentType, title, releaseDate } = req.body;

    if (!contentId || !contentType) {
      return res.status(400).json({ error: "contentId and contentType are required" });
    }

    const existing = await Notification.findOne({ userId, contentId });

    if (existing) {
      // Already subscribed — remove (toggle off)
      await Notification.deleteOne({ userId, contentId });
      return res.json({ subscribed: false, message: "Notification removed" });
    } else {
      // Subscribe
      await Notification.create({
        userId,
        contentId: String(contentId),
        contentType,
        title: title || "",
        releaseDate: releaseDate || "",
        notified: false,
      });
      return res.json({ subscribed: true, message: "Notification added" });
    }
  } catch (error) {
    console.error("Toggle Notify Me Error:", error.message);
    return res.status(500).json({ error: "Server error" });
  }
};

/**
 * Get all notify-me subscriptions for the current user.
 * GET /api/auth/notify-me
 */
const getNotifyMeList = async (req, res) => {
  try {
    const userId = req.user._id;
    const notifications = await Notification.find({ userId }).select("contentId contentType title releaseDate notified");
    return res.json({ notifications });
  } catch (error) {
    console.error("Get Notify Me List Error:", error.message);
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = {
  adminLogin,
  requestCode,
  verifyPhone,
  login,
  googleLogin,
  logout,
  getProfile,
  updateProfile,
  toggleFavorite,
  toggleWatchlist,
  addContinueWatching,
  removeContinueWatching,
  forgotPassword,
  resetPassword,
  toggleNotifyMe,
  getNotifyMeList,
};
