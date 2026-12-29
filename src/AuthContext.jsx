import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { readAuthLink } from "./utils/authLinks";

// Read before Supabase tidies the address. Only the tab that opened the link acts on it.
const emailLink = readAuthLink(window.location.hash);

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isAdmin, setIsAdmin] = useState(false);
    const [linkError, setLinkError] = useState(emailLink.error);
    const [recovering, setRecovering] = useState(false); // opened a reset link, still has to choose a password

    useEffect(() => {
        const fetchProfile = async (sessionUser) => {
            if (!sessionUser) {
                setIsAdmin(false);
                return;
            }
            try {
                const { data } = await supabase
                    .from('profiles')
                    .select('is_admin')
                    .eq('id', sessionUser.id)
                    .single();
                setIsAdmin(data?.is_admin || false);
            } catch {
                setIsAdmin(false);
            }
        };

        // Use onAuthStateChange ONLY — it fires INITIAL_SESSION immediately on mount,
        // which avoids the race condition between getSession() + onAuthStateChange.
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            (event, session) => {
                const currentUser = session?.user ?? null;
                setUser(currentUser);
                if (event === "PASSWORD_RECOVERY" && emailLink.recovery) setRecovering(true);
                if (currentUser) setLinkError("");
                if (event === "SIGNED_OUT") setRecovering(false);
                // A dead link leaves its error in the address; drop it so a reload starts clean
                if (event === "INITIAL_SESSION" && emailLink.error)
                    window.history.replaceState(null, "", window.location.pathname + window.location.search);
                // Show board immediately — don't wait for profile fetch.
                // After a reset link, PASSWORD_RECOVERY follows at once: wait, so the board doesn't flash by.
                if (!(event === "INITIAL_SESSION" && session && emailLink.recovery)) setLoading(false);
                // Load admin flag in background (no await)
                fetchProfile(currentUser);
            }
        );

        // Safety timeout — if Supabase never responds, stop spinning after 5s
        const timeout = setTimeout(() => setLoading(false), 5000);

        return () => {
            subscription.unsubscribe();
            clearTimeout(timeout);
        };
    }, []);

    const signUp = (email, password, name) =>
        supabase.auth.signUp({
            email,
            password,
            options: { data: { full_name: name } }
        });

    const signIn = (email, password) =>
        supabase.auth.signInWithPassword({ email, password });

    const signInWithMagicLink = (email) =>
        supabase.auth.signInWithOtp({ email });

    const signInWithGoogle = () =>
        supabase.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo: window.location.origin },
        });

    const sendPasswordReset = (email) =>
        supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });

    const updatePassword = async (password) => {
        const result = await supabase.auth.updateUser({ password });
        // Whoever else was signed in with the old password shouldn't stay signed in
        if (!result.error) await supabase.auth.signOut({ scope: "others" }).catch(() => {});
        return result;
    };

    const finishRecovery = () => setRecovering(false);

    const signOut = () => supabase.auth.signOut();

    return (
        <AuthContext.Provider value={{
            user, loading, isAdmin, recovering, linkError,
            signUp, signIn, signInWithMagicLink, signInWithGoogle, sendPasswordReset, updatePassword, finishRecovery, signOut,
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
