import React, { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import "./Admin.scss";
import SiteHeader from "./site-header";

import { DropdownMenu as Menu } from "radix-ui";
import { SidebarFooter, SidebarGroupLabel, SidebarProvider, Sidebar, SidebarHeader, SidebarContent, SidebarMenu, SidebarMenuItem, SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";

function SidebarPopup({ label, icon, title, subtitle, children }) {
  const { isMobile } = useSidebar();
  return <Menu.Root>
    <Menu.Trigger asChild>
      <SidebarMenuButton size="lg" aria-label={label} tooltip={label}>
        {icon}
        <span className="grid min-w-0 text-left leading-tight">
          <strong className="truncate text-sm">{title}</strong>
          <small className="truncate text-xs text-zinc-400">{subtitle}</small>
        </span>
        <i aria-hidden="true" className="ri-expand-up-down-line ml-auto" />
      </SidebarMenuButton>
    </Menu.Trigger>
    <Menu.Portal><Menu.Content className="admin-sidebar-popup" side={isMobile ? "bottom" : "right"}
      align="start" sideOffset={8} collisionPadding={8}>
      <Menu.Label>{label}</Menu.Label>{children}
    </Menu.Content></Menu.Portal>
  </Menu.Root>;
}

function AdminSidebar({ items, currentPath }) {
  const { user, logout } = useAuth();
  const { setOpenMobile, state, isMobile, setOpen } = useSidebar();
  const compact = !isMobile && state === "collapsed";
  const closeMobile = () => setOpenMobile(false);
  const displayName = user?.name || "Administrator";
  const analyticsPaths = ["/admin/users", "/admin/analytics", "/admin/content", "/admin/watch"];
  const analytics = items.filter(item => analyticsPaths.includes(item.path));
  const [expanded, setExpanded] = useState(true);
  const renderLink = item => (
    <SidebarMenuItem key={item.path}>
      <SidebarMenuButton asChild isActive={item.path === currentPath} tooltip={item.name}>
        <NavLink end to={item.path} aria-label={item.name} onClick={closeMobile}>
          <i aria-hidden="true" className={item.icon} /><span>{item.name}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
  return <Sidebar collapsible="icon">
    <SidebarHeader>
      <SidebarPopup label="Workspace" title="MoviGenix" subtitle="Administration"
        icon={<img className="size-8 shrink-0 rounded-lg bg-zinc-800 p-1" src="/assets/movigenix-m-logo.png" alt="" />}>
        <Menu.Item asChild><Link to="/admin" onClick={closeMobile}>Admin dashboard</Link></Menu.Item>
        <Menu.Item asChild><Link to="/" onClick={closeMobile}>View website</Link></Menu.Item>
      </SidebarPopup>
    </SidebarHeader>
    <SidebarContent className="px-2 py-3">
      <nav aria-label="Admin navigation">
        <SidebarGroupLabel>Platform</SidebarGroupLabel>
        <SidebarMenu>
          {renderLink(items.find(item => item.path === "/admin"))}
          <SidebarMenuItem>
            <SidebarMenuButton aria-label="Analytics" tooltip="Analytics" aria-expanded={expanded && !compact}
              onClick={() => { if (compact) setOpen(true); setExpanded(compact || !expanded); }}>
              <i aria-hidden="true" className="ri-bar-chart-line" /><span>Analytics</span>
              <i aria-hidden="true" className={expanded ? "ri-arrow-down-s-line ml-auto" : "ri-arrow-right-s-line ml-auto"} />
            </SidebarMenuButton>
            {expanded && !compact && <SidebarMenu className="ml-4 border-l border-white/10 pl-2">{analytics.map(renderLink)}</SidebarMenu>}
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarGroupLabel className="mt-5">Management</SidebarGroupLabel>
        <SidebarMenu>{items.filter(item => item.path !== "/admin" && !analyticsPaths.includes(item.path)).map(renderLink)}</SidebarMenu>
      </nav>
    </SidebarContent>
    <SidebarFooter>
      <SidebarPopup label="Account" title={displayName} subtitle={user?.email || "Administrator"}
        icon={user?.avatar ? <img className="size-8 shrink-0 rounded-full object-cover" src={user.avatar} alt="" /> :
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-700">{displayName[0]}</span>}>
        <Menu.Item asChild><Link to="/profile" onClick={closeMobile}>My profile</Link></Menu.Item>
        <Menu.Item asChild><Link to="/admin/settings" onClick={closeMobile}>Settings &amp; tools</Link></Menu.Item>
        <Menu.Separator /><Menu.Item onSelect={() => { closeMobile(); logout(); }}>Log out</Menu.Item>
      </SidebarPopup>
    </SidebarFooter>
  </Sidebar>;
}

const AdminLayout = () => {
  const { user } = useAuth();
  const location = useLocation();
  const [timeFilter, setTimeFilter] = useState("month"); // today, week, month, year

  const menuItems = [
    { name: "Overview", path: "/admin", icon: "ri-dashboard-line" },
    { name: "User Analytics", path: "/admin/users", icon: "ri-group-line" },
    { name: "Growth Trends", path: "/admin/analytics", icon: "ri-bar-chart-line" },
    { name: "Content Performance", path: "/admin/content", icon: "ri-film-line" },
    { name: "Player & Search", path: "/admin/watch", icon: "ri-play-circle-line" },
    { name: "Ads Management", path: "/admin/ads", icon: "ri-advertisement-line" },
    { name: "Features", path: "/admin/features", icon: "ri-toggle-line" },
    { name: "Settings & Tools", path: "/admin/settings", icon: "ri-settings-4-line" },
  ];

  const currentPage = menuItems.find(item => item.path === location.pathname) || menuItems[0];
  const descriptions = {
    "/admin": "Audience, playback and recent activity across MoviGenix.",
    "/admin/users": "Find members, review accounts and manage access.",
    "/admin/analytics": "Understand how your audience grows over time.",
    "/admin/content": "Explore what your audience watches and manage content ratings.",
    "/admin/watch": "Monitor viewing activity and search trends.",
    "/admin/ads": "Manage campaigns and review advertising performance.",
    "/admin/features": "Choose which features are available across your website.",
    "/admin/settings": "Manage platform settings and administrative tools.",
  };

  // CSV Export helper
  const exportToCSV = (data, filename = "export.csv") => {
    if (!data || !data.length) return;
    const columns = Object.keys(data[0]);
    const cell = value => {
      let text = String(value ?? "");
      if (/^[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const csv = [columns.map(cell).join(","), ...data.map(row => columns.map(key => cell(row[key])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // JSON Export helper
  const exportToJSON = (data, filename = "export.json") => {
    if (!data) return;
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(data, null, 2)
    )}`;
    const link = document.createElement("a");
    link.setAttribute("href", jsonString);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <SidebarProvider className="admin-container dark min-h-screen">
      <AdminSidebar items={menuItems} currentPath={currentPage.path} />
      <main className="min-w-0 flex-1 flex flex-col min-h-screen">
        <SiteHeader currentPage={currentPage} timeFilter={timeFilter} setTimeFilter={setTimeFilter} />
        {/* Content Box */}
        <div className="admin-content flex-1 p-6 md:p-10">
          <div className="admin-page-heading"><div><h1>{currentPage.name}</h1><span>{descriptions[currentPage.path]}</span></div><span className="admin-role-badge"><i aria-hidden="true" className="ri-shield-user-line" />{user?.role === "superadmin" ? "Super admin" : "Admin"}</span></div>
          {location.pathname === "/admin" && <nav aria-label="Quick actions" className="admin-quick-actions">
            <Link to="/admin/users"><i aria-hidden="true" className="ri-group-line" /><span>Manage users</span><i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
            <Link to="/admin/features"><i aria-hidden="true" className="ri-toggle-line" /><span>Feature controls</span><i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
            <Link to="/admin/ads"><i aria-hidden="true" className="ri-advertisement-line" /><span>Manage campaigns</span><i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
          </nav>}
          <Outlet context={{ timeFilter, setTimeFilter, exportToCSV, exportToJSON }} />
        </div>
      </main>
    </SidebarProvider>
  );
};

export default AdminLayout;
