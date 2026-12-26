import { useEffect, useState } from "react";
import { useAuth } from "./src/AuthContext";
import AuthPage from "./src/pages/AuthPage";
import BoardPage from "./src/pages/BoardPage";
import AdminPage from "./src/pages/AdminPage";
import AgentsPage from "./src/pages/AgentsPage";
import { supabase } from "./src/supabaseClient";
import Shell from "./src/ui/Shell";
import { BrandMark } from "./src/ui/parts";

export default function App() {
  const { user, loading, isAdmin } = useAuth();
  // Coming back from Google after connecting Gmail? Go straight to the Agents page.
  const [currentView, setCurrentView] = useState(() => sessionStorage.getItem("jt-gmail-callback") !== null ? "agents" : "board");
  const [invited, setInvited] = useState(false);
  const userId = user?.id;

  /* The email agent is invite-only, so only show it to people who can use it */
  useEffect(() => {
    setInvited(false);
    if (!userId) return;
    let current = true;
    supabase.from("email_agent_access").select("user_id").eq("user_id", userId)
      .then(({ data }) => { if (current) setInvited(Boolean(data?.length)); });
    return () => { current = false; };
  }, [userId]);

  if (loading) {
    return <div className="splash" role="status" aria-label="Loading JobTrack"><BrandMark size={44} /><div className="spinner" /></div>;
  }

  if (!user) return <AuthPage />;

  const canUseAgents = isAdmin || invited;
  const allowed = { board: true, insights: true, agents: canUseAgents, admin: isAdmin };
  const view = allowed[currentView] ? currentView : "board";
  const go = (next) => { setCurrentView(next); window.scrollTo(0, 0); };

  return (
    <Shell view={view} onNavigate={go} canUseAgents={canUseAgents}>
      {view === "admin" ? <AdminPage /> : view === "agents" ? <AgentsPage /> : <BoardPage view={view} />}
    </Shell>
  );
}
