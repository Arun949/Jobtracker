import React from "react";
import ReactDOM from "react-dom/client";
import App from "../job-tracker.jsx";
import { AuthProvider } from "./AuthContext.jsx";
import "./ui/app.css";

ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
        <AuthProvider>
            <App />
        </AuthProvider>
    </React.StrictMode>
);

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
}
