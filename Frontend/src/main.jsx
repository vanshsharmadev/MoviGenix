import React, { Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "remixicon/fonts/remixicon.css";
import { BrowserRouter } from "react-router-dom";
import OfflineScreen from "./components/OfflineScreen";
import { FeatureProvider } from "./context/FeatureContext";
import Loader from "./components/Loader";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { AuthProvider } from "./context/AuthContext";
import { HelmetProvider } from "react-helmet-async";

const App = React.lazy(() => import("./App.jsx"));
const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
  "564481619196-4c6hbu1lcfei2lc3vs9d3ho9rkfqeehr.apps.googleusercontent.com";

createRoot(document.getElementById("root")).render(
  <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
    <OfflineScreen />
    <BrowserRouter>
      <HelmetProvider>
        <AuthProvider>
          <Suspense fallback={<Loader />}>
            <FeatureProvider><App /></FeatureProvider>
          </Suspense>
        </AuthProvider>
      </HelmetProvider>
    </BrowserRouter>
  </GoogleOAuthProvider>
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/offline-sw.js").catch(error => {
    console.warn("Offline navigation unavailable", error);
  });
}
