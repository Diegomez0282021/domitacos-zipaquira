import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

const appHistoryMarker = "__domitacosAppEntry";
const currentHistoryState = window.history.state;
if (
  !currentHistoryState ||
  typeof currentHistoryState !== "object" ||
  !(appHistoryMarker in currentHistoryState)
) {
  window.history.pushState(
    {
      ...(currentHistoryState && typeof currentHistoryState === "object"
        ? currentHistoryState
        : {}),
      [appHistoryMarker]: true,
    },
    "",
    window.location.href,
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // La app sigue funcionando aunque el navegador no permita el service worker.
    });
  });
}
