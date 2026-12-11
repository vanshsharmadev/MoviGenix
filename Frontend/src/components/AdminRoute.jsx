import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Loader from "./Loader";

/**
 * Route protector for pages that require Administrator access
 */
const AdminRoute = ({ children }) => {
  const location = useLocation();
  const { isAdmin, isAuthenticated, loading } = useAuth();

  if (loading) {
    return <Loader />;
  }

  if (!isAuthenticated) {
    return <Navigate to={"/admin/login?" + new URLSearchParams({ redirect: location.pathname + location.search })} replace />;
  }

  // Redirect to home if not logged in or role is not admin
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return children ? children : <Outlet />;
};

export default AdminRoute;
export { AdminRoute };
