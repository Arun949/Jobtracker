import { supabase } from "../supabaseClient";
import { normalizeUrl } from "./links";

const BUCKET = "resumes";
const STORAGE_PREFIX = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;

/* Path of a file we store ourselves, or null for an outside link (e.g. Google Drive). */
const storagePath = (url) =>
    url?.startsWith(STORAGE_PREFIX) ? decodeURIComponent(url.slice(STORAGE_PREFIX.length).split("?")[0]) : null;

/* Uploaded documents are private, so opening one needs a signed link that expires.
   Returns an error message, or null if it opened. */
export async function openAttachment(url) {
    const path = storagePath(url);
    if (!path) {
        const href = normalizeUrl(url);
        if (!href) return "This document's link isn't valid";
        window.open(href, "_blank", "noopener,noreferrer");
        return null;
    }
    // Open the tab during the click — browsers block pop-ups opened after a wait.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60);
    if (error) { tab?.close(); return "Couldn't open the document: " + error.message; }
    if (tab) tab.location.replace(data.signedUrl);
    else window.location.assign(data.signedUrl);
    return null;
}
