import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import Loader from "../../components/Loader";
import "./Admin.scss";

export default function AdminLogin() {
  const { adminLogin, isAdmin, loading } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const redirect = new URLSearchParams(location.search).get("redirect");
  const destination = redirect?.startsWith("/admin/") && !redirect.startsWith("/admin/login") ? redirect : "/admin";
  if (loading) return <Loader />;
  if (isAdmin) return <Navigate to={destination} replace />;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await adminLogin(form.get("email"), form.get("password"));
    } catch (err) {
      setError(err.response?.data?.error || "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-container min-h-screen grid place-items-center p-6">
      <form onSubmit={submit} className="glass-panel w-full max-w-md p-8 space-y-6">
        <Link to="/" aria-label="MoviGenix home"><img src="/assets/movigenix-m-logo.png" alt="MoviGenix" className="h-10" /></Link>
        <div><h1 className="text-2xl font-semibold">Admin sign in</h1><p className="mt-2 text-sm text-slate-400">Manage users, content and advertising.</p></div>
        <label className="block text-sm">Email<input name="email" type="email" autoComplete="username" required disabled={busy} className="mt-2 w-full rounded-lg border border-white/15 bg-slate-900 p-3" /></label>
        <label className="block text-sm">Password<input name="password" type="password" autoComplete="current-password" required disabled={busy} className="mt-2 w-full rounded-lg border border-white/15 bg-slate-900 p-3" /></label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button disabled={busy} className="glow-btn w-full rounded-lg py-3 font-semibold">{busy ? "Signing in…" : "Sign in"}</button>
        <Link to="/forgot-password" className="block text-sm text-blue-300">Forgot password?</Link>
      </form>
    </div>
  );
}
