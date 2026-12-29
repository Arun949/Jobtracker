import { useState } from "react";
import { useAuth } from "./src/AuthContext";
import AuthPage from "./src/pages/AuthPage";
import NewPassword from "./src/pages/NewPassword";
import BoardPage from "./src/pages/BoardPage";
import AdminPage from "./src/pages/AdminPage";
import AgentsPage from "./src/pages/AgentsPage";
import Shell from "./src/ui/Shell";
import { BrandMark } from "./src/ui/parts";

export default function App() {
  const { user, loading, isAdmin, recovering } = useAuth();
  // Coming back from Google after connecting Gmail? Go straight to the Agents page.
  const [currentView, setCurrentView] = useState(() => sessionStorage.getItem("jt-gmail-callback") !== null ? "agents" : "board");

  if (loading) {
    return <div className="splash" role="status" aria-label="Loading JobTrack"><BrandMark size={44} /><div className="spinner" /></div>;
  }

  if (!user) return <AuthPage />;
  if (recovering) return <NewPassword />;

  const allowed = { board: true, insights: true, agents: true, admin: isAdmin };
  const view = allowed[currentView] ? currentView : "board";
  const go = (next) => { setCurrentView(next); window.scrollTo(0, 0); };

  return (
    <Shell view={view} onNavigate={go}>
      {view === "admin" ? <AdminPage /> : view === "agents" ? <AgentsPage /> : <BoardPage view={view} />}
    </Shell>
  );
}
