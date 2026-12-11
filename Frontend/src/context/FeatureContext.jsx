import { createContext, useContext, useEffect, useState, useCallback } from "react";
import axios from "axios";
const Context = createContext(null);
export function FeatureProvider({children}) {
  const [features,setFeatures] = useState(null);
  const [error,setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const {data}=await axios.get(`${import.meta.env.VITE_BACKEND_URL || "http://localhost:3000"}/api/features`);
      setFeatures(data.features); setError("");
    } catch { setError("Feature availability could not be refreshed."); }
  },[]);
  useEffect(()=>{ refresh(); const timer=setInterval(refresh,30000); window.addEventListener("focus",refresh); return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);}; },[refresh]);
  const enabled=key=>features?.find(item=>item.key===key)?.enabled !== false;
  return <Context.Provider value={{features, enabled, refresh, setFeatures, error}}>{children}</Context.Provider>;
}
export const useFeatures=()=>useContext(Context);
