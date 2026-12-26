import { useEffect, useState } from "react";
import { ChartColumn, LogOut, Mail, Moon, ScrollText, SquareKanban, Sun } from "lucide-react";
import { useAuth } from "../AuthContext";
import { forgetLogos } from "../utils/logos";
import { Avatar, BrandMark, Menu } from "./parts";

/* Light or dark, remembered on this device (index.html applies it before the first paint) */
function useTheme() {
    const [dark, setDark] = useState(() => localStorage.getItem("jt-dark") === "1");
    useEffect(() => {
        document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
        localStorage.setItem("jt-dark", dark ? "1" : "0");
    }, [dark]);
    return [dark, () => setDark(d => !d)];
}

/* The frame around every page: navigation, account and theme */
export default function Shell({ view, onNavigate, canUseAgents, children }) {
    const { user, signOut, isAdmin } = useAuth();
    const [dark, toggleTheme] = useTheme();
    const leave = () => { forgetLogos(); signOut(); };
    const name = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "User";
    const themeLabel = dark ? "Switch to light mode" : "Switch to dark mode";
    const ThemeIcon = dark ? Sun : Moon;

    const pages = [
        { id: "board", icon: SquareKanban, label: "Job tracker" },
        { id: "insights", icon: ChartColumn, label: "Insights" },
        canUseAgents && { id: "agents", icon: Mail, label: "Email agent" },
        isAdmin && { id: "admin", icon: ScrollText, label: "Activity log" },
    ].filter(Boolean);
    const links = pages.map(({ id, icon: Icon, label }) => (
        <button key={id} type="button" className="nav-item" aria-current={view === id ? "page" : undefined} onClick={() => onNavigate(id)}><Icon size={18} />{label}</button>
    ));

    return (
        <div className="shell">
            <aside className="side">
                <div className="brand"><BrandMark />JobTrack</div>
                <nav aria-label="Main" style={{ display: "grid", gap: 2 }}>{links}</nav>
                <div className="side-foot">
                    <button type="button" className="nav-item" onClick={toggleTheme} aria-label={themeLabel}><ThemeIcon size={18} />{dark ? "Light mode" : "Dark mode"}</button>
                    <div className="account">
                        <Avatar name={name} size={30} />
                        <div className="who"><div className="name truncate">{name}</div><div className="mail truncate" title={user?.email}>{user?.email}</div></div>
                        <button type="button" className="icon-btn" onClick={leave} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
                    </div>
                </div>
            </aside>

            <header className="topbar">
                <div className="brand"><BrandMark />JobTrack</div>
                <Menu
                    className="icon-btn" label="Account" button={<Avatar name={name} size={30} />}
                    header={<div className="menu-who"><div style={{ fontWeight: 500 }}>{name}</div><div className="faint small break">{user?.email}</div></div>}
                    items={[{ icon: ThemeIcon, text: dark ? "Light mode" : "Dark mode", onClick: toggleTheme }, { icon: LogOut, text: "Sign out", onClick: leave }]}
                />
            </header>

            <main className="content">{children}</main>
            <nav className="tabbar" aria-label="Main">{links}</nav>
        </div>
    );
}
