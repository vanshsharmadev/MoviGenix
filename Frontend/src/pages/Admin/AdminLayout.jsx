import React, { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import "./Admin.scss";

const AdminLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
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
    "/admin": "A clear view of your audience, activity and platform performance.",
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
    <div className="admin-container flex min-h-screen">
      {/* Sidebar - Desktop */}
      <aside className="w-64 border-r border-white/5 bg-zinc-950/95 p-6 flex flex-col justify-between hidden md:flex backdrop-blur-xl fixed top-0 left-0 h-screen z-30">
        <div>
          {/* Logo */}
          <Link to="/admin" className="admin-brand">
            <img src="/assets/movigenix-m-logo.png" alt="" width="34" height="34" />
            <span><strong>MoviGenix</strong><small>Administration</small></span>
          </Link>

          {/* Navigation Links */}
          <nav aria-label="Admin navigation" className="space-y-1">
            {menuItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/admin"}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? "active text-white bg-blue-600/10" : ""}`
                }
              >
                <i aria-hidden="true" className={`${item.icon} text-lg`}></i>
                <span>{item.name}</span>
              </NavLink>
            ))}
          </nav>
          <div className="admin-sidebar-note"><i aria-hidden="true" className="ri-shield-check-line" /><span>Workspace access<br /><strong>Administrator only</strong></span></div>
        </div>

        {/* Footer actions inside Sidebar */}
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
            {user?.avatar ? (
              <img src={user.avatar} alt="avatar" className="w-10 h-10 rounded-full border border-blue-500/30" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-400 font-bold border border-blue-500/30">
                {user?.name ? user.name[0].toUpperCase() : "A"}
              </div>
            )}
            <div className="overflow-hidden">
              <p className="text-sm font-semibold text-white truncate">{user?.name || "Administrator"}</p>
              <p className="text-xs text-gray-400 truncate">{user?.email || user?.phone || "Administrator"}</p>
            </div>
          </div>

          <button
            onClick={() => navigate("/")}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white border border-white/5 transition-all text-sm"
          >
            <i className="ri-arrow-left-line"></i>
            <span>Main Site</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 flex flex-col min-h-screen md:ml-64">
        {/* Top Header navbar */}
        <header className="h-20 border-b border-white/5 bg-black/80 px-6 md:px-10 flex items-center justify-between backdrop-blur-xl sticky top-0 z-20">
          <div className="flex items-center gap-4">
            <div className="admin-breadcrumb"><span>Workspace</span><i aria-hidden="true" className="ri-arrow-right-s-line" /><strong>{currentPage.name}</strong></div>
          </div>

          {/* Filters & Export Options */}
          <div className="flex items-center gap-3">
            {/* Timeframe Filter Dropdown */}
            {location.pathname === "/admin/analytics" && <div className="relative">
              <select
                aria-label="Analytics period"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
                className="bg-slate-900 border border-white/10 rounded-xl px-4 py-2 text-sm text-gray-200 outline-none cursor-pointer focus:border-blue-500/50"
              >
                <option value="today">Today</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
              </select>
            </div>}
            <Link to="/" className="admin-site-link">View website <i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
          </div>
        </header>

        <div className="admin-mobile-picker md:hidden">
          <label htmlFor="admin-page">Navigate to</label>
          <select id="admin-page" value={currentPage.path} onChange={event=>navigate(event.target.value)}>
            {menuItems.map(item=><option key={item.path} value={item.path}>{item.name}</option>)}
          </select>
        </div>
        {/* Content Box */}
        <div className="admin-content flex-1 p-6 md:p-10">
          <div className="admin-page-heading"><div><p>CONTROL CENTER</p><h1>{currentPage.name}</h1><span>{descriptions[currentPage.path]}</span></div><span className="admin-role-badge"><i aria-hidden="true" className="ri-shield-user-line" />{user?.role === "superadmin" ? "Super admin" : "Admin"}</span></div>
          {location.pathname === "/admin" && <nav aria-label="Quick actions" className="admin-quick-actions">
            <Link to="/admin/users"><i aria-hidden="true" className="ri-group-line" /><span>Manage users</span><i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
            <Link to="/admin/features"><i aria-hidden="true" className="ri-toggle-line" /><span>Feature controls</span><i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
            <Link to="/admin/ads"><i aria-hidden="true" className="ri-advertisement-line" /><span>Manage campaigns</span><i aria-hidden="true" className="ri-arrow-right-up-line" /></Link>
          </nav>}
          <Outlet context={{ timeFilter, setTimeFilter, exportToCSV, exportToJSON }} />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
