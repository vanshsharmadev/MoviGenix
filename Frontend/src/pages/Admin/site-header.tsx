import { useState } from "react";
import { Link } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SidebarTrigger } from "@/components/ui/sidebar";
import AdminSettings from "./AdminSettings";

type Section = { name: string; path: string; icon: string };
type Props = {
  currentPage: Section;
  timeFilter: string;
  setTimeFilter: (value: string) => void;
};

export default function SiteHeader({ currentPage, timeFilter, setTimeFilter }: Props) {
  const [open, setOpen] = useState(false);
  return <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-zinc-950 px-4 py-3 text-white md:px-10">
    <div className="flex min-w-0 items-center gap-2"><SidebarTrigger aria-label="Toggle admin sidebar" />
    <nav aria-label="Breadcrumb" className="workspace-crumbs">
      <Link to="/admin" aria-label="Admin overview"><img src="/assets/movigenix-m-logo.png" width="24" height="24" alt="" /><span>Workspace</span></Link>
      <i className="ri-arrow-right-s-line" aria-hidden="true" />
      <span aria-current="page">{currentPage.name}</span>
    </nav></div>
    <div className="flex items-center gap-2">
      {currentPage.path === "/admin/analytics" && <select aria-label="Analytics period" value={timeFilter}
        onChange={event => setTimeFilter(event.target.value)} className="rounded-lg bg-zinc-800 p-2 text-sm">
        <option value="today">Today</option><option value="week">Weekly</option>
        <option value="month">Monthly</option><option value="year">Yearly</option>
      </select>}
      <Link to="/" className="admin-site-link" aria-label="View website"><span>View website</span><i aria-hidden="true" className="ri-external-link-line" /></Link>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <button aria-label="Open workspace settings" title="Workspace settings"
            className="grid size-11 place-items-center rounded-xl border border-white/15 bg-zinc-900 hover:bg-zinc-800">
            <i aria-hidden="true" className="ri-settings-4-line text-xl" />
          </button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-y-auto border-zinc-700 bg-zinc-950 text-white sm:max-w-3xl">
          <DialogTitle>Workspace settings</DialogTitle>
          <DialogDescription className="text-zinc-400">Manage platform settings and administrative tools.</DialogDescription>
          <section aria-label="Platform settings" className="border-t border-white/10 pt-4"><AdminSettings compact /></section>
        </DialogContent>
      </Dialog>
    </div>
  </header>;
}
