import { useState, useEffect } from "react";
import { ArrowRight, Dot as DotIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "../supabaseClient";

const ICONS = { ADDED: Plus, UPDATED: Pencil, MOVED: ArrowRight, DELETED: Trash2 };

/* Admins only: the app doesn't open this page for anyone else, and the database refuses them too */
export default function AdminPage() {
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(50)
            .then(({ data, error }) => {
                if (error) setError("Couldn't load the activity log: " + error.message);
                else setLogs(data || []);
                setLoading(false);
            });

        const channel = supabase.channel("admin_activity_feed")
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity_logs" }, (payload) => {
                setLogs(prev => [payload.new, ...prev].slice(0, 50));
            })
            .subscribe();
        return () => supabase.removeChannel(channel);
    }, []);

    return (
        <div className="page">
            <div className="page-head"><div><h1>Activity log</h1><p>The last 50 changes by everyone using JobTrack. Only admins see this.</p></div></div>
            {error && <div className="notice bad" role="alert">{error}</div>}
            {!error && (
                <div className="panel">
                    {(loading || logs.length === 0) && <p className="muted" style={{ padding: 32, textAlign: "center" }}>{loading ? "Loading…" : "No activity yet."}</p>}
                    {logs.map(log => {
                        const Icon = ICONS[log.action] || DotIcon;
                        return (
                            <div key={log.id} className="log">
                                <span className="log-icon"><Icon size={16} /></span>
                                <div className="grow">
                                    <div className="break"><strong style={{ fontWeight: 600 }}>{log.company}</strong> <span className="muted">{log.role}</span></div>
                                    <div className="small muted break">{log.details} · {log.user_email || "Unknown user"}</div>
                                </div>
                                <time dateTime={log.created_at}>{new Date(log.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
