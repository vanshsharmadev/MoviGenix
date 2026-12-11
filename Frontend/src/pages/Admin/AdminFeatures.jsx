import { useState } from "react";
import { adminClient } from "../../services/api";
import { useFeatures } from "../../context/FeatureContext";
export default function AdminFeatures() {
  const {features,setFeatures,refresh,error:loadError}=useFeatures();
  const [query,setQuery]=useState("");
  const [pending,setPending]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  async function toggle(feature) {
    if(pending) return;
    setPending(feature.key);setError("");setNotice("");
    try {
      const {data}=await adminClient.patch(`/features/${feature.key}`,{enabled:!feature.enabled});
      setFeatures(data.features);
      setNotice(`${feature.name} ${feature.enabled ? "disabled" : "enabled"}.`);
    } catch(err) {setError(err.response?.data?.error || "Could not save this change. Try again.");}
    finally {setPending("");}
  }
  const filtered=(features||[]).filter(f=>`${f.name} ${f.category} ${f.description}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="max-w-6xl space-y-6 text-white">
    <div className="glass-panel p-6 sm:p-8">
      <p className="text-xs uppercase tracking-widest text-blue-400 mb-3">Website controls</p>
      <h2 className="text-2xl font-semibold">Manage your features</h2>
      <p className="mt-2 text-sm text-gray-400 max-w-2xl">Enable or pause website features. Changes save automatically and apply to new requests immediately. Open pages refresh availability within 30 seconds.</p>
      <div className="flex flex-wrap gap-3 mt-5 text-sm"><span className="rounded-full bg-emerald-500/10 px-4 py-2 text-emerald-300">{features?.filter(f=>f.enabled).length || 0} enabled</span><span className="rounded-full bg-white/5 px-4 py-2 text-gray-300">{features?.filter(f=>!f.enabled).length || 0} disabled</span></div>
    </div>
    <label className="block"><span className="sr-only">Search features</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search features…" className="w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 outline-none focus:border-blue-400" /></label>
    {(error||loadError)&&<div role="alert" className="text-red-300">{error||loadError} <button onClick={refresh} className="underline">Retry</button></div>}
    {notice&&<p role="status" className="text-emerald-300">{notice}</p>}
    {!features&&!loadError&&<p role="status">Loading features…</p>}
    {[...new Set(filtered.map(f=>f.category))].map(category=><section key={category}><h3 className="mb-3 text-sm font-semibold text-gray-400">{category}</h3><div className="grid gap-3 lg:grid-cols-2">{filtered.filter(f=>f.category===category).map(f=><article key={f.key} className="glass-panel p-5 flex gap-5 items-start justify-between"><div><h4 className="font-semibold">{f.name}</h4><p className="mt-2 text-sm text-gray-400 leading-relaxed">{f.description}</p><p className={`mt-3 text-xs ${f.enabled ? "text-emerald-400":"text-gray-500"}`}>{pending===f.key ? "Saving…" : f.enabled ? "Enabled" : "Disabled"}</p></div><button role="switch" aria-checked={f.enabled} aria-label={f.name} disabled={!!pending} onClick={()=>toggle(f)} className={`shrink-0 relative w-12 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 disabled:opacity-50 ${f.enabled ? "bg-blue-500":"bg-zinc-700"}`}><span className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white transition-transform ${f.enabled ? "translate-x-5":""}`} /></button></article>)}</div></section>)}
    {features&&!filtered.length&&<p className="text-gray-400">No features match your search.</p>}
    <p className="text-xs text-gray-500">Admin access and security checks always remain active. Disabling a feature does not delete saved user data.</p>
  </div>;
}
