import { useState, useRef, useEffect, useCallback } from "react";
import ReactDOM from "react-dom";
import { readSheet } from "read-excel-file/browser";
import { supabase } from "../supabaseClient";
import { useAuth } from "../AuthContext";
import { openAttachment } from "../utils/attachments";
import { buildImportRows, cardsToCSV, parseCSVText } from "../utils/importExport";
import { firstLetter, normalizeUrl } from "../utils/links";

/* ─── GLOBAL STYLES ─── */
const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #f0f2ff; font-family: 'Plus Jakarta Sans', sans-serif; color: #1e1b4b; min-height: 100vh; }
  ::-webkit-scrollbar { width: 5px; height: 5px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #c7d2fe; border-radius: 99px; }

  .app-bg {
    min-height: 100vh;
    background:
      radial-gradient(ellipse 80% 50% at 10% -10%, rgba(167,139,250,0.18) 0%, transparent 60%),
      radial-gradient(ellipse 60% 40% at 90% 0%,   rgba(99,200,255,0.14) 0%, transparent 55%),
      radial-gradient(ellipse 50% 60% at 50% 100%, rgba(251,191,36,0.10) 0%, transparent 60%),
      #f0f2ff;
  }

  .card {
    background: #ffffff;
    border-radius: 18px; padding: 16px; margin-bottom: 10px;
    cursor: grab;
    transition: transform 0.22s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.22s ease;
    position: relative; overflow: hidden; user-select: none;
    box-shadow: 0 2px 8px rgba(99,91,255,0.07), 0 0 0 1px rgba(99,91,255,0.06);
  }
  .card:active { cursor: grabbing; }
  .card:hover {
    transform: translateY(-4px) scale(1.015);
    box-shadow: 0 16px 40px rgba(99,91,255,0.14), 0 0 0 1.5px rgba(99,91,255,0.15);
  }
  .card.dragging { opacity: 0.35; transform: scale(0.96) rotate(-1deg); }

  .modal-overlay {
    position: fixed; inset: 0;
    background: rgba(30,27,75,0.35); backdrop-filter: blur(10px);
    z-index: 1000; display: flex; align-items: center; justify-content: center;
    animation: fadeIn 0.15s ease;
  }
  .modal-box {
    background: #ffffff; border-radius: 24px; padding: 30px;
    width: 100%; max-width: 500px; max-height: 92vh; overflow-y: auto;
    box-shadow: 0 30px 80px rgba(99,91,255,0.2), 0 0 0 1px rgba(99,91,255,0.08);
    animation: slideUp 0.22s cubic-bezier(0.34,1.3,0.64,1);
  }
  .delete-overlay {
    position: fixed; inset: 0;
    background: rgba(30,27,75,0.35); backdrop-filter: blur(10px);
    z-index: 1100; display: flex; align-items: center; justify-content: center;
    animation: fadeIn 0.15s ease;
  }
  .delete-box {
    background: #fff; border-radius: 22px; padding: 30px;
    width: 100%; max-width: 360px; text-align: center;
    box-shadow: 0 30px 80px rgba(239,68,68,0.15);
    animation: slideUp 0.18s cubic-bezier(0.34,1.3,0.64,1);
  }
  @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
  @keyframes slideUp { from { transform: translateY(24px) scale(0.96); opacity: 0; } to { transform: none; opacity: 1; } }

  .input-field {
    width: 100%; background: #f8f7ff; border: 1.5px solid #e0e7ff;
    border-radius: 11px; padding: 9px 13px; font-size: 13px;
    font-family: 'Plus Jakarta Sans', sans-serif; color: #1e1b4b; outline: none;
    transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
  }
  .input-field::placeholder { color: #a5b4fc; }
  .input-field:focus { border-color: #818cf8; background: #fff; box-shadow: 0 0 0 3px rgba(129,140,248,0.15); }

  .tag {
    display: inline-flex; align-items: center; gap: 3px;
    font-size: 11px; font-weight: 600; border-radius: 7px; padding: 2px 8px; white-space: nowrap;
  }

  .add-btn {
    background: linear-gradient(135deg, #635bff 0%, #818cf8 100%);
    color: #fff; border: none; border-radius: 12px;
    padding: 10px 22px; font-weight: 700; cursor: pointer;
    font-family: 'Syne', sans-serif; font-size: 14px; white-space: nowrap;
    box-shadow: 0 4px 16px rgba(99,91,255,0.35);
    transition: transform 0.2s, box-shadow 0.2s;
  }
  .add-btn:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgba(99,91,255,0.45); }
  .add-btn:active { transform: scale(0.97); }

  .signout-btn {
    background: #f8f7ff; border: 1.5px solid #e0e7ff;
    color: #6366f1; border-radius: 10px; padding: 8px 16px;
    font-size: 13px; font-weight: 600; cursor: pointer;
    font-family: 'Plus Jakarta Sans', sans-serif;
    transition: background 0.15s, border-color 0.15s;
    display: flex; align-items: center; gap: 6px;
  }
  .signout-btn:hover { background: #ede9fe; border-color: #818cf8; }

  .btn-icon {
    background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 8px;
    width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;
    cursor: pointer; font-size: 12px; transition: background 0.15s, transform 0.15s; flex-shrink: 0;
  }
  .btn-icon:hover { background: #e0e7ff; transform: scale(1.1); }

  .save-btn {
    flex: 2; padding: 11px; border-radius: 12px; border: none;
    background: linear-gradient(135deg, #635bff, #818cf8); color: #fff; cursor: pointer;
    font-weight: 700; font-size: 14px; font-family: 'Syne', sans-serif;
    box-shadow: 0 4px 14px rgba(99,91,255,0.3);
    transition: opacity 0.2s, transform 0.15s;
  }
  .save-btn:hover { opacity: 0.9; transform: translateY(-1px); }
  .save-btn:disabled { opacity: 0.5; transform: none; cursor: not-allowed; }
  .cancel-btn {
    flex: 1; padding: 11px; border-radius: 12px;
    border: 1.5px solid #e0e7ff; background: #f8f7ff; color: #6366f1;
    cursor: pointer; font-weight: 600; font-size: 14px;
    font-family: 'Plus Jakarta Sans', sans-serif;
    transition: background 0.15s, border-color 0.15s;
  }
  .cancel-btn:hover { background: #e0e7ff; border-color: #818cf8; }

  .quick-add-btn {
    width: 100%; margin-top: 8px; background: transparent; border-radius: 11px; padding: 8px;
    color: #a5b4fc; font-size: 12px; font-weight: 600; cursor: pointer;
    font-family: 'Plus Jakarta Sans', sans-serif; transition: all 0.2s; border: 1.5px dashed #c7d2fe;
  }
  .quick-add-btn:hover { background: #ede9fe; border-color: #818cf8; color: #635bff; }

  .stat-pill {
    display: flex; align-items: center; gap: 8px;
    background: rgba(255,255,255,0.8); border: 1.5px solid rgba(99,91,255,0.1);
    border-radius: 14px; padding: 9px 16px; backdrop-filter: blur(4px);
    transition: transform 0.2s, box-shadow 0.2s; cursor: default;
    box-shadow: 0 2px 8px rgba(99,91,255,0.05);
  }
  .stat-pill:hover { transform: translateY(-2px); box-shadow: 0 6px 20px rgba(99,91,255,0.1); }

  .label { font-size: 11px; font-weight: 700; color: #6366f1; display: block; margin-bottom: 5px; letter-spacing: 0.06em; text-transform: uppercase; }
  .search-input {
    background: rgba(255,255,255,0.75); border: 1.5px solid rgba(99,91,255,0.15);
    border-radius: 12px; padding: 9px 16px; color: #1e1b4b; font-size: 13px;
    font-family: 'Plus Jakarta Sans', sans-serif; outline: none; width: 240px;
    backdrop-filter: blur(4px); box-shadow: 0 2px 8px rgba(99,91,255,0.05);
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .search-input::placeholder { color: #a5b4fc; }
  .search-input:focus { border-color: #818cf8; box-shadow: 0 0 0 3px rgba(129,140,248,0.15); background: #fff; }

  .empty-drop {
    border: 2px dashed; border-radius: 14px; min-height: 80px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 5px; font-size: 12px; font-weight: 500; transition: all 0.2s; color: #c7d2fe;
  }

  .realtime-dot {
    width: 8px; height: 8px; border-radius: 50%; background: #10b981;
    animation: pulse 2s infinite;
  }
  @keyframes pulse { 0%,100%{ opacity:1; box-shadow: 0 0 0 0 rgba(16,185,129,0.4); } 50%{ opacity:0.7; box-shadow: 0 0 0 4px rgba(16,185,129,0); } }

  .skeleton {
    background: linear-gradient(90deg, #f0f2ff 25%, #e8eaff 50%, #f0f2ff 75%);
    background-size: 200% 100%;
    animation: shimmer 1.4s infinite;
    border-radius: 12px; height: 110px; margin-bottom: 10px;
  }
  @keyframes shimmer { 0%{ background-position: 200% 0; } 100%{ background-position: -200% 0; } }

  .toast {
    position: fixed; bottom: 24px; right: 24px;
    background: #1e1b4b; color: #fff;
    padding: 12px 18px; border-radius: 12px; font-size: 13px; font-weight: 600;
    box-shadow: 0 8px 24px rgba(30,27,75,0.25);
    animation: toastIn 0.3s cubic-bezier(0.34,1.3,0.64,1);
    z-index: 2000;
  }
  @keyframes toastIn { from { transform: translateY(20px) scale(0.95); opacity: 0; } to { transform: none; opacity: 1; } }

  /* Mobile Responsive */
  .header-container { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:14px; margin-bottom:16px; }
  .header-actions { display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
  .stats-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .stats-right { margin-left:auto; display:flex; gap:8px; flex-wrap:wrap; }

  @media (max-width: 768px) {
    header { position: static !important; padding: 14px 16px 12px !important; }
    .header-container { flex-direction: column; align-items: stretch; gap: 12px; margin-bottom: 12px; }
    .header-logo-wrap { justify-content: flex-start; }
    .header-actions { gap: 8px; }
    .header-actions > button, .header-actions > select { flex: 1 1 auto; }
    .search-input { width: 100%; }
    .user-info-wrap { justify-content: space-between; border-top: 1px solid rgba(99,91,255,0.08); padding-top: 10px; }
    
    .stats-row { justify-content: center; gap: 8px; }
    .stat-pill { padding: 6px 12px; }
    .stat-pill > span:first-child { width: 20px; height: 20px; font-size: 11px; }
    .stat-pill > span:nth-child(2) { font-size: 11px; }
    .stat-pill > span:last-child { font-size: 16px; }
    .stats-right { margin-left: 0; width: 100%; justify-content: space-between; margin-top: 8px; }
    .stats-right .stat-pill { flex: 1; justify-content: center; }

    .toast { left: 16px; right: 16px; bottom: 16px; justify-content: space-between; }

    main { padding: 20px 16px 32px !important; }
    .modal-box { padding: 24px; border-radius: 20px; }
    .delete-box { padding: 24px; border-radius: 20px; }
  }

  /* ── Dark Mode overrides ── */
  [data-theme="dark"] body { color: #e8e6ff; }
  [data-theme="dark"] .app-bg {
    background:
      radial-gradient(ellipse 80% 50% at 10% -10%, rgba(99,91,255,0.13) 0%, transparent 60%),
      radial-gradient(ellipse 60% 40% at 90% 0%,   rgba(30,80,255,0.08) 0%, transparent 55%),
      radial-gradient(ellipse 50% 60% at 50% 100%, rgba(99,91,255,0.07) 0%, transparent 60%),
      #0d0d1a;
  }
  [data-theme="dark"] .card {
    background: #1a1830;
    box-shadow: 0 2px 8px rgba(0,0,0,0.35), 0 0 0 1px rgba(99,91,255,0.1);
  }
  [data-theme="dark"] .card:hover {
    box-shadow: 0 16px 40px rgba(0,0,0,0.45), 0 0 0 1.5px rgba(99,91,255,0.22);
  }
  [data-theme="dark"] .modal-box,
  [data-theme="dark"] .delete-box { background: #1a1830; }
  [data-theme="dark"] .modal-overlay,
  [data-theme="dark"] .delete-overlay { background: rgba(4,4,14,0.65); }
  [data-theme="dark"] .input-field {
    background: #13111f; border-color: rgba(99,91,255,0.25); color: #e8e6ff;
  }
  [data-theme="dark"] .input-field:focus { border-color: #818cf8; background: #1a1830; }
  [data-theme="dark"] .search-input {
    background: rgba(26,24,48,0.8); border-color: rgba(99,91,255,0.2); color: #e8e6ff;
  }
  [data-theme="dark"] .search-input:focus { background: #1a1830; }
  [data-theme="dark"] .stat-pill { background: rgba(26,24,48,0.85); border-color: rgba(99,91,255,0.15); }
  [data-theme="dark"] .signout-btn { background: #13111f; border-color: rgba(99,91,255,0.25); color: #818cf8; }
  [data-theme="dark"] .signout-btn:hover { background: rgba(99,91,255,0.15); border-color: rgba(99,91,255,0.4); }
  [data-theme="dark"] .btn-icon { background: #1a1830; border-color: rgba(99,91,255,0.2); }
  [data-theme="dark"] .btn-icon:hover { background: rgba(99,91,255,0.2); }
  [data-theme="dark"] .quick-add-btn { color: rgba(165,180,252,0.55); border-color: rgba(99,91,255,0.18); }
  [data-theme="dark"] .quick-add-btn:hover { background: rgba(99,91,255,0.12); color: #818cf8; border-color: rgba(99,91,255,0.4); }
  [data-theme="dark"] .skeleton {
    background: linear-gradient(90deg, #1a1830 25%, #201d42 50%, #1a1830 75%);
    background-size: 200% 100%;
  }
  [data-theme="dark"] .cancel-btn { border-color: rgba(99,91,255,0.25); background: #13111f; color: #818cf8; }
  [data-theme="dark"] .cancel-btn:hover { background: rgba(99,91,255,0.15); border-color: rgba(99,91,255,0.4); }
  [data-theme="dark"] ::-webkit-scrollbar-thumb { background: rgba(99,91,255,0.3); }
  [data-theme="dark"] select option { background: #1a1830; color: #e8e6ff; }
`;

/* ─── CONSTANTS ─── */
const COLUMNS = [
    { id: "saved", label: "Saved", emoji: "🔖", color: "#8B5CF6", pastel: "#ede9fe", text: "#7c3aed", border: "#ddd6fe" },
    { id: "applied", label: "Applied", emoji: "📤", color: "#3B82F6", pastel: "#dbeafe", text: "#1d4ed8", border: "#bfdbfe" },
    { id: "interview", label: "Interview", emoji: "🎯", color: "#F59E0B", pastel: "#fef3c7", text: "#b45309", border: "#fde68a" },
    { id: "offer", label: "Offer", emoji: "🎉", color: "#10B981", pastel: "#d1fae5", text: "#065f46", border: "#a7f3d0" },
    { id: "rejected", label: "Rejected", emoji: "✖", color: "#F43F5E", pastel: "#ffe4e6", text: "#9f1239", border: "#fecdd3" },
];

const EMPTY_FORM = { company: "", role: "", location: "", deadline: "", salary: "", notes: "", status: "saved", resume_url: "", job_link: "", tags: [] };
const LOGO_COLORS = ["#635bff", "#3b82f6", "#f59e0b", "#10b981", "#f43f5e", "#ec4899", "#06b6d4", "#84cc16", "#f97316"];
const logoColor = (n) => LOGO_COLORS[(n?.charCodeAt(0) || 65) % LOGO_COLORS.length];
const ATTACHMENT_LABELS = ["Resume", "Cover Letter", "Other Document"];
const PRESET_TAGS = [
    { label: "Remote",    color: "#10b981" },
    { label: "Hybrid",    color: "#3b82f6" },
    { label: "On-site",   color: "#8b5cf6" },
    { label: "Dream Job", color: "#f59e0b" },
    { label: "Urgent",    color: "#ef4444" },
    { label: "Referral",  color: "#06b6d4" },
    { label: "Startup",   color: "#ec4899" },
    { label: "Part-time", color: "#84cc16" },
];
const tagColor = (label) => PRESET_TAGS.find(p => p.label === label)?.color ?? "#6366f1";

/* ─── UTILS ─── */
function formatDate(d) {
    if (!d) return "—";
    return new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
function daysLeft(deadline) {
    if (!deadline) return null;
    const now = new Date(); now.setHours(0, 0, 0, 0);
    return Math.ceil((new Date(deadline + "T00:00:00") - now) / 86400000);
}

/* ─── IMPORT (Excel / CSV) ─── */
async function parseImportFile(file) {
    const isCSV = /\.csv$/i.test(file.name);
    let headerRow, dataRows;
    if (isCSV) {
        const text = await file.text();
        [headerRow, ...dataRows] = parseCSVText(text);
    } else {
        const rows = await readSheet(file); // flat rows for the first sheet
        [headerRow, ...dataRows] = rows;
    }
    return { headerRow: headerRow || [], dataRows: dataRows || [] };
}

/* Add rows to the list, replacing any with the same id (so nothing shows twice). */
function mergeCards(prev, incoming) {
    const byId = new Map(incoming.map(c => [c.id, c]));
    return [...prev.map(c => byId.get(c.id) || c), ...incoming.filter(c => !prev.some(p => p.id === c.id))];
}

const newSlots = () => [{ label: "Resume", existingUrl: "", file: null }];
/* Fingerprint of the form, used to tell whether there are unsaved changes. */
const formSnapshot = (form, slots, links) =>
    JSON.stringify([form, slots.map(s => [s.label, s.existingUrl, s.file?.name]), links]);

/* ─── SUB-COMPONENTS ─── */
function AttachmentTag({ att, T, onError }) {
    return (
        <button type="button" className="tag"
            style={{ background: T.tagBg, color: T.tagText, border: `1px solid ${T.tagBorder}`, cursor: "pointer", fontFamily: "inherit" }}
            onClick={async e => { e.stopPropagation(); const err = await openAttachment(att.url); if (err) onError("❌ " + err); }}
        >📄 {att.label}</button>
    );
}
function LogoBadge({ letter, name, size = 42 }) {
    const bg = logoColor(name || letter);
    return (
        <div style={{
            width: size, height: size, borderRadius: Math.round(size * 0.32),
            background: `linear-gradient(135deg, ${bg}22 0%, ${bg}11 100%)`,
            border: `2px solid ${bg}33`, color: bg,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: Math.round(size * 0.42), flexShrink: 0,
        }}>
            {firstLetter(letter)}
        </div>
    );
}

function DeadlineBadge({ deadline }) {
    const days = daysLeft(deadline);
    if (days === null) return null;
    let bg, color, text;
    if (days < 0) { bg = "#fff1f2"; color = "#f43f5e"; text = "Expired"; }
    else if (days === 0) { bg = "#fff1f2"; color = "#f43f5e"; text = "Due today!"; }
    else if (days <= 3) { bg = "#fff7ed"; color = "#ea580c"; text = `${days}d left`; }
    else if (days <= 7) { bg = "#fefce8"; color = "#ca8a04"; text = `${days}d left`; }
    else { bg = "#f0fdf4"; color = "#16a34a"; text = `${days}d`; }
    return (
        <span className="tag" style={{ background: bg, color, border: `1px solid ${color}22` }}>⏰ {text}</span>
    );
}

function Card({ card, col, onEdit, onDelete, onDragStart, dragging, T, selectMode, selected, onToggleSelect, onView, onDragEnd, onError }) {
    const divider = T.divider;
    return (
        <div
            className={`card${dragging ? " dragging" : ""}`}
            draggable={!selectMode} onDragStart={() => onDragStart(card.id)} onDragEnd={onDragEnd}
            onClick={() => { if (selectMode) onToggleSelect(card.id); else onView(card); }}
            style={{
                borderTop: `3px solid ${col.color}`, cursor: selectMode ? "pointer" : "grab",
                boxShadow: selected ? `0 0 0 2px #635bff, 0 2px 8px rgba(99,91,255,0.07)` : undefined,
            }}
        >
            <div style={{ position: "absolute", top: -20, right: -20, width: 64, height: 64, borderRadius: "50%", background: col.color, opacity: 0.07, pointerEvents: "none" }} />
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 9 }}>
                {selectMode && (
                    <input
                        type="checkbox" checked={!!selected}
                        onChange={() => onToggleSelect(card.id)} onClick={e => e.stopPropagation()}
                        style={{ width: 18, height: 18, marginTop: 2, cursor: "pointer", flexShrink: 0 }}
                    />
                )}
                <LogoBadge letter={card.company} name={card.company} />
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 700, fontSize: 14, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{card.company}</div>
                    <div style={{ fontSize: 12, color: "#6366f1", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: 500 }}>{card.role}</div>
                </div>
                {!selectMode && (
                    <div style={{ display: "flex", gap: 4 }}>
                        <button className="btn-icon" onClick={e => { e.stopPropagation(); onEdit(card); }}>✏️</button>
                        <button className="btn-icon" onClick={e => { e.stopPropagation(); onDelete(card.id); }}>🗑</button>
                    </div>
                )}
            </div>

            {/* Location / Salary / Deadline badges */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 6 }}>
                {card.location && <span className="tag" style={{ background: "#f0f2ff", color: "#4f46e5", border: "1px solid #e0e7ff" }}>📍 {card.location}</span>}
                {card.salary && <span className="tag" style={{ background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0" }}>💰 {card.salary}</span>}
                {card.deadline && <DeadlineBadge deadline={card.deadline} />}
            </div>

            {/* Tags */}
            {card.tags?.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
                    {card.tags.map((tag, i) => {
                        const c = tagColor(tag);
                        return (
                            <span key={i} className="tag" style={{ background: `${c}18`, color: c, border: `1px solid ${c}30`, fontSize: 10 }}>
                                {tag}
                            </span>
                        );
                    })}
                </div>
            )}

            {/* Attachments */}
            {(() => {
                const atts = card.attachments?.length > 0 ? card.attachments : card.resume_url ? [{ label: "Resume", url: card.resume_url }] : [];
                return atts.length > 0 ? (
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 6 }}>
                        {atts.map((att, i) => <AttachmentTag key={i} att={att} T={T} onError={onError} />)}
                    </div>
                ) : null;
            })()}

            {/* Job links */}
            {(() => {
                const links = (card.job_links?.length > 0 ? card.job_links : card.job_link ? [card.job_link] : []).map(normalizeUrl).filter(Boolean);
                return links.length > 0 ? (
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 6 }}>
                        {links.map((link, i) => (
                            <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="tag"
                                style={{ background: T.tagBg, color: T.tagText, border: `1px solid ${T.tagBorder}`, textDecoration: "none" }}
                                onClick={e => e.stopPropagation()}>🔗 {links.length > 1 ? `Link ${i + 1}` : "Job Link"}</a>
                        ))}
                    </div>
                ) : null;
            })()}

            {card.deadline && <div style={{ fontSize: 10, color: "#a5b4fc", fontWeight: 600, marginBottom: 5 }}>📅 {formatDate(card.deadline)}</div>}

            {card.notes && (
                <div style={{ fontSize: 11.5, color: T.textSec, borderTop: `1px solid ${divider}`, paddingTop: 7, marginTop: 3, lineHeight: 1.6, fontStyle: "italic" }}>
                    {card.notes.length > 90 ? card.notes.slice(0, 90) + "…" : card.notes}
                </div>
            )}

            {/* Status history timeline */}
            {card.status_history?.length > 1 && (
                <div style={{ marginTop: 7, paddingTop: 6, borderTop: `1px solid ${divider}` }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
                        {card.status_history.map((h, i) => {
                            const hCol = COLUMNS.find(c => c.id === h.status);
                            if (!hCol) return null;
                            const dateStr = new Date(h.changed_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
                            return (
                                <span key={i} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                                    <span title={`${hCol.label}: ${dateStr}`}
                                        style={{ width: 9, height: 9, borderRadius: "50%", background: hCol.color, flexShrink: 0, cursor: "help", display: "inline-block" }} />
                                    {i < card.status_history.length - 1 &&
                                        <span style={{ width: 10, height: 1, background: divider, display: "inline-block" }} />}
                                </span>
                            );
                        })}
                    </div>
                    <div style={{ fontSize: 9, color: "#a5b4fc", marginTop: 2, fontWeight: 600 }}>
                        {card.status_history.length} status {card.status_history.length === 1 ? "state" : "moves"} · hover dots for dates
                    </div>
                </div>
            )}

            {/* Date added */}
            {card.created_at && (
                <div style={{ fontSize: 10, color: "#c7d2fe", fontWeight: 500, marginTop: 7, paddingTop: 6, borderTop: `1px solid ${divider}` }}>
                    🗓 Added {new Date(card.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                </div>
            )}
        </div>
    );
}

function FormField({ label, value, onChange, placeholder, type = "text", isTextarea, accept }) {
    return (
        <div style={{ marginBottom: 14 }}>
            <label className="label">{label}</label>
            {isTextarea
                ? <textarea className="input-field" value={value} onChange={onChange} placeholder={placeholder} rows={3} style={{ resize: "vertical" }} />
                : <input className="input-field" type={type} accept={accept} value={value} onChange={onChange} placeholder={placeholder} />
            }
        </div>
    );
}

function Modal({ form, setForm, onSave, onClose, isEdit, saving, attachmentSlots, setAttachmentSlots, jobLinks, setJobLinks, T }) {
    const f = key => e => setForm(p => ({ ...p, [key]: e.target.value }));
    const fileInputRefs = useRef({});
    const [customTag, setCustomTag] = useState("");
    const col = COLUMNS.find(c => c.id === form.status) || COLUMNS[0];

    const addTag = (label) => {
        if (!label.trim() || (form.tags || []).includes(label.trim())) return;
        setForm(p => ({ ...p, tags: [...(p.tags || []), label.trim()] }));
    };
    const removeTag = (label) => setForm(p => ({ ...p, tags: (p.tags || []).filter(t => t !== label) }));
    const addCustomTag = () => { addTag(customTag); setCustomTag(""); };

    const addSlot = () => {
        if (attachmentSlots.length >= 3) return;
        const used = attachmentSlots.map(s => s.label);
        const next = ATTACHMENT_LABELS.find(l => !used.includes(l)) || "Other Document";
        setAttachmentSlots(prev => [...prev, { label: next, existingUrl: "", file: null }]);
    };
    const removeSlot = (i) => setAttachmentSlots(prev => prev.filter((_, idx) => idx !== i));
    const updateSlotLabel = (i, label) => setAttachmentSlots(prev => prev.map((s, idx) => idx === i ? { ...s, label } : s));
    const handleSlotFile = (i, file) => setAttachmentSlots(prev => prev.map((s, idx) => idx === i ? { ...s, file, existingUrl: "" } : s));

    const addLink = () => setJobLinks(prev => [...prev, ""]);
    const removeLink = (i) => setJobLinks(prev => prev.filter((_, idx) => idx !== i));
    const updateLink = (i, val) => setJobLinks(prev => prev.map((l, idx) => idx === i ? val : l));

    const removeBtn = (onClick) => (
        <button type="button" onClick={onClick} style={{
            background: "#fff1f2", border: "1px solid #fecdd3", borderRadius: 8,
            width: 28, height: 28, cursor: "pointer", fontSize: 13, flexShrink: 0,
            display: "flex", alignItems: "center", justifyContent: "center",
        }}>✕</button>
    );

    const addBtn = (onClick, label) => (
        <button type="button" onClick={onClick} style={{
            background: "#ede9fe", border: "none", borderRadius: 8,
            padding: "4px 10px", fontSize: 12, fontWeight: 700,
            color: "#635bff", cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
        }}>+ {label}</button>
    );

    const modalContent = (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
            <div className="modal-box">
                {/* Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 22 }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                            <div style={{ width: 36, height: 36, borderRadius: 10, background: col.pastel, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>
                                {isEdit ? "✏️" : col.emoji}
                            </div>
                            <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: T.text }}>
                                {isEdit ? "Edit Application" : "New Application"}
                            </span>
                        </div>
                        <div style={{ fontSize: 12, color: "#a5b4fc", marginLeft: 46 }}>
                            {isEdit ? "Update the details below" : "Track your next opportunity"}
                        </div>
                    </div>
                    <button onClick={onClose} className="btn-icon" style={{ width: 32, height: 32, fontSize: 15 }}>✕</button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 14px" }}>
                    <div style={{ gridColumn: "1/-1" }}><FormField label="Company *" value={form.company} onChange={f("company")} placeholder="e.g. Airbus" /></div>
                    <div style={{ gridColumn: "1/-1" }}><FormField label="Role *" value={form.role} onChange={f("role")} placeholder="e.g. Data Engineer Intern" /></div>
                    <FormField label="Location" value={form.location} onChange={f("location")} placeholder="Paris, France" />
                    <FormField label="Salary / Stipend" value={form.salary} onChange={f("salary")} placeholder="1200€/mo" />

                    {/* ── Documents (multi-upload) ── */}
                    <div style={{ gridColumn: "1/-1", marginBottom: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                            <label className="label" style={{ margin: 0 }}>Documents (PDF / DOC)</label>
                            {attachmentSlots.length < 3 && addBtn(addSlot, "Add Document")}
                        </div>
                        {attachmentSlots.map((slot, i) => (
                            <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
                                <select
                                    value={slot.label}
                                    onChange={e => updateSlotLabel(i, e.target.value)}
                                    className="input-field"
                                    style={{ width: 148, flexShrink: 0, appearance: "auto", cursor: "pointer", fontSize: 12 }}
                                >
                                    {ATTACHMENT_LABELS.map(l => <option key={l} value={l}>{l}</option>)}
                                </select>
                                <input
                                    ref={el => fileInputRefs.current[i] = el}
                                    type="file" accept=".pdf,.doc,.docx"
                                    onChange={e => e.target.files?.[0] && handleSlotFile(i, e.target.files[0])}
                                    style={{ display: "none" }}
                                />
                                <div
                                    onClick={() => fileInputRefs.current[i]?.click()}
                                    className="input-field"
                                    style={{
                                        flex: 1, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                                        color: (slot.file || slot.existingUrl) ? "#1e1b4b" : "#a5b4fc",
                                        userSelect: "none", fontSize: 12, overflow: "hidden",
                                    }}
                                >
                                    <span style={{ flexShrink: 0 }}>📎</span>
                                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {slot.file
                                            ? slot.file.name
                                            : slot.existingUrl
                                                ? "Click to replace file"
                                                : "Choose file (PDF / DOC)"}
                                    </span>
                                </div>
                                {attachmentSlots.length > 1 && removeBtn(() => removeSlot(i))}
                            </div>
                        ))}
                        <div style={{ fontSize: 11, color: "#a5b4fc", marginTop: 2 }}>
                            Add up to 3 documents — e.g. Resume, Cover Letter, Portfolio
                        </div>
                    </div>

                    {/* ── Job Links (multi-link) ── */}
                    <div style={{ gridColumn: "1/-1", marginBottom: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                            <label className="label" style={{ margin: 0 }}>Job Links</label>
                            {addBtn(addLink, "Add Link")}
                        </div>
                        {jobLinks.map((link, i) => (
                            <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
                                <input
                                    className="input-field"
                                    type="url"
                                    value={link}
                                    onChange={e => updateLink(i, e.target.value)}
                                    placeholder="https://linkedin.com/jobs/..."
                                    style={{ flex: 1 }}
                                />
                                {jobLinks.length > 1 && removeBtn(() => removeLink(i))}
                            </div>
                        ))}
                    </div>

                    <FormField label="Deadline" value={form.deadline} onChange={f("deadline")} type="date" />
                    <div style={{ marginBottom: 14 }}>
                        <label className="label">Status</label>
                        <select className="input-field" value={form.status} onChange={f("status")} style={{ appearance: "auto", cursor: "pointer" }}>
                            {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.label}</option>)}
                        </select>
                    </div>
                    <div style={{ gridColumn: "1/-1" }}><FormField label="Notes" value={form.notes} onChange={f("notes")} placeholder="Any extra details…" isTextarea /></div>

                    {/* ── Tags ── */}
                    <div style={{ gridColumn: "1/-1", marginBottom: 6 }}>
                        <label className="label" style={{ display: "block", marginBottom: 8 }}>Tags</label>

                        {/* Active tags */}
                        {(form.tags || []).length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                                {(form.tags || []).map((tag, i) => {
                                    const c = tagColor(tag);
                                    return (
                                        <span key={i} onClick={() => removeTag(tag)} style={{
                                            display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer",
                                            background: `${c}18`, color: c, border: `1px solid ${c}35`,
                                            borderRadius: 7, padding: "3px 9px", fontSize: 11, fontWeight: 600,
                                        }}>
                                            {tag} <span style={{ fontSize: 10, opacity: 0.7 }}>✕</span>
                                        </span>
                                    );
                                })}
                            </div>
                        )}

                        {/* Preset suggestions */}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                            {PRESET_TAGS.filter(p => !(form.tags || []).includes(p.label)).map(p => (
                                <span key={p.label} onClick={() => addTag(p.label)} style={{
                                    display: "inline-flex", cursor: "pointer",
                                    background: T.tagBg, color: T.tagText,
                                    border: `1px solid ${T.tagBorder}`,
                                    borderRadius: 7, padding: "3px 9px", fontSize: 11, fontWeight: 600,
                                    transition: "all 0.15s",
                                }}>+ {p.label}</span>
                            ))}
                        </div>

                        {/* Custom tag input */}
                        <div style={{ display: "flex", gap: 8 }}>
                            <input
                                className="input-field"
                                placeholder="Custom tag…"
                                value={customTag}
                                onChange={e => setCustomTag(e.target.value)}
                                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addCustomTag(); } }}
                                style={{ flex: 1, fontSize: 12 }}
                            />
                            <button type="button" onClick={addCustomTag} style={{
                                background: "linear-gradient(135deg,#635bff,#818cf8)", color: "#fff",
                                border: "none", borderRadius: 10, padding: "0 16px", fontWeight: 700,
                                fontSize: 13, cursor: "pointer", flexShrink: 0,
                            }}>Add</button>
                        </div>
                    </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                    <button className="cancel-btn" onClick={onClose}>Cancel</button>
                    <button className="save-btn" onClick={() => onSave()} disabled={!form.company.trim() || !form.role.trim() || saving}>
                        {saving ? "⏳ Saving…" : isEdit ? "Save Changes" : "Add Application"}
                    </button>
                </div>
            </div>
        </div>
    );

    return ReactDOM.createPortal(modalContent, document.body);
}

function DeleteConfirm({ card, onConfirm, onCancel, saving }) {
    const content = (
        <div className="delete-overlay">
            <div className="delete-box">
                <div style={{ fontSize: 38, marginBottom: 12 }}>🗑️</div>
                <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 19, color: "#1e1b4b", marginBottom: 8 }}>Remove Application?</div>
                <div style={{ fontSize: 13, color: "#9ca3af", marginBottom: 22, lineHeight: 1.6 }}>
                    Permanently remove <strong style={{ color: "#6366f1" }}>{card?.company}</strong> — {card?.role}?
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                    <button className="cancel-btn" style={{ flex: 1 }} onClick={onCancel}>Keep It</button>
                    <button disabled={saving} onClick={onConfirm} style={{
                        flex: 1, padding: "11px", borderRadius: 12, border: "none",
                        background: "linear-gradient(135deg,#f43f5e,#e11d48)",
                        color: "#fff", cursor: saving ? "not-allowed" : "pointer", fontWeight: 700, fontSize: 14,
                        fontFamily: "'Syne',sans-serif", opacity: saving ? 0.6 : 1,
                        boxShadow: "0 4px 14px rgba(244,63,94,0.3)",
                    }}>{saving ? "Deleting…" : "Delete"}</button>
                </div>
            </div>
        </div>
    );
    return ReactDOM.createPortal(content, document.body);
}

function DiscardConfirm({ onConfirm, onCancel }) {
    return ReactDOM.createPortal(
        <div className="delete-overlay">
            <div className="delete-box">
                <div style={{ fontSize: 38, marginBottom: 12 }}>📝</div>
                <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 19, color: "#6366f1", marginBottom: 8 }}>Discard changes?</div>
                <div style={{ fontSize: 13, color: "#9ca3af", marginBottom: 22, lineHeight: 1.6 }}>What you typed hasn't been saved.</div>
                <div style={{ display: "flex", gap: 10 }}>
                    <button className="cancel-btn" style={{ flex: 1 }} onClick={onConfirm}>Discard</button>
                    <button className="save-btn" style={{ flex: 1 }} onClick={onCancel}>Keep Editing</button>
                </div>
            </div>
        </div>,
        document.body
    );
}

function DuplicateConfirm({ company, role, onConfirm, onCancel, saving }) {
    const content = (
        <div className="delete-overlay">
            <div className="delete-box">
                <div style={{ fontSize: 38, marginBottom: 12 }}>⚠️</div>
                <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 19, color: "#1e1b4b", marginBottom: 8 }}>Possible Duplicate</div>
                <div style={{ fontSize: 13, color: "#9ca3af", marginBottom: 22, lineHeight: 1.6 }}>
                    You already have an application for <strong style={{ color: "#6366f1" }}>{company}</strong> — {role}. Add it anyway?
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                    <button className="cancel-btn" style={{ flex: 1 }} onClick={onCancel}>Cancel</button>
                    <button disabled={saving} onClick={onConfirm} style={{
                        flex: 1, padding: "11px", borderRadius: 12, border: "none",
                        background: "linear-gradient(135deg,#635bff,#818cf8)",
                        color: "#fff", cursor: saving ? "not-allowed" : "pointer", fontWeight: 700, fontSize: 14,
                        fontFamily: "'Syne',sans-serif", opacity: saving ? 0.6 : 1,
                        boxShadow: "0 4px 14px rgba(99,91,255,0.3)",
                    }}>{saving ? "Saving…" : "Add Anyway"}</button>
                </div>
            </div>
        </div>
    );
    return ReactDOM.createPortal(content, document.body);
}

function DetailField({ label, value, color }) {
    return (
        <div>
            <div className="label" style={{ marginBottom: 3 }}>{label}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color }}>{value}</div>
        </div>
    );
}

function DetailModal({ card, col, T, onEdit, onClose, onError }) {
    const atts = card.attachments?.length > 0 ? card.attachments : card.resume_url ? [{ label: "Resume", url: card.resume_url }] : [];
    const links = card.job_links?.length > 0 ? card.job_links : card.job_link ? [card.job_link] : [];

    const content = (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
            <div className="modal-box" style={{ maxWidth: 480 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                        <LogoBadge letter={card.company} name={card.company} size={48} />
                        <div style={{ minWidth: 0 }}>
                            <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 19, color: T.text, overflowWrap: "break-word" }}>{card.company}</div>
                            <div style={{ fontSize: 13, color: "#6366f1", fontWeight: 600, marginTop: 2 }}>{card.role}</div>
                        </div>
                    </div>
                    <button onClick={onClose} className="btn-icon" style={{ width: 32, height: 32, fontSize: 15, flexShrink: 0 }}>✕</button>
                </div>

                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6, background: col.pastel, color: col.text,
                    border: `1px solid ${col.border}`, borderRadius: 99, padding: "4px 12px", fontSize: 12, fontWeight: 700, marginBottom: 18,
                }}>
                    {col.emoji} {col.label}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 18 }}>
                    <DetailField label="Location" value={card.location || "—"} color={T.text} />
                    <DetailField label="Salary / Stipend" value={card.salary || "—"} color={T.text} />
                    <DetailField label="Deadline" value={card.deadline ? formatDate(card.deadline) : "—"} color={T.text} />
                    <DetailField label="Date Added" value={card.created_at ? new Date(card.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—"} color={T.text} />
                </div>

                {card.tags?.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                        <label className="label">Tags</label>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>
                            {card.tags.map((t, i) => {
                                const c = tagColor(t);
                                return <span key={i} className="tag" style={{ background: `${c}18`, color: c, border: `1px solid ${c}30` }}>{t}</span>;
                            })}
                        </div>
                    </div>
                )}

                {links.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                        <label className="label">Job Links</label>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                            {links.map((l, i) => {
                                const href = normalizeUrl(l);
                                const style = { fontSize: 12.5, fontWeight: 600, wordBreak: "break-all" };
                                return href
                                    ? <a key={i} href={href} target="_blank" rel="noopener noreferrer" style={{ ...style, color: "#635bff" }}>🔗 {l}</a>
                                    : <span key={i} style={{ ...style, color: T.textSec }}>{l}</span>;
                            })}
                        </div>
                    </div>
                )}

                {atts.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                        <label className="label">Documents</label>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {atts.map((a, i) => <AttachmentTag key={i} att={a} T={T} onError={onError} />)}
                        </div>
                    </div>
                )}

                {card.notes && (
                    <div style={{ marginBottom: 18 }}>
                        <label className="label">Notes</label>
                        <div style={{ fontSize: 13, color: T.textSec, lineHeight: 1.6, marginTop: 6, whiteSpace: "pre-wrap" }}>{card.notes}</div>
                    </div>
                )}

                {card.status_history?.length > 0 && (
                    <div>
                        <label className="label">Status History</label>
                        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                            {card.status_history.map((h, i) => {
                                const hCol = COLUMNS.find(c => c.id === h.status);
                                return (
                                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
                                        <span style={{ width: 9, height: 9, borderRadius: "50%", background: hCol?.color || "#ccc", flexShrink: 0 }} />
                                        <span style={{ color: T.text, fontWeight: 600 }}>{hCol?.label || h.status}</span>
                                        <span style={{ color: "#a5b4fc", marginLeft: "auto", flexShrink: 0 }}>
                                            {new Date(h.changed_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
                    <button className="cancel-btn" onClick={onClose}>Close</button>
                    <button className="save-btn" onClick={onEdit}>✏️ Edit</button>
                </div>
            </div>
        </div>
    );
    return ReactDOM.createPortal(content, document.body);
}

function Toast({ message, onDone, actionLabel, onAction }) {
    // Keep the latest callback in a ref so re-renders don't restart the timer.
    const done = useRef(onDone);
    done.current = onDone;
    useEffect(() => { const t = setTimeout(() => done.current(), actionLabel ? 6000 : 4000); return () => clearTimeout(t); }, [actionLabel]);
    return (
        <div className="toast" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{message}</span>
            {actionLabel && (
                <button onClick={() => { onAction(); onDone(); }} style={{
                    background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)",
                    color: "#fff", borderRadius: 8, padding: "4px 10px", fontSize: 12, fontWeight: 700,
                    cursor: "pointer", flexShrink: 0,
                }}>{actionLabel}</button>
            )}
        </div>
    );
}

/* ─── INSIGHTS (status funnel + weekly activity) ─── */
function weeklyActivity(cards) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const weeks = [];
    for (let i = 7; i >= 0; i--) {
        const start = new Date(today); start.setDate(start.getDate() - i * 7 - 6);
        const end = new Date(today); end.setDate(end.getDate() - i * 7);
        weeks.push({ start, end, count: 0 });
    }
    cards.forEach(c => {
        if (!c.created_at) return;
        const d = new Date(c.created_at);
        const w = weeks.find(w => d >= w.start && d <= new Date(w.end.getTime() + 86399999));
        if (w) w.count++;
    });
    return weeks;
}
const shortDate = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function InsightsModal({ cards, T, onClose }) {
    const total = cards.length;
    const statusCounts = COLUMNS.map(col => ({ col, count: cards.filter(c => c.status === col.id).length }));
    const maxStatus = Math.max(1, ...statusCounts.map(s => s.count));

    const weeks = weeklyActivity(cards);
    const maxWeek = Math.max(1, ...weeks.map(w => w.count));

    const content = (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
            <div className="modal-box" style={{ maxWidth: 560 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: "#ede9fe", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>📊</div>
                        <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: T.text }}>Insights</span>
                    </div>
                    <button onClick={onClose} className="btn-icon" style={{ width: 32, height: 32, fontSize: 15 }}>✕</button>
                </div>

                <div className="label" style={{ marginBottom: 10 }}>Application Funnel</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 24 }}>
                    {statusCounts.map(({ col, count }) => {
                        const pct = total ? Math.round((count / total) * 100) : 0;
                        const widthPct = (count / maxStatus) * 100;
                        return (
                            <div key={col.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <div style={{ width: 104, flexShrink: 0, fontSize: 12, fontWeight: 600, color: T.text, display: "flex", alignItems: "center", gap: 5, overflow: "hidden" }}>
                                    <span>{col.emoji}</span><span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{col.label}</span>
                                </div>
                                <div title={`${count} of ${total} application${total === 1 ? "" : "s"} (${pct}%)`}
                                    style={{ flex: 1, height: 16, background: T.divider, borderRadius: 4, overflow: "hidden" }}>
                                    <div style={{
                                        width: `${widthPct}%`, minWidth: count > 0 ? 4 : 0, height: "100%",
                                        background: col.color, borderRadius: "0 4px 4px 0", transition: "width 0.4s ease",
                                    }} />
                                </div>
                                <div style={{ width: 26, textAlign: "right", flexShrink: 0, fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 14, color: T.text }}>
                                    {count}
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className="label" style={{ marginBottom: 10 }}>Weekly Activity (applications added)</div>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 90 }}>
                    {weeks.map((w, i) => {
                        const h = Math.round((w.count / maxWeek) * 64);
                        return (
                            <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                                <div style={{ fontSize: 10, fontWeight: 700, color: T.text, minHeight: 12 }}>{w.count > 0 ? w.count : ""}</div>
                                <div
                                    title={`${shortDate(w.start)} – ${shortDate(w.end)}: ${w.count} added`}
                                    style={{
                                        width: "100%", height: Math.max(h, w.count > 0 ? 4 : 2),
                                        background: w.count > 0 ? "#635bff" : T.divider,
                                        borderRadius: "4px 4px 0 0",
                                    }}
                                />
                                {(i === 0 || i === weeks.length - 1) && (
                                    <div style={{ fontSize: 9, color: "#a5b4fc", fontWeight: 600 }}>{shortDate(w.start)}</div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
    return ReactDOM.createPortal(content, document.body);
}

function ImportPreviewModal({ rows, skipped, dates, onSwitchDates, onToggle, onSetAllDup, onConfirm, onCancel, importing, T }) {
    const dupCount = rows.filter(r => r._dup).length;
    const includeCount = rows.filter(r => r._include).length;
    const warningCount = rows.filter(r => r._warnings.length > 0).length;

    const linkBtn = (onClick, label) => (
        <button type="button" onClick={onClick} style={{
            background: T.tagBg, border: `1px solid ${T.tagBorder}`, borderRadius: 8,
            padding: "5px 10px", fontSize: 11.5, fontWeight: 700, color: "#635bff", cursor: "pointer",
        }}>{label}</button>
    );

    const content = (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onCancel()}>
            <div className="modal-box" style={{ maxWidth: 640 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                            <div style={{ width: 36, height: 36, borderRadius: 10, background: "#ede9fe", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>📥</div>
                            <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: T.text }}>Import Preview</span>
                        </div>
                        <div style={{ fontSize: 12, color: "#a5b4fc", marginLeft: 46 }}>
                            {rows.length} job{rows.length === 1 ? "" : "s"} found
                            {dupCount > 0 && ` · ${dupCount} possible duplicate${dupCount === 1 ? "" : "s"}`}
                            {skipped > 0 && ` · ${skipped} row${skipped === 1 ? "" : "s"} skipped (missing Company/Role)`}
                        </div>
                    </div>
                    <button onClick={onCancel} className="btn-icon" style={{ width: 32, height: 32, fontSize: 15 }}>✕</button>
                </div>

                {dupCount > 0 && (
                    <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                        {linkBtn(() => onSetAllDup(true), `Include all ${dupCount} duplicates`)}
                        {linkBtn(() => onSetAllDup(false), `Exclude all duplicates`)}
                    </div>
                )}

                {dates.ambiguous && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12, fontSize: 12, color: T.textSec }}>
                        <span>Dates like 05/08/2027 are read as <strong style={{ color: T.text }}>{dates.order === "dmy" ? "day/month" : "month/day"}</strong>.</span>
                        {linkBtn(onSwitchDates, `Use ${dates.order === "dmy" ? "month/day" : "day/month"} instead`)}
                    </div>
                )}
                {warningCount > 0 && (
                    <div style={{ marginBottom: 12, fontSize: 12, fontWeight: 600, color: "#b45309" }}>
                        ⚠ {warningCount} row{warningCount === 1 ? " has" : "s have"} something that couldn't be read — see below.
                    </div>
                )}

                <div style={{ maxHeight: 360, overflowY: "auto", border: `1px solid ${T.divider}`, borderRadius: 12 }}>
                    {rows.map(r => (
                        <label key={r._rowId} style={{
                            display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
                            borderBottom: `1px solid ${T.divider}`, cursor: "pointer",
                            background: r._dup ? "rgba(245,158,11,0.07)" : "transparent",
                        }}>
                            <input type="checkbox" checked={r._include} onChange={() => onToggle(r._rowId)} style={{ flexShrink: 0, width: 15, height: 15, cursor: "pointer" }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 13, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                    {r.company} <span style={{ fontWeight: 500, color: "#6366f1" }}>— {r.role}</span>
                                </div>
                                <div style={{ fontSize: 11, color: "#a5b4fc", marginTop: 1 }}>
                                    {COLUMNS.find(c => c.id === r.status).label}{r.location ? ` · ${r.location}` : ""}{r.deadline ? ` · due ${r.deadline}` : ""}{r.dateApplied ? ` · applied ${r.dateApplied}` : ""}{r.attachments.length > 0 ? ` · 📎 ${r.attachments.length}` : ""}
                                </div>
                                {r._warnings.map((w, i) => (
                                    <div key={i} style={{ fontSize: 11, color: "#b45309", marginTop: 2 }}>⚠ {w}</div>
                                ))}
                            </div>
                            {r._dup && <span className="tag" style={{ background: "#fef3c7", color: "#b45309", border: "1px solid #fde68a", flexShrink: 0 }}>⚠ {r._dup}</span>}
                        </label>
                    ))}
                </div>

                <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                    <button className="cancel-btn" onClick={onCancel}>Cancel</button>
                    <button className="save-btn" onClick={onConfirm} disabled={importing || includeCount === 0}>
                        {importing ? "⏳ Importing…" : `Import ${includeCount} Job${includeCount === 1 ? "" : "s"}`}
                    </button>
                </div>
            </div>
        </div>
    );
    return ReactDOM.createPortal(content, document.body);
}

/* ─── MAIN BOARD PAGE ─── */
export default function BoardPage({ onOpenAdmin, onOpenAgents }) {
    const { user, signOut, isAdmin } = useAuth();

    const [cards, setCards] = useState([]);
    const [loadingCards, setLoadingCards] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [editCard, setEditCard] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [dragId, setDragId] = useState(null);
    const [dragOver, setDragOver] = useState(null);
    const [search, setSearch] = useState("");
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [filterStatus, setFilterStatus] = useState(null); // null = show all
    const [sortBy, setSortBy] = useState("newest"); // "newest" | "deadline" | "company"

    const [attachmentSlots, setAttachmentSlots] = useState([{ label: "Resume", existingUrl: "", file: null }]);
    const [jobLinks, setJobLinks] = useState([""]);
    const [darkMode, setDarkMode] = useState(() => localStorage.getItem("jt-dark") === "1");

    const [duplicateWarning, setDuplicateWarning] = useState(false);
    const [showInsights, setShowInsights] = useState(false);
    const [viewCard, setViewCard] = useState(null);
    const [reminderDismissed, setReminderDismissed] = useState(false);
    const [notifPermission, setNotifPermission] = useState(() => (typeof Notification !== "undefined" ? Notification.permission : "unsupported"));
    const [selectMode, setSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [importRows, setImportRows] = useState(null); // null = modal closed
    const [importSkipped, setImportSkipped] = useState(0);
    const [importing, setImporting] = useState(false);
    const importInputRef = useRef(null);
    const [importFile, setImportFile] = useState(null); // parsed sheet, kept so dates can be re-read
    const [importDates, setImportDates] = useState({ order: "dmy", ambiguous: false });
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const savedSnapshot = useRef("");
    const deletingIds = useRef(new Set()); // deletes in progress, so a refresh can't bring them back
    const toastId = useRef(0);

    const showToast = (msg) => setToast({ id: ++toastId.current, message: msg });
    const showUndoToast = (msg, onAction) => setToast({ id: ++toastId.current, message: msg, actionLabel: "Undo", onAction });

    const T = {
        text:      darkMode ? "#e8e6ff" : "#1e1b4b",
        textSec:   darkMode ? "#9ca3af" : "#6b7280",
        headerBg:  darkMode ? "rgba(13,13,26,0.9)"  : "rgba(255,255,255,0.72)",
        colBg:     darkMode ? "rgba(26,24,48,0.55)"  : "rgba(255,255,255,0.4)",
        colBorder: darkMode ? "rgba(99,91,255,0.13)" : "rgba(99,91,255,0.07)",
        pillBg:    darkMode ? "rgba(26,24,48,0.85)"  : "rgba(255,255,255,0.8)",
        divider:   darkMode ? "rgba(99,91,255,0.14)" : "#f3f4f6",
        tagBg:     darkMode ? "#13111f"  : "#f8fafc",
        tagText:   darkMode ? "#a5b4fc"  : "#334155",
        tagBorder: darkMode ? "rgba(99,91,255,0.2)"  : "#e2e8f0",
        sortBg:    darkMode ? "rgba(26,24,48,0.8)"   : "rgba(255,255,255,0.8)",
    };

    const styleRef = useRef(null);

    /* Inject styles once */
    useEffect(() => {
        const el = document.createElement("style");
        el.textContent = GLOBAL_CSS;
        document.head.appendChild(el);
        styleRef.current = el;
        return () => el.remove();
    }, []);

    /* Sync dark mode to <html> and localStorage */
    useEffect(() => {
        document.documentElement.setAttribute("data-theme", darkMode ? "dark" : "light");
        localStorage.setItem("jt-dark", darkMode ? "1" : "0");
    }, [darkMode]);

    /* ── Load cards from Supabase ── */
    // Depend on the id, not the user object: Supabase hands us a new object each time
    // the tab regains focus, which used to blank and reload the whole board.
    const userId = user?.id;
    const loadCards = useCallback(async () => {
        const { data, error } = await supabase
            .from("internship_cards")
            .select("*")
            .order("created_at", { ascending: true });
        if (error) showToast("❌ Couldn't load your applications: " + error.message);
        else setCards(data.filter(c => !deletingIds.current.has(c.id)));
        setLoadingCards(false);
    }, []);

    useEffect(() => {
        if (!userId) return;
        setLoadingCards(true);
        loadCards();
        // Catch up quietly on anything missed while the tab was in the background.
        const onVisible = () => { if (document.visibilityState === "visible") loadCards(); };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
    }, [userId, loadCards]);

    /* ── Real-time subscription ── */
    useEffect(() => {
        if (!userId) return;
        const channel = supabase
            .channel("internship_cards_changes")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "internship_cards", filter: `user_id=eq.${userId}` },
                (payload) => {
                    if (payload.eventType === "INSERT") {
                        setCards(prev => mergeCards(prev, [payload.new]));
                    } else if (payload.eventType === "UPDATE") {
                        setCards(prev => prev.map(c => c.id === payload.new.id ? payload.new : c));
                    } else if (payload.eventType === "DELETE") {
                        setCards(prev => prev.filter(c => c.id !== payload.old.id));
                    }
                }
            )
            .subscribe();

        return () => supabase.removeChannel(channel);
    }, [userId]);

    /* Keep the open detail view in sync if the card changes elsewhere (e.g. another tab) */
    useEffect(() => {
        if (!viewCard) return;
        const latest = cards.find(c => c.id === viewCard.id);
        if (latest && latest !== viewCard) setViewCard(latest);
        if (!latest) setViewCard(null);
    }, [cards, viewCard]);

    /* Closing the form asks first if there are unsaved changes */
    const closeForm = () => {
        if (saving) return;
        setDuplicateWarning(false);
        if (formSnapshot(form, attachmentSlots, jobLinks) !== savedSnapshot.current) setConfirmDiscard(true);
        else setShowModal(false);
    };

    /* Keyboard shortcuts (re-attached each render so they always see current state) */
    useEffect(() => {
        const fn = e => {
            if (e.key === "Escape") {
                // Close only the top-most window
                if (confirmDiscard) setConfirmDiscard(false);
                else if (duplicateWarning) setDuplicateWarning(false);
                else if (deleteTarget) setDeleteTarget(null);
                else if (showModal) closeForm();
                else if (importRows) { if (!importing) setImportRows(null); }
                else if (showInsights) setShowInsights(false);
                else if (viewCard) setViewCard(null);
                else if (selectMode) exitSelectMode();
                return;
            }
            // Press 'N' to open the Add form — not while typing or when a window is open
            const busy = showModal || deleteTarget || importRows || showInsights || viewCard || selectMode;
            const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
            if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey && !e.altKey && !busy && !typing) openAdd();
        };
        window.addEventListener("keydown", fn);
        return () => window.removeEventListener("keydown", fn);
    });

    /* CSV Export */
    const exportCSV = useCallback(() => {
        const csv = cardsToCSV(cards);
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a"); a.href = url;
        a.download = `jobtrack-export-${new Date().toISOString().slice(0,10)}.csv`;
        a.click(); URL.revokeObjectURL(url);
        showToast("📥 Exported to CSV!");
    }, [cards]);

    /* ── Import from Excel/CSV ── */
    const handleImportFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;

        try {
            const sheet = await parseImportFile(file);
            if (sheet.dataRows.length === 0) { showToast("⚠️ No rows found in file"); return; }

            const result = buildImportRows({ ...sheet, cards });
            if (!result) {
                showToast("❌ Couldn't find Company/Role columns — check the file's headers");
                return;
            }
            if (result.rows.length === 0) { showToast("❌ No valid rows (need Company + Role)"); return; }
            setImportFile(sheet);
            setImportDates({ order: result.dateOrder, ambiguous: result.ambiguousDates });
            setImportSkipped(result.skipped);
            setImportRows(result.rows);
        } catch (err) {
            showToast("❌ Couldn't read file: " + err.message);
        }
    };

    /* Re-read "05/08/2027"-style dates the other way round, keeping the ticked rows */
    const switchImportDates = () => {
        const order = importDates.order === "dmy" ? "mdy" : "dmy";
        const { rows } = buildImportRows({ ...importFile, cards, dateOrder: order });
        setImportDates(d => ({ ...d, order }));
        setImportRows(prev => rows.map((r, i) => ({ ...r, _include: prev[i]._include })));
    };

    const toggleImportRow = (rowId) => setImportRows(prev => prev.map(r => r._rowId === rowId ? { ...r, _include: !r._include } : r));
    const setAllImportDup = (include) => setImportRows(prev => prev.map(r => r._dup ? { ...r, _include: include } : r));

    const confirmImport = async () => {
        const selected = importRows.filter(r => r._include);
        if (selected.length === 0) { setImportRows(null); return; }
        setImporting(true);
        const now = new Date().toISOString();
        const payloads = selected.map(r => {
            // "Date Applied" from the sheet becomes the card's created_at, so imported
            // history keeps its real date instead of showing today as "date added".
            const appliedAt = r.dateApplied ? new Date(r.dateApplied + "T12:00:00").toISOString() : now;
            return {
                company: r.company,
                role: r.role,
                location: r.location || null,
                deadline: r.deadline || null,
                salary: r.salary || null,
                notes: r.notes || null,
                status: r.status,
                attachments: r.attachments,
                job_links: r.job_links,
                resume_url: r.attachments.find(a => a.label === "Resume")?.url || null,
                job_link: r.job_links[0] || null,
                tags: r.tags,
                status_history: [{ status: r.status, changed_at: appliedAt }],
                logo: firstLetter(r.company),
                created_at: appliedAt,
                user_id: user.id,
            };
        });

        const { data, error } = await supabase.from("internship_cards").insert(payloads).select();
        setImporting(false);
        if (error) { showToast("❌ Import failed: " + error.message); return; }
        setCards(prev => mergeCards(prev, data));

        const skippedDup = importRows.length - selected.length;
        showToast(`📥 Imported ${selected.length} job${selected.length === 1 ? "" : "s"}` + (skippedDup ? ` · ${skippedDup} skipped` : ""));
        setImportRows(null);
    };

    /* ── Derived state ── */
    const sortCards = useCallback((arr) => {
        if (sortBy === "company") return [...arr].sort((a, b) => a.company.localeCompare(b.company));
        if (sortBy === "deadline") return [...arr].sort((a, b) => {
            if (!a.deadline && !b.deadline) return 0;
            if (!a.deadline) return 1;
            if (!b.deadline) return -1;
            return new Date(a.deadline) - new Date(b.deadline);
        });
        // newest first (default)
        return [...arr].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }, [sortBy]);

    const filtered = sortCards(cards.filter(c =>
        (!search ||
        c.company.toLowerCase().includes(search.toLowerCase()) ||
        c.role.toLowerCase().includes(search.toLowerCase()) ||
        (c.location || "").toLowerCase().includes(search.toLowerCase()))
    ));
    const total = cards.length;
    const responseRate = total ? Math.round((cards.filter(c => ["interview", "offer"].includes(c.status)).length / total) * 100) : 0;
    const statMap = Object.fromEntries(COLUMNS.map(col => [col.id, cards.filter(c => c.status === col.id).length]));
    const visibleColumns = filterStatus ? COLUMNS.filter(c => c.id === filterStatus) : COLUMNS;
    // Bulk actions only ever touch cards that are on screen right now.
    const visibleCards = filterStatus ? filtered.filter(c => c.status === filterStatus) : filtered;
    const selectedCards = visibleCards.filter(c => selectedIds.has(c.id));
    const dueSoonCards = cards.filter(c => {
        if (c.status === "offer" || c.status === "rejected") return false;
        const d = daysLeft(c.deadline);
        return d !== null && d >= 0 && d <= 3;
    });

    /* Browser notification for upcoming deadlines — at most once per day */
    useEffect(() => {
        if (notifPermission !== "granted" || dueSoonCards.length === 0) return;
        const today = new Date().toISOString().slice(0, 10);
        if (localStorage.getItem("jt-last-notified") === today) return;
        localStorage.setItem("jt-last-notified", today);
        new Notification("JobTrack — deadlines coming up", {
            body: `${dueSoonCards.length} application${dueSoonCards.length === 1 ? "" : "s"} due within 3 days.`,
            icon: "/icon-192.png",
        });
    }, [dueSoonCards.length, notifPermission]);

    const enableReminders = () => {
        if (typeof Notification === "undefined") return;
        Notification.requestPermission().then(setNotifPermission);
    };

    /* ── Open modal helpers ── */
    const openForm = (cardId, nextForm, slots, links) => {
        setForm(nextForm);
        setEditCard(cardId);
        setAttachmentSlots(slots);
        setJobLinks(links);
        savedSnapshot.current = formSnapshot(nextForm, slots, links);
        setDuplicateWarning(false);
        setShowModal(true);
    };
    const openAdd = (status = "saved") => openForm(null, { ...EMPTY_FORM, status }, newSlots(), [""]);
    const openEdit = (card) => {
        const text = Object.fromEntries(["location", "deadline", "salary", "notes"].map(k => [k, card[k] || ""]));
        const atts = card.attachments?.length > 0 ? card.attachments : card.resume_url ? [{ label: "Resume", url: card.resume_url }] : [];
        const links = card.job_links?.length > 0 ? card.job_links : [card.job_link || ""];
        openForm(
            card.id,
            { ...card, ...text, tags: card.tags || [] },
            atts.length > 0 ? atts.map(a => ({ label: a.label, existingUrl: a.url, file: null })) : newSlots(),
            links,
        );
    };

    /* ── CRUD: Save ── */
    const handleSave = async (force = false) => {
        if (!form.company.trim() || !form.role.trim()) return;

        const typedLinks = jobLinks.map(l => l.trim()).filter(Boolean);
        const finalJobLinks = typedLinks.map(normalizeUrl);
        const badLink = typedLinks.find((_, i) => !finalJobLinks[i]);
        if (badLink) { showToast(`❌ "${badLink}" isn't a web address`); return; }

        if (!editCard && force !== true) {
            const isDup = cards.some(c =>
                c.company.trim().toLowerCase() === form.company.trim().toLowerCase() &&
                c.role.trim().toLowerCase() === form.role.trim().toLowerCase()
            );
            if (isDup) { setDuplicateWarning(true); return; }
        }
        setDuplicateWarning(false);
        setSaving(true);

        // Upload any new files in attachment slots
        const finalAttachments = [];
        for (let i = 0; i < attachmentSlots.length; i++) {
            const slot = attachmentSlots[i];
            if (slot.file) {
                const ext = slot.file.name.split(".").pop();
                const fileName = `${user.id}-${slot.label.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}-${i}.${ext}`;
                const { error: uploadError } = await supabase.storage
                    .from("resumes")
                    .upload(fileName, slot.file, { upsert: true });
                if (uploadError) {
                    showToast("❌ Upload failed: " + uploadError.message);
                    setSaving(false);
                    return;
                }
                const { data } = supabase.storage.from("resumes").getPublicUrl(fileName);
                if (data?.publicUrl) finalAttachments.push({ label: slot.label, url: data.publicUrl });
            } else if (slot.existingUrl) {
                finalAttachments.push({ label: slot.label, url: slot.existingUrl });
            }
        }

        const now = new Date().toISOString();

        // Build status_history
        let statusHistory;
        if (editCard) {
            const existing = cards.find(c => c.id === editCard);
            const prev = existing?.status_history || [];
            const lastStatus = prev.length > 0 ? prev[prev.length - 1].status : null;
            statusHistory = lastStatus !== form.status
                ? [...prev, { status: form.status, changed_at: now }]
                : prev;
        } else {
            statusHistory = [{ status: form.status, changed_at: now }];
        }

        const logo = firstLetter(form.company);
        const payload = {
            company: form.company.trim(),
            role: form.role.trim(),
            location: form.location || null,
            deadline: form.deadline || null,
            salary: form.salary || null,
            notes: form.notes || null,
            status: form.status,
            attachments: finalAttachments,
            job_links: finalJobLinks,
            resume_url: finalAttachments.find(a => a.label === "Resume")?.url || null,
            job_link: finalJobLinks[0] || null,
            tags: form.tags || [],
            status_history: statusHistory,
            logo,
            user_id: user.id,
        };

        const table = supabase.from("internship_cards");
        const { data, error } = await (editCard ? table.update(payload).eq("id", editCard) : table.insert([payload])).select();
        setSaving(false);
        if (error) { showToast("❌ Error: " + error.message); return; }
        if (data.length === 0) { showToast("❌ This application was deleted, so it couldn't be updated"); return; }
        setCards(prev => mergeCards(prev, data));
        showToast(editCard ? "✅ Application updated!" : "🎉 Application added!");
        setShowModal(false);
    };

    /* ── CRUD: Delete ──
       Deletes straight away, so closing the page can't bring the card back.
       Undo puts the same row back, with its original id and dates. */
    const removeCards = async (removed, label) => {
        const ids = removed.map(c => c.id);
        ids.forEach(id => deletingIds.current.add(id));
        setCards(prev => prev.filter(c => !ids.includes(c.id)));
        const request = supabase.from("internship_cards").delete().in("id", ids).then(({ error }) => error);

        showUndoToast(`🗑 Removed ${label}`, async () => {
            if (await request) return; // the delete failed, so the cards are already back
            const { error } = await supabase.from("internship_cards").insert(removed);
            if (error) showToast("❌ Couldn't undo: " + error.message);
            else setCards(prev => mergeCards(prev, removed));
        });

        const error = await request;
        ids.forEach(id => deletingIds.current.delete(id));
        if (error) {
            setCards(prev => mergeCards(prev, removed));
            showToast(`❌ Couldn't remove ${label}: ${error.message}`);
        }
    };

    const confirmDelete = () => {
        if (!deleteTarget) return;
        setDeleteTarget(null);
        removeCards([deleteTarget], deleteTarget.company);
    };

    /* ── Bulk select actions ── */
    const toggleSelect = (id) => setSelectedIds(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });
    const selectAll = () => setSelectedIds(new Set(visibleCards.map(c => c.id)));
    const clearSelection = () => setSelectedIds(new Set());
    const exitSelectMode = () => { setSelectMode(false); setSelectedIds(new Set()); };

    const bulkDelete = () => {
        if (selectedCards.length === 0) return;
        exitSelectMode();
        removeCards(selectedCards, `${selectedCards.length} application${selectedCards.length === 1 ? "" : "s"}`);
    };

    /* ── Move cards to another column (drag & drop, or in bulk) ──
       Shows the move immediately and puts back any card the server didn't save. */
    const moveCards = async (targets, status) => {
        const now = new Date().toISOString();
        const moved = targets.map(c => {
            const history = c.status_history?.length > 0 ? c.status_history : [{ status: c.status, changed_at: c.created_at || now }];
            return { ...c, status, status_history: [...history, { status, changed_at: now }] };
        });
        setCards(prev => prev.map(c => moved.find(m => m.id === c.id) || c));

        const results = await Promise.all(moved.map(m =>
            supabase.from("internship_cards").update({ status, status_history: m.status_history }).eq("id", m.id)
        ));
        const failed = targets.filter((_, i) => results[i].error);
        if (failed.length > 0) {
            setCards(prev => prev.map(c => failed.find(f => f.id === c.id) || c));
            showToast(`❌ Couldn't move ${failed.length === 1 ? failed[0].company : `${failed.length} applications`} — check your connection and try again`);
        }
        return failed.length === 0;
    };

    const bulkMoveTo = async (status) => {
        const targets = selectedCards.filter(c => c.status !== status);
        exitSelectMode();
        if (targets.length === 0) return;
        if (await moveCards(targets, status)) {
            showToast(`↪ Moved ${targets.length} application${targets.length === 1 ? "" : "s"} to ${COLUMNS.find(c => c.id === status)?.label}`);
        }
    };

    const endDrag = () => { setDragId(null); setDragOver(null); };
    const handleDrop = (colId) => {
        const card = cards.find(c => c.id === dragId);
        endDrag();
        if (card && card.status !== colId) moveCards([card], colId);
    };

    /* ── Sign out ── */
    const handleSignOut = async () => {
        await signOut();
    };

    return (
        <div className="app-bg">

            {/* HEADER */}
            <header style={{
                background: T.headerBg, backdropFilter: "blur(16px)",
                borderBottom: "1px solid rgba(99,91,255,0.08)",
                padding: "22px 32px 18px", position: "sticky", top: 0, zIndex: 100,
                boxShadow: "0 4px 24px rgba(99,91,255,0.07)",
            }}>
                <div style={{ maxWidth: 1400, margin: "0 auto" }}>
                    <div className="header-container">

                        {/* Logo */}
                        <div className="header-logo-wrap" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div style={{ width: 44, height: 44, borderRadius: 14, background: "linear-gradient(135deg,#635bff 0%,#818cf8 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, boxShadow: "0 4px 14px rgba(99,91,255,0.3)" }}>🎓</div>
                            <div>
                                <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 24, color: T.text, letterSpacing: "-0.5px" }}>JobTrack</div>
                                <div style={{ fontSize: 12, color: "#a5b4fc", marginTop: 1, fontWeight: 500 }}>Your Job Command Center</div>
                            </div>
                        </div>

                        {/* Right controls */}
                        <div className="header-actions">
                            {/* Real-time indicator */}
                            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: T.textSec, fontWeight: 500 }}>
                                <span className="realtime-dot" />
                                Live
                            </div>

                            <input className="search-input" placeholder="🔍  Search company, role or city…" value={search} onChange={e => setSearch(e.target.value)} />

                            {/* Sort selector */}
                            <select
                                value={sortBy} onChange={e => setSortBy(e.target.value)}
                                style={{
                                    background: T.sortBg, border: "1.5px solid rgba(99,91,255,0.15)",
                                    borderRadius: 12, padding: "9px 12px", color: T.text, fontSize: 13,
                                    fontFamily: "'Plus Jakarta Sans', sans-serif", outline: "none",
                                    cursor: "pointer", fontWeight: 600,
                                }}
                            >
                                <option value="newest">🕐 Newest</option>
                                <option value="deadline">⏰ By Deadline</option>
                                <option value="company">🔤 By Company</option>
                            </select>

                            {/* CSV Export */}
                            <button onClick={exportCSV} title="Export to CSV" style={{
                                background: T.sortBg, border: "1.5px solid rgba(99,91,255,0.15)",
                                borderRadius: 12, padding: "9px 14px", fontWeight: 600, cursor: "pointer",
                                fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 13, color: "#6366f1",
                                whiteSpace: "nowrap", transition: "background 0.15s",
                            }}>📥 Export</button>

                            {/* Excel/CSV Import */}
                            <input
                                ref={importInputRef} type="file" accept=".xlsx,.xls,.csv"
                                onChange={handleImportFile} style={{ display: "none" }}
                            />
                            <button onClick={() => importInputRef.current?.click()} title="Import jobs from Excel/CSV" style={{
                                background: T.sortBg, border: "1.5px solid rgba(99,91,255,0.15)",
                                borderRadius: 12, padding: "9px 14px", fontWeight: 600, cursor: "pointer",
                                fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 13, color: "#6366f1",
                                whiteSpace: "nowrap", transition: "background 0.15s",
                            }}>📁 Import</button>

                            {/* Insights */}
                            <button onClick={() => setShowInsights(true)} title="View application insights" style={{
                                background: T.sortBg, border: "1.5px solid rgba(99,91,255,0.15)",
                                borderRadius: 12, padding: "9px 14px", fontWeight: 600, cursor: "pointer",
                                fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 13, color: "#6366f1",
                                whiteSpace: "nowrap", transition: "background 0.15s",
                            }}>📊 Insights</button>

                            {/* Agents (invite-only) */}
                            {onOpenAgents && (
                                <button onClick={onOpenAgents} title="Update your board from your emails" style={{
                                    background: T.sortBg, border: "1.5px solid rgba(99,91,255,0.15)",
                                    borderRadius: 12, padding: "9px 14px", fontWeight: 600, cursor: "pointer",
                                    fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 13, color: "#6366f1",
                                    whiteSpace: "nowrap", transition: "background 0.15s",
                                }}>🤖 Agents</button>
                            )}

                            {/* Bulk select toggle */}
                            <button
                                onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                                title={selectMode ? "Exit select mode" : "Select multiple applications"}
                                style={{
                                    background: selectMode ? "#635bff" : T.sortBg,
                                    border: `1.5px solid ${selectMode ? "#635bff" : "rgba(99,91,255,0.15)"}`,
                                    borderRadius: 12, padding: "9px 14px", fontWeight: 600, cursor: "pointer",
                                    fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: 13,
                                    color: selectMode ? "#fff" : "#6366f1",
                                    whiteSpace: "nowrap", transition: "background 0.15s",
                                }}
                            >{selectMode ? "✕ Cancel" : "☑️ Select"}</button>

                            {/* Dark mode toggle */}
                            <button
                                onClick={() => setDarkMode(d => !d)}
                                title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                                style={{
                                    background: T.sortBg, border: "1.5px solid rgba(99,91,255,0.15)",
                                    borderRadius: 10, padding: "8px 12px", fontSize: 16,
                                    cursor: "pointer", lineHeight: 1, transition: "all 0.2s",
                                }}
                            >{darkMode ? "☀️" : "🌙"}</button>

                            <button className="add-btn" onClick={() => openAdd()}>+ Add <span style={{opacity:0.7, fontSize:11, fontWeight:500}}>(N)</span></button>

                            {isAdmin && (
                                <button onClick={onOpenAdmin} style={{
                                    background: "#1e293b", color: "#fff", border: "none", borderRadius: 12,
                                    padding: "10px 18px", fontWeight: 700, cursor: "pointer",
                                    fontFamily: "'Syne', sans-serif", fontSize: 14, whiteSpace: "nowrap",
                                    boxShadow: "0 4px 16px rgba(30,39,59,0.25)"
                                }}>🛡️ Admin Dashboard</button>
                            )}

                            {/* User info + sign out */}
                            <div className="user-info-wrap" style={{ display: "flex", alignItems: "center", gap: 10, width: "100%" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <div style={{ width: 34, height: 34, borderRadius: 12, background: "#e0e7ff", color: "#4f46e5", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 14 }}>
                                        {(user?.user_metadata?.full_name || user?.email || "?")[0].toUpperCase()}
                                    </div>
                                    <div style={{ textAlign: "left", display: "flex", flexDirection: "column", gap: 1 }}>
                                        <span style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{user?.user_metadata?.full_name || "User"}</span>
                                        <span style={{ fontSize: 10, color: "#a5b4fc" }}>{user?.email}</span>
                                    </div>
                                </div>
                                <button className="signout-btn" onClick={handleSignOut} title="Sign out" style={{ marginLeft: "auto" }}>
                                    👋 Sign Out
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Stats row */}
                    <div className="stats-row">
                        {COLUMNS.map(col => {
                            const active = filterStatus === col.id;
                            return (
                            <div key={col.id} className="stat-pill"
                                onClick={() => setFilterStatus(active ? null : col.id)}
                                title={active ? "Click to show all" : `Filter to ${col.label} only`}
                                style={{
                                    borderColor: active ? col.color : `${col.color}20`,
                                    background: active ? col.pastel : T.pillBg,
                                    cursor: "pointer",
                                    boxShadow: active ? `0 0 0 2px ${col.color}55, 0 2px 8px ${col.color}22` : undefined,
                                    transform: active ? "translateY(-2px)" : undefined,
                                }}
                            >
                                <span style={{ width: 24, height: 24, borderRadius: 8, background: col.pastel, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{col.emoji}</span>
                                <span style={{ fontSize: 12, color: active ? col.text : T.textSec, fontWeight: active ? 700 : 500 }}>{col.label}</span>
                                <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: col.color }}>{statMap[col.id]}</span>
                            </div>
                        );})}
                        <div className="stats-right">
                            <div className="stat-pill" style={{ borderColor: "rgba(16,185,129,0.2)", background: "rgba(16,185,129,0.06)" }}>
                                <span style={{ fontSize: 16 }}>📊</span>
                                <span style={{ fontSize: 12, color: T.textSec, fontWeight: 500 }}>Response Rate</span>
                                <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: "#10B981" }}>{responseRate}%</span>
                            </div>
                            <div className="stat-pill" style={{ borderColor: "rgba(99,91,255,0.15)", background: "rgba(99,91,255,0.05)" }}>
                                <span style={{ fontSize: 16 }}>📋</span>
                                <span style={{ fontSize: 12, color: T.textSec, fontWeight: 500 }}>Total</span>
                                <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: "#635bff" }}>{total}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            {/* BOARD */}
            <main style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px 48px", overflowX: "auto" }}>
                {loadingCards ? (
                    /* Skeleton */
                    <div style={{ display: "flex", gap: 14, minWidth: 980 }}>
                        {COLUMNS.map(col => (
                            <div key={col.id} style={{ flex: 1, minWidth: 205 }}>
                                <div style={{ background: col.pastel, borderRadius: 13, padding: "9px 12px", marginBottom: 11, height: 44 }} />
                                <div className="skeleton" />
                                <div className="skeleton" style={{ opacity: 0.6 }} />
                            </div>
                        ))}
                    </div>
                ) : (
                    <>
                    {dueSoonCards.length > 0 && !reminderDismissed && (
                        <div style={{
                            display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                            background: "#fff7ed", border: "1.5px solid #fde68a", borderRadius: 14,
                            padding: "10px 16px", marginBottom: 14, fontSize: 13, color: "#92400e", fontWeight: 600,
                        }}>
                            <span>⏰ {dueSoonCards.length} application{dueSoonCards.length === 1 ? "" : "s"} due within 3 days: {dueSoonCards.slice(0, 3).map(c => c.company).join(", ")}{dueSoonCards.length > 3 ? "…" : ""}</span>
                            {notifPermission === "default" && (
                                <button onClick={enableReminders} style={{ background: "#fde68a", border: "none", borderRadius: 8, padding: "4px 10px", fontSize: 12, fontWeight: 700, color: "#92400e", cursor: "pointer" }}>
                                    🔔 Enable notifications
                                </button>
                            )}
                            <button onClick={() => setReminderDismissed(true)} style={{ background: "none", border: "none", color: "#92400e", cursor: "pointer", marginLeft: "auto", fontWeight: 700 }}>✕</button>
                        </div>
                    )}
                    {filterStatus && (
                        <div style={{ textAlign: "center", marginBottom: 12, fontSize: 13, color: "#6366f1", fontWeight: 600 }}>
                            Showing <strong>{COLUMNS.find(c => c.id === filterStatus)?.label}</strong> only ·{" "}
                            <button onClick={() => setFilterStatus(null)} style={{ background: "none", border: "none", color: "#6366f1", cursor: "pointer", fontWeight: 700, textDecoration: "underline", fontSize: 13 }}>Show all</button>
                        </div>
                    )}
                    <div style={{ display: "flex", gap: 14, minWidth: filterStatus ? 400 : 980 }}>
                        {visibleColumns.map(col => {
                            const colCards = filtered.filter(c => c.status === col.id);
                            const isOver = dragOver === col.id;
                            return (
                                <div key={col.id}
                                    onDragOver={e => { e.preventDefault(); setDragOver(col.id); }}
                                    onDragLeave={() => setDragOver(null)}
                                    onDrop={() => handleDrop(col.id)}
                                    style={{
                                        flex: 1, minWidth: 205,
                                        background: isOver ? col.pastel : T.colBg,
                                        border: `1.5px solid ${isOver ? col.color + "50" : T.colBorder}`,
                                        borderRadius: 20, padding: "12px 10px",
                                        backdropFilter: "blur(6px)",
                                        transition: "background 0.2s, border-color 0.2s",
                                        boxShadow: isOver ? `0 0 0 3px ${col.color}22, 0 8px 30px ${col.color}14` : "0 2px 12px rgba(99,91,255,0.04)",
                                    }}
                                >
                                    <div style={{ background: col.pastel, border: `1.5px solid ${col.border}`, borderRadius: 13, padding: "9px 12px", marginBottom: 11, display: "flex", alignItems: "center", gap: 8 }}>
                                        <span style={{ fontSize: 16 }}>{col.emoji}</span>
                                        <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 700, fontSize: 13, color: col.text }}>{col.label}</span>
                                        <span style={{ marginLeft: "auto", background: col.color, color: "#fff", borderRadius: 99, minWidth: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800, padding: "0 6px", boxShadow: `0 2px 8px ${col.color}44` }}>
                                            {colCards.length}
                                        </span>
                                    </div>

                                    <div style={{ minHeight: 80 }}>
                                        {colCards.map(card => (
                                            <Card key={card.id} card={card} col={col}
                                                onEdit={openEdit}
                                                onDelete={id => setDeleteTarget(cards.find(c => c.id === id))}
                                                onDragStart={setDragId} onDragEnd={endDrag}
                                                onError={showToast}
                                                dragging={dragId === card.id}
                                                T={T}
                                                selectMode={selectMode}
                                                selected={selectedIds.has(card.id)}
                                                onToggleSelect={toggleSelect}
                                                onView={setViewCard}
                                            />
                                        ))}
                                        {colCards.length === 0 && (
                                            <div className="empty-drop" style={{ borderColor: isOver ? col.color : col.border, color: isOver ? col.text : "#c7d2fe", background: isOver ? `${col.color}08` : "transparent", minHeight: 120 }}>
                                                <span style={{ fontSize: 28, opacity: 0.4 }}>{col.emoji}</span>
                                                <span style={{ fontSize: 12, fontWeight: 600 }}>{isOver ? "Drop here!" : search ? "No matches" : "Nothing here yet"}</span>
                                                {!search && !isOver && <span style={{ fontSize: 11, opacity: 0.7 }}>+ Add to {col.label}</span>}
                                            </div>
                                        )}
                                    </div>

                                    <button className="quick-add-btn"
                                        style={{ borderColor: col.border }}
                                        onClick={() => openAdd(col.id)}
                                        onMouseEnter={e => { e.currentTarget.style.background = col.pastel; e.currentTarget.style.color = col.text; e.currentTarget.style.borderColor = col.color + "60"; }}
                                        onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#a5b4fc"; e.currentTarget.style.borderColor = "#c7d2fe"; }}
                                    >
                                        + Add to {col.label}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                    </>
                )}
            </main>

            {selectMode && (
                <div style={{
                    position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)",
                    background: "#1e1b4b", color: "#fff", borderRadius: 16, padding: "12px 18px",
                    display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "center",
                    boxShadow: "0 12px 32px rgba(0,0,0,0.28)", zIndex: 500, fontSize: 13, fontWeight: 600,
                    maxWidth: "92vw",
                }}>
                    <span>{selectedCards.length} selected</span>
                    <button onClick={selectAll} style={{ background: "none", border: "none", color: "#a5b4fc", cursor: "pointer", fontWeight: 700, fontSize: 12, textDecoration: "underline" }}>Select all</button>
                    <button onClick={clearSelection} style={{ background: "none", border: "none", color: "#a5b4fc", cursor: "pointer", fontWeight: 700, fontSize: 12, textDecoration: "underline" }}>Clear</button>
                    <select
                        value=""
                        onChange={e => { if (e.target.value) bulkMoveTo(e.target.value); }}
                        disabled={selectedCards.length === 0}
                        style={{
                            background: "#2a2660", border: "1px solid rgba(255,255,255,0.2)", color: "#fff",
                            borderRadius: 8, padding: "6px 10px", fontSize: 12, cursor: selectedCards.length === 0 ? "not-allowed" : "pointer",
                        }}
                    >
                        <option value="">Move to…</option>
                        {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.emoji} {c.label}</option>)}
                    </select>
                    <button
                        onClick={bulkDelete} disabled={selectedCards.length === 0}
                        style={{
                            background: "#f43f5e", border: "none", color: "#fff", borderRadius: 8,
                            padding: "6px 12px", fontSize: 12, fontWeight: 700,
                            cursor: selectedCards.length === 0 ? "not-allowed" : "pointer", opacity: selectedCards.length === 0 ? 0.5 : 1,
                        }}
                    >🗑 Delete</button>
                    <button
                        onClick={exitSelectMode}
                        style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.3)", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    >Done</button>
                </div>
            )}

            <footer style={{ textAlign: "center", paddingBottom: 32, color: "#c7d2fe", fontSize: 12, fontWeight: 500 }}>
                💡 Drag & drop cards between columns · Changes sync in real-time · Press <kbd style={{ background: "#e0e7ff", color: "#635bff", borderRadius: 5, padding: "1px 6px", fontSize: 11 }}>Esc</kbd> to close
            </footer>

            {/* MODALS */}
            {showModal && (
                <Modal
                    form={form} setForm={setForm}
                    onSave={handleSave} onClose={closeForm}
                    isEdit={editCard !== null} saving={saving}
                    attachmentSlots={attachmentSlots} setAttachmentSlots={setAttachmentSlots}
                    jobLinks={jobLinks} setJobLinks={setJobLinks}
                    T={T}
                />
            )}
            {confirmDiscard && (
                <DiscardConfirm onConfirm={() => { setConfirmDiscard(false); setShowModal(false); }} onCancel={() => setConfirmDiscard(false)} />
            )}
            {deleteTarget && (
                <DeleteConfirm card={deleteTarget} onConfirm={confirmDelete} onCancel={() => setDeleteTarget(null)} saving={false} />
            )}
            {duplicateWarning && (
                <DuplicateConfirm
                    company={form.company} role={form.role}
                    onConfirm={() => handleSave(true)}
                    onCancel={() => setDuplicateWarning(false)}
                    saving={saving}
                />
            )}
            {showInsights && (
                <InsightsModal cards={cards} T={T} onClose={() => setShowInsights(false)} />
            )}
            {viewCard && (
                <DetailModal
                    card={viewCard} col={COLUMNS.find(c => c.id === viewCard.status) || COLUMNS[0]} T={T}
                    onEdit={() => { setViewCard(null); openEdit(viewCard); }}
                    onClose={() => setViewCard(null)}
                    onError={showToast}
                />
            )}
            {importRows && (
                <ImportPreviewModal
                    rows={importRows} skipped={importSkipped}
                    dates={importDates} onSwitchDates={switchImportDates}
                    onToggle={toggleImportRow} onSetAllDup={setAllImportDup}
                    onConfirm={confirmImport} onCancel={() => setImportRows(null)}
                    importing={importing} T={T}
                />
            )}
            {toast && <Toast key={toast.id} message={toast.message} actionLabel={toast.actionLabel} onAction={toast.onAction} onDone={() => setToast(t => (t?.id === toast.id ? null : t))} />}
        </div>
    );
}
