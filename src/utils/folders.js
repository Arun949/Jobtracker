/* Remembers the folders the user chose, in this browser only, and lists the documents in them.
   Only desktop Chrome and Edge let a website do this. JobTrack can read the folders, never change them. */
export const canUseFolders = () => typeof window.showDirectoryPicker === "function";

const KEY = { Resume: "resume", "Cover Letter": "cover" };
const request = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

async function store(mode, use) {
    const open = indexedDB.open("jobtrack-folders", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("folders");
    const db = await request(open);
    try { return await request(use(db.transaction("folders", mode).objectStore("folders"))); } finally { db.close(); }
}

export const savedFolder = (userId, kind) => store("readonly", s => s.get(`${userId}-${KEY[kind]}`));
export const forgetFolder = (userId, kind) => store("readwrite", s => s.delete(`${userId}-${KEY[kind]}`));

/* Opens Chrome's folder window. Null if the user closed it. */
export async function chooseFolder(userId, kind) {
    try {
        const folder = await window.showDirectoryPicker({ id: `jobtrack-${KEY[kind]}`, mode: "read", startIn: "documents" });
        await store("readwrite", s => s.put(folder, `${userId}-${KEY[kind]}`));
        return folder;
    } catch (e) {
        if (e.name === "AbortError") return null;
        throw e;
    }
}

/* Chrome may forget the permission between visits. It can only be asked for right after a click. */
export async function mayRead(folder, ask) {
    if (await folder.queryPermission({ mode: "read" }) === "granted") return true;
    if (!ask) return false;
    try { return await folder.requestPermission({ mode: "read" }) === "granted"; } catch { return false; }
}

export async function listDocuments(folder, kind) {
    const files = [];
    for await (const entry of folder.values()) {
        if (entry.kind !== "file" || /^[.~]/.test(entry.name) || !/\.(pdf|docx?)$/i.test(entry.name)) continue;
        const file = await entry.getFile();
        if (file.size) files.push({ name: file.name, modified: file.lastModified, kind, file });
    }
    return files;
}
