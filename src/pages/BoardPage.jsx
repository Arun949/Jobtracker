import { useState, useRef, useEffect, useCallback } from "react";
import { ArrowDownToLine, ArrowUpFromLine, BellRing, Clock, Ellipsis, LayoutList, ListChecks, Plus, Search, SquareKanban, Trash2, X } from "lucide-react";
import { readSheet } from "read-excel-file/browser";
import { supabase } from "../supabaseClient";
import { useAuth } from "../AuthContext";
import { buildImportRows, cardsToCSV, parseCSVText } from "../utils/importExport";
import { firstLetter, normalizeUrl } from "../utils/links";
import { COLUMNS, Confirm, Dot, Menu, statusLabel, Toast } from "../ui/parts";
import { attachmentsOf, daysLeft, linksOf } from "./board/helpers";
import ApplicationForm from "./board/ApplicationForm";
import Card from "./board/Card";
import Detail from "./board/Detail";
import ImportPreview from "./board/ImportPreview";
import Insights from "./board/Insights";
import List from "./board/List";

const EMPTY_FORM = { company: "", role: "", location: "", deadline: "", salary: "", notes: "", status: "saved", resume_url: "", job_link: "", tags: [] };
const count = (n, word = "application") => `${n} ${word}${n === 1 ? "" : "s"}`;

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

