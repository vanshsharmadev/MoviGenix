import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Loader from "./Loader";

/**
 * Route protector for pages that require authentication (e.g. Profile, Lists)
 */
export const ProtectedRoute = ({ children }) => {
  const location = useLocation();
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <Loader />;
  }

  if (!isAuthenticated) {
    return <Navigate to={location.pathname.startsWith("/watch-party") ? "/login?" + new URLSearchParams({redirect:location.pathname+location.search}) : "/login"} replace />;
  }

  return children ? children : <Outlet />;
};

/**
 * Route protector for pages that should only be accessible by unauthenticated users (e.g. Login, Signup)
 */
export const GuestRoute = ({ children }) => {
  const location = useLocation();
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <Loader />;
  }

  if (isAuthenticated) {
    const redirect = new URLSearchParams(location.search).get("redirect");
    let destination = "/";
    if (redirect?.startsWith("/") && !redirect.startsWith("//") && URL.canParse(redirect, window.location.origin)) {
      const target = new URL(redirect, window.location.origin);
      const authPage = /^\/(login|signup|forgot-password)\/?$/i.test(target.pathname);
      if (target.origin === window.location.origin && !target.pathname.startsWith("//") && !authPage) {
        destination = target.pathname + target.search + target.hash;
      }
    }
    return <Navigate to={destination} replace />;
  }

  return children ? children : <Outlet />;
};
