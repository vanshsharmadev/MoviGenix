
import React, { useEffect, useState, useRef } from "react";
import { useFeatures } from "../context/FeatureContext";
import OtpInput from "../components/OtpInput";
import "./LoginPage.css";
import { Link } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { useAuth } from "../context/AuthContext";
import {
  authClient,
  getPopularMovies,
  loginUser,
} from "../services/api";

import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";

const regionNames = new Intl.DisplayNames(["en"], {
  type: "region",
});

const countries = getCountries().sort((a, b) =>
  regionNames.of(a).localeCompare(regionNames.of(b))
);

function countryFlag(region) {
  return String.fromCodePoint(
    ...Array.from(
      region,
      (letter) => 0x1f1e6 + letter.charCodeAt(0) - 65
    )
  );
}

const field =
  "mt-1 w-full rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-white";

const LoginPage = () => {
  const { verifyPhone, googleLogin } = useAuth();

  const { enabled } = useFeatures();
  const [legacy, setLegacy] = useState(false);
  const [ticket, setTicket] = useState("");

  const [country, setCountry] = useState(() => {
    const saved = localStorage.getItem(
      "movigenix_phone_country"
    );

    return countries.includes(saved) ? saved : "IN";
  });

  const [phone, setPhone] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [posters, setPosters] = useState([]);

  const waiting = Math.max(
    0,
    Math.ceil((resendAt - now) / 1000)
  );

  // OTP resend countdown
  useEffect(() => {
    if (!resendAt) return;

    const timer = setInterval(() => {
      setNow(Date.now());

      if (Date.now() >= resendAt) {
        setResendAt(0);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [resendAt]);

  // Fetch background movie posters
  useEffect(() => {
    const fetchBackgroundPosters = async () => {
      try {
        const movies = await getPopularMovies();

        if (movies && movies.length > 0) {
          const posterPaths = movies
            .slice(0, 18)
            .map((m) => m.poster_path)
            .filter(Boolean);

          setPosters(posterPaths);
        }
      } catch (err) {
        console.error(
          "Failed to fetch backdrop posters:",
          err
        );
      }
    };

    fetchBackgroundPosters();
  }, []);

  const parsedPhone = parsePhoneNumberFromString(phone, {
    defaultCountry: country,
    extract: false,
  });

  const details = {
    phone: parsedPhone?.number,
    ...(ticket && { ticket }),
  };

  // Send SMS verification code
  async function sendCode() {
    if (!parsedPhone?.isPossible()) {
      throw new Error(
        "Enter a valid mobile number for the selected country."
      );
    }

    const { data } = await authClient.post(
      "/phone/request",
      details
    );

    setChallengeId(data.challengeId);
    setCode("");
    setNow(Date.now());
    setResendAt(data.retryAt || Date.now() + 60000);
    setNotice("Verification code sent. Check your messages.");
  }

  // Handle asynchronous authentication actions
  async function run(action) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      await action();
    } catch (err) {
      const retryAt = err.response?.data?.retryAt;

      if (
        err.response?.status === 429 &&
        Number.isFinite(retryAt)
      ) {
        setNow(Date.now());
        setResendAt(retryAt);

        const time = new Date(retryAt).toLocaleTimeString(
          [],
          {
            hour: "numeric",
            minute: "2-digit",
          }
        );

        setError(
          err.response?.data?.error || `Please retry after ${time}.`
        );

        return;
      }

      setError(
        err.response?.data?.error ||
          err.message ||
          "Please try again."
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  // Handle form submission
  function submit(event) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    run(async () => {
      if (legacy) {
        const data = await loginUser({
          email: form.get("email").trim(),
          password: form.get("password"),
        });

        setTicket(data.migrationTicket);
        setLegacy(false);
      } else if (!challengeId) {
        await sendCode();
      } else {
        await verifyPhone({
          ...details,
          challengeId,
          code,
        });
      }
    });
  }

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-black overflow-hidden font-[Inter]">
      {/* Dynamic Background Poster Collage */}
      <div className="absolute inset-0 grid grid-cols-3 sm:grid-cols-6 gap-2 p-2 opacity-15 scale-105 pointer-events-none select-none blur-[2px]">
        {posters.map((path, index) => (
          <div
            key={index}
            className="aspect-[2/3] rounded-lg overflow-hidden bg-zinc-900/40"
          >
            <img
              src={`https://image.tmdb.org/t/p/w300${path}`}
              alt=""
              width={150}
              height={225}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          </div>
        ))}
      </div>

      {/* Cinematic Gradient Overlays */}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/60 pointer-events-none" />

      <div className="absolute inset-0 bg-radial-gradient from-transparent to-black pointer-events-none" />

      {/* Floating Blobs */}
      <div className="absolute top-1/4 left-1/4 w-72 h-72 rounded-full bg-blue-600/10 blur-[100px] pointer-events-none" />

      <div className="absolute bottom-1/4 right-1/4 w-72 h-72 rounded-full bg-pink-600/10 blur-[100px] pointer-events-none" />

      {/* Glassmorphism Auth Card */}
      <div className={`relative z-10 w-full max-w-md mx-4 p-8 sm:p-10 rounded-2xl bg-zinc-950/60 border border-white/10 backdrop-blur-xl shadow-2xl transition-all duration-300 ${!enabled("phoneLogin") ? "login-card-refined" : challengeId ? "otp-card" : ""}`}>
        <div className={challengeId && enabled("phoneLogin") ? "otp-brand" : "mb-6 flex justify-center"}>
          {challengeId && enabled("phoneLogin") && <div className="otp-brand-dots" aria-hidden="true">
            {Array.from({ length: 72 }, (_, index) => {
              const angle = (index % 24) * 15;
              const radius = 36 + Math.floor(index / 24) * 8;
              return <span key={index} style={{
                left: `${50 + radius * Math.cos(angle * Math.PI / 180)}%`,
                top: `${50 + radius * Math.sin(angle * Math.PI / 180)}%`,
                backgroundColor: `hsl(${205 + angle * 0.65} 85% 68%)`,
                opacity: 0.5 + Math.floor(index / 24) * 0.2,
              }} />;
            })}
          </div>}
          <img src="/assets/movigenix-m-logo.png" alt="MoviGenix" className="otp-brand-logo" width="60" height="60" />
        </div>
        {/* Heading */}
        <h1 className="mb-3 text-2xl font-bold text-white">
          {!enabled("phoneLogin")
            ? "Welcome to MoviGenix"
            : legacy
            ? "Link your existing account"
            : ticket
            ? "Verify your phone number"
            : "Continue with your phone"}
        </h1>

        {/* Description */}
        <p className="mb-5 text-sm text-zinc-400">
          {!enabled("phoneLogin")
            ? (enabled("googleLogin") ? "Sign in securely with your Google account." : "Sign-in is temporarily unavailable. Please check back soon.")
            : legacy
            ? "Sign in once with your old password to keep your watchlist and history."
            : challengeId
            ? `Enter the six-digit code sent to ${parsedPhone?.formatInternational()}. If the code has expired, request a new one.`
            : ticket
            ? "Link a mobile number for future sign-ins."
            : "Sign in or create an account with an SMS code."}
        </p>

        {/* Authentication Form */}
        {enabled("phoneLogin") ? <form
          onSubmit={submit}
          className="space-y-4 text-sm text-white"
        >
          {legacy ? (
            <>
              {/* Email Input */}
              <label className="block">
                Email

                <input
                  className={field}
                  type="email"
                  name="email"
                  required
                  autoComplete="username"
                />
              </label>

              {/* Password Input */}
              <label className="block">
                Password

                <input
                  className={field}
                  type="password"
                  name="password"
                  required
                  autoComplete="current-password"
                />
              </label>

              <Link
                className="inline-block underline"
                to="/forgot-password"
              >
                Forgot password?
              </Link>
            </>
          ) : challengeId ? (
            <OtpInput key={challengeId} value={code} onChange={setCode} disabled={busy} />
          ) : (
            /* Mobile Number Input */
            <div>
              <label
                htmlFor="mobile-number"
                className="block"
              >
                Mobile number
              </label>

              <div className="mt-1 flex items-center rounded-xl border border-white/15 bg-zinc-900 focus-within:border-blue-500">
                {/* Country Selector */}
                <div className="relative shrink-0 border-r border-white/15 px-3 py-3">
                  <span aria-hidden="true">
                    {countryFlag(country)} +
                    {getCountryCallingCode(country)} ▾
                  </span>

                  <select
                    aria-label="Country or region"
                    className="absolute inset-0 w-full cursor-pointer opacity-0"
                    value={country}
                    disabled={busy}
                    onChange={(e) => {
                      setCountry(e.target.value);

                      localStorage.setItem(
                        "movigenix_phone_country",
                        e.target.value
                      );

                      setError("");
                    }}
                  >
                    {countries.map((region) => (
                      <option
                        key={region}
                        value={region}
                        className="bg-zinc-900 text-white"
                      >
                        {regionNames.of(region)} (+
                        {getCountryCallingCode(region)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Phone Input */}
                <input
                  id="mobile-number"
                  className="min-w-0 flex-1 bg-transparent px-3 py-3 outline-none"
                  type="tel"
                  autoComplete="tel-national"
                  required
                  disabled={busy}
                  placeholder="Enter mobile number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
          )}

          {notice && <p role="status" className="text-emerald-400">{notice}</p>}
          {/* Error Message */}
          {error && (
            <p role="alert" className="text-red-400">
              {error}
            </p>
          )}

          {/* Submit Button */}
          <button
            disabled={
              busy || (!legacy && !!challengeId && code.length !== 6) ||
              (!legacy && !challengeId && waiting > 0)
            }
            className="gradient-btn w-full rounded-xl py-3 font-semibold disabled:opacity-50"
          >
            {busy
              ? "Please wait…"
              : legacy
              ? "Continue"
              : challengeId
              ? "Verify code"
              : waiting
              ? `Retry in ${waiting}s`
              : "Send SMS code"}
          </button>
        </form> : null}

        {/* Resend OTP & Change Number */}
        {challengeId && enabled("phoneLogin") && (
          <div className="otp-actions mt-4 flex justify-between text-sm text-white">
            <button
              disabled={busy || waiting > 0}
              onClick={() => run(sendCode)}
            >
              {waiting
                ? `Resend in ${waiting}s`
                : "Resend code"}
            </button>

            <button
              disabled={busy}
              onClick={() => {
                setChallengeId("");
                setCode("");
                setError("");
              }}
            >
              Change number
            </button>
          </div>
        )}

        {((!ticket && !challengeId) || !enabled("phoneLogin")) && (
          <>
            {/* Legacy Account Login */}
            <button
              disabled={busy}
              className={`my-5 block w-full text-sm text-zinc-300 underline ${!enabled("phoneLogin") ? "hidden" : ""}`}
              onClick={() => {
                setLegacy(!legacy);
                setError("");
              }}
            >
              {legacy
                ? "Use phone sign-in"
                : "Already have an email/password account? Link it first"}
            </button>

            {/* Updated Google Sign-In Button */}
            <div className="mt-4 flex w-full items-center justify-center">
              {enabled("googleLogin") && <GoogleLogin
                theme="outline"
                size="large"
                shape="rectangular"
                text="signin_with"
                logo_alignment="left"
                width="359"
                onSuccess={({ credential }) =>
                  run(async () => {
                    await googleLogin(credential);
                  })
                }
                onError={() =>
                  setError(
                    "Google Sign-In failed. Try again."
                  )
                }
              />}
            </div>
          </>
        )}

        {!enabled("phoneLogin") && <>
          {error && <p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}
          <div className="login-method-status" role="status">
            <span className="login-method-icon"><i aria-hidden="true" className="ri-smartphone-line" /></span>
            <div><span className="login-method-title">Phone sign-in</span><span className="login-method-description">Currently unavailable</span></div>
            <span className="login-status-dot" aria-hidden="true" />
          </div>
          <p className="login-security-note"><i aria-hidden="true" className="ri-lock-2-line" /> Secure sign-in. Your watchlist, all in one place.</p>
        </>}

        {/* Restart Account Linking */}
        {ticket && enabled("phoneLogin") && (
          <button
            disabled={busy}
            className="mt-4 text-sm text-zinc-400 underline"
            onClick={() => {
              setTicket("");
              setLegacy(true);
              setChallengeId("");
              setCode("");
              setError("");
            }}
          >
            Restart account linking
          </button>
        )}
      </div>
    </div>
  );
};

export default LoginPage;