/* `view` is "board" or "insights": two views of the same list */
export default function BoardPage({ view }) {
    const { user } = useAuth();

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
    const [layout, setLayout] = useState(() => localStorage.getItem("jt-layout") === "list" ? "list" : "board");
    const [filterStatus, setFilterStatus] = useState(null); // null = show all
    const [sortBy, setSortBy] = useState("newest"); // "newest" | "deadline" | "company"

    const [attachmentSlots, setAttachmentSlots] = useState([{ label: "Resume", existingUrl: "", file: null }]);
    const [jobLinks, setJobLinks] = useState([""]);

    const [duplicateWarning, setDuplicateWarning] = useState(false);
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

    const showToast = (msg, kind = "success") => setToast({ id: ++toastId.current, message: msg, kind });
    const showError = (msg) => showToast(msg, "error");
    const showUndoToast = (msg, onAction) => setToast({ id: ++toastId.current, message: msg, kind: "success", actionLabel: "Undo", onAction });

    /* ── Load cards from Supabase ── */
    // Depend on the id, not the user object: Supabase hands us a new object each time
    // the tab regains focus, which used to blank and reload the whole board.
    const userId = user?.id;
    const loadCards = useCallback(async () => {
        const { data, error } = await supabase
            .from("internship_cards")
            .select("*")
            .order("created_at", { ascending: true });
        if (error) showError("Couldn't load your applications: " + error.message);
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
        const table = { schema: "public", table: "internship_cards" };
        const mine = { ...table, filter: `user_id=eq.${userId}` };
        const channel = supabase
            .channel("internship_cards_changes")
            .on("postgres_changes", { event: "INSERT", ...mine }, ({ new: card }) => setCards(prev => mergeCards(prev, [card])))
            .on("postgres_changes", { event: "UPDATE", ...mine }, ({ new: card }) => setCards(prev => prev.map(c => c.id === card.id ? card : c)))
            // No user filter here: a delete only tells us the row's id, so with a filter it never arrives.
            // Ids of other people's cards can come in too; they match nothing on this board.
            .on("postgres_changes", { event: "DELETE", ...table }, ({ old: card }) =>
                setCards(prev => prev.some(c => c.id === card.id) ? prev.filter(c => c.id !== card.id) : prev))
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
                else if (viewCard) setViewCard(null);
                else if (selectMode) exitSelectMode();
                return;
            }
            // Press 'N' to open the Add form — not while typing or when a window is open
            const busy = showModal || deleteTarget || importRows || viewCard || selectMode;
            const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
            if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey && !e.altKey && !busy && !typing) {
                e.preventDefault(); // or the "n" lands in the first field
                openAdd();
            }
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
        showToast(`Exported ${count(cards.length)} to CSV`);
    }, [cards]);

    /* ── Import from Excel/CSV ── */
    const handleImportFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;

        try {
            const sheet = await parseImportFile(file);
            if (sheet.dataRows.length === 0) { showError("No rows found in file"); return; }

            const result = buildImportRows({ ...sheet, cards });
            if (!result) {
                showError("Couldn't find Company/Role columns. Check the file's headers");
                return;
            }
            if (result.rows.length === 0) { showError("No valid rows (need Company + Role)"); return; }
            setImportFile(sheet);
            setImportDates({ order: result.dateOrder, ambiguous: result.ambiguousDates });
            setImportSkipped(result.skipped);
            setImportRows(result.rows);
        } catch (err) {
            showError("Couldn't read file: " + err.message);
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
        if (error) { showError("Import failed: " + error.message); return; }
        setCards(prev => mergeCards(prev, data));

        const skippedDup = importRows.length - selected.length;
        showToast(`Imported ${count(selected.length, "job")}` + (skippedDup ? ` · ${skippedDup} skipped` : ""));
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
        const atts = attachmentsOf(card);
        const links = linksOf(card);
        openForm(
            card.id,
            { ...card, ...text, tags: card.tags || [] },
            atts.length > 0 ? atts.map(a => ({ label: a.label, existingUrl: a.url, file: null })) : newSlots(),
            links.length > 0 ? links : [""],
        );
    };

    /* ── CRUD: Save ── */
    const handleSave = async (force = false) => {
        if (!form.company.trim() || !form.role.trim()) return;

        const typedLinks = jobLinks.map(l => l.trim()).filter(Boolean);
        const finalJobLinks = typedLinks.map(normalizeUrl);
        const badLink = typedLinks.find((_, i) => !finalJobLinks[i]);
        if (badLink) { showError(`"${badLink}" isn't a web address`); return; }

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
                    showError("Upload failed: " + uploadError.message);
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
        if (error) { showError("Error: " + error.message); return; }
        if (data.length === 0) { showError("This application was deleted, so it couldn't be updated"); return; }
        setCards(prev => mergeCards(prev, data));
        showToast(editCard ? "Application updated" : "Application added");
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

        showUndoToast(`Deleted ${label}`, async () => {
            if (await request) return; // the delete failed, so the cards are already back
            const { error } = await supabase.from("internship_cards").insert(removed);
            if (error) showError("Couldn't undo: " + error.message);
            else setCards(prev => mergeCards(prev, removed));
        });

        const error = await request;
        ids.forEach(id => deletingIds.current.delete(id));
        if (error) {
            setCards(prev => mergeCards(prev, removed));
            showError(`Couldn't delete ${label}: ${error.message}`);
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
        removeCards(selectedCards, count(selectedCards.length));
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
            showError(`Couldn't move ${failed.length === 1 ? failed[0].company : count(failed.length)}. Check your connection and try again`);
        }
        return failed.length === 0;
    };

    const bulkMoveTo = async (status) => {
        const targets = selectedCards.filter(c => c.status !== status);
        exitSelectMode();
        if (targets.length === 0) return;
        if (await moveCards(targets, status)) {
            showToast(`Moved ${count(targets.length)} to ${statusLabel(status)}`);
        }
    };

    const moveOne = async (card, status) => {
        if (await moveCards([card], status)) showToast(`Moved ${card.company} to ${statusLabel(status)}`);
    };

    const chooseLayout = (next) => { setLayout(next); localStorage.setItem("jt-layout", next); };

    const endDrag = () => { setDragId(null); setDragOver(null); };
    const handleDrop = (colId) => {
        const card = cards.find(c => c.id === dragId);
        endDrag();
        if (card && card.status !== colId) moveCards([card], colId);
    };

    const cardProps = (card) => ({
        card, selectMode,
        dragging: dragId === card.id, selected: selectedIds.has(card.id),
        onEdit: openEdit, onDelete: setDeleteTarget, onView: setViewCard, onToggleSelect: toggleSelect,
        onDragStart: setDragId, onDragEnd: endDrag, onError: showError,
    });

    const board = (
        <div className="board-page">
            <div className="board-head">
                <div className="row">
                    <div className="grow">
                        <h1>My job tracker</h1>
                        <p className="muted small num">{loadingCards ? "Loading…" : `${total} total · ${responseRate}% response rate`}</p>
                    </div>
                    <span className="live" title="Changes appear on your other devices right away"><span className="dot" />Live</span>
                    <button type="button" className="btn primary" onClick={() => openAdd()}><Plus size={16} />Add application <kbd>N</kbd></button>
                </div>

                <div className="toolbar">
                    <div className="search">
                        <Search size={16} />
                        <input className="input" type="search" aria-label="Search applications" placeholder="Search company, role or city" value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                    <select className="input select" aria-label="Sort by" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                        <option value="newest">Newest first</option>
                        <option value="deadline">By deadline</option>
                        <option value="company">By company</option>
                    </select>
                    <div className="segmented" role="group" aria-label="Layout">
                        {[["board", SquareKanban, "Board"], ["list", LayoutList, "List"]].map(([id, Icon, label]) => (
                            <button key={id} type="button" aria-pressed={layout === id} aria-label={label} onClick={() => chooseLayout(id)}><Icon size={15} /><span className="lbl">{label}</span></button>
                        ))}
                    </div>
                    <span className="grow" style={{ flexBasis: 0, minWidth: 0 }} />
                    <button type="button" className={`btn${selectMode ? " on" : ""}`} aria-pressed={selectMode} onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))} title="Move or delete several at once"><ListChecks size={16} />Select</button>
                    <input ref={importInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} style={{ display: "none" }} />
                    <button type="button" className="btn" onClick={() => importInputRef.current?.click()} title="Import jobs from Excel or CSV" aria-label="Import"><ArrowDownToLine size={16} /><span className="lbl">Import</span></button>
                    <button type="button" className="btn" onClick={exportCSV} title="Export to CSV" aria-label="Export"><ArrowUpFromLine size={16} /><span className="lbl">Export</span></button>
                    {/* On phones this replaces the three buttons above */}
                    <Menu button={<Ellipsis size={18} />} label="More" items={[
                        { icon: ListChecks, text: selectMode ? "Stop selecting" : "Select several", onClick: () => (selectMode ? exitSelectMode() : setSelectMode(true)) },
                        { icon: ArrowDownToLine, text: "Import from Excel or CSV", onClick: () => importInputRef.current?.click() },
                        { icon: ArrowUpFromLine, text: "Export to CSV", onClick: exportCSV },
                    ]} />
                </div>

                <div className="filters" role="group" aria-label="Filter by status">
                    <button type="button" className="filter" aria-pressed={!filterStatus} onClick={() => setFilterStatus(null)}>All <span className="count num">{total}</span></button>
                    {COLUMNS.map(col => (
                        <button key={col.id} type="button" className="filter" aria-pressed={filterStatus === col.id} onClick={() => setFilterStatus(filterStatus === col.id ? null : col.id)}>
                            {col.label} <span className="count num">{statMap[col.id]}</span>
                        </button>
                    ))}
                </div>
            </div>

            <div className="board-body">
                {dueSoonCards.length > 0 && !reminderDismissed && (
                    <div className="notice warn" style={{ alignItems: "center" }}>
                        <Clock size={16} style={{ margin: 0 }} />
                        <span className="grow">{count(dueSoonCards.length)} due within 3 days: {dueSoonCards.slice(0, 3).map(c => c.company).join(", ")}{dueSoonCards.length > 3 ? "…" : ""}</span>
                        {notifPermission === "default" && <button type="button" className="btn sm" onClick={enableReminders}><BellRing size={14} style={{ margin: 0 }} />Turn on reminders</button>}
                        <button type="button" className="icon-btn sm" style={{ color: "inherit" }} aria-label="Dismiss" onClick={() => setReminderDismissed(true)}><X size={16} style={{ margin: 0 }} /></button>
                    </div>
                )}

                {!loadingCards && total === 0 ? (
                    <div className="welcome">
                        <span className="welcome-icon"><SquareKanban size={22} /></span>
                        <h2>Add your first application</h2>
                        <p className="muted">Keep every job you save or apply to here, and move it along as you hear back.</p>
                        <div className="row wrap">
                            <button type="button" className="btn primary" onClick={() => openAdd()}><Plus size={16} />Add application</button>
                            <button type="button" className="btn" onClick={() => importInputRef.current?.click()}><ArrowDownToLine size={16} />Import a spreadsheet</button>
                        </div>
                    </div>
                ) : layout === "list" && !loadingCards ? (
                    <List cards={visibleCards} emptyText={search ? "No matches" : "No applications"} selectMode={selectMode} selectedIds={selectedIds} onToggleSelect={toggleSelect} onView={setViewCard} onMove={moveOne} />
                ) : (
                    <div className={`columns${filterStatus ? " single" : ""}`}>
                        {visibleColumns.map(col => {
                            const colCards = filtered.filter(c => c.status === col.id);
                            const isOver = dragOver === col.id;
                            return (
                                <section key={col.id} className={`column${isOver ? " over" : ""}`} aria-label={col.label}
                                    onDragOver={e => { e.preventDefault(); if (!isOver) setDragOver(col.id); }}
                                    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(null); }}
                                    onDrop={() => handleDrop(col.id)}>
                                    <div className="column-head">
                                        <Dot status={col.id} />{col.label}
                                        {!loadingCards && <span className="count num">{colCards.length}</span>}
                                        <button type="button" className="icon-btn sm" title={`Add to ${col.label}`} aria-label={`Add to ${col.label}`} onClick={() => openAdd(col.id)}><Plus size={16} /></button>
                                    </div>
                                    <div className="cards">
                                        {loadingCards
                                            ? <><div className="skeleton" /><div className="skeleton" /></>
                                            : colCards.map(card => <Card key={card.id} {...cardProps(card)} />)}
                                        {!loadingCards && colCards.length === 0 && (
                                            <p className="column-empty">{isOver ? "Drop here" : search ? "No matches" : "No applications"}</p>
                                        )}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );

    return (
        <>
            {view === "insights" ? <Insights cards={cards} statMap={statMap} responseRate={responseRate} loading={loadingCards} /> : board}

            {selectMode && view === "board" && (
                <div className="bulkbar" role="toolbar" aria-label="Selected applications">
                    <span className="num" style={{ fontWeight: 500, marginRight: 4 }}>{selectedCards.length} selected</span>
                    <button type="button" className="btn quiet sm" onClick={selectAll}>Select all</button>
                    <button type="button" className="btn quiet sm" onClick={clearSelection} disabled={selectedCards.length === 0}>Clear</button>
                    <select className="input select" aria-label="Move selected to" value="" disabled={selectedCards.length === 0} onChange={e => { if (e.target.value) bulkMoveTo(e.target.value); }}>
                        <option value="">Move to…</option>
                        {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    <button type="button" className="btn danger sm" onClick={bulkDelete} disabled={selectedCards.length === 0}><Trash2 size={14} />Delete</button>
                    <button type="button" className="btn sm" onClick={exitSelectMode}>Done</button>
                </div>
            )}

            {/* Windows */}
            {showModal && (
                <ApplicationForm
                    form={form} setForm={setForm}
                    onSave={handleSave} onClose={closeForm}
                    isEdit={editCard !== null} saving={saving}
                    attachmentSlots={attachmentSlots} setAttachmentSlots={setAttachmentSlots}
                    jobLinks={jobLinks} setJobLinks={setJobLinks}
                />
            )}
            {viewCard && (
                <Detail
                    onMove={moveOne}
                    card={viewCard} onClose={() => setViewCard(null)} onError={showError}
                    onEdit={() => { setViewCard(null); openEdit(viewCard); }}
                    onDelete={() => setDeleteTarget(viewCard)}
                />
            )}
            {importRows && (
                <ImportPreview
                    rows={importRows} skipped={importSkipped}
                    dates={importDates} onSwitchDates={switchImportDates}
                    onToggle={toggleImportRow} onSetAllDup={setAllImportDup}
                    onConfirm={confirmImport} onCancel={() => { if (!importing) setImportRows(null); }}
                    importing={importing}
                />
            )}
            {confirmDiscard && (
                <Confirm title="Discard changes?" action="Discard" cancel="Keep editing" danger onConfirm={() => { setConfirmDiscard(false); setShowModal(false); }} onCancel={() => setConfirmDiscard(false)}>
                    What you typed hasn't been saved.
                </Confirm>
            )}
            {deleteTarget && (
                <Confirm title="Delete this application?" action="Delete" danger onConfirm={confirmDelete} onCancel={() => setDeleteTarget(null)}>
                    {deleteTarget.company}, {deleteTarget.role}. You can undo this for a few seconds.
                </Confirm>
            )}
            {duplicateWarning && (
                <Confirm title="You already have this one" action={saving ? "Saving…" : "Add anyway"} busy={saving} onConfirm={() => handleSave(true)} onCancel={() => setDuplicateWarning(false)}>
                    {form.company}, {form.role} is already on your board.
                </Confirm>
            )}
            {toast && <Toast key={toast.id} {...toast} onDone={() => setToast(t => (t?.id === toast.id ? null : t))} />}
        </>
    );
}
