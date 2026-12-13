export const backendOrigin = (import.meta.env.VITE_BACKEND_URL ||
  (import.meta.env.DEV ? "http://localhost:3000" :
    window.location.hostname === "movigenix.vercel.app" ? "https://movie-recommendation-system-7i1m.onrender.com" : window.location.origin)
).replace(/\/+$/, "");
