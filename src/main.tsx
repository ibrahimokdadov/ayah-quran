import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
const Experience = window.location.pathname.startsWith("/memorize")
  ? lazy(() => import("./memorize/MemorizeApp"))
  : window.location.pathname.startsWith("/revision")
    ? lazy(() => import("./App"))
    : lazy(() => import("./listening/ListeningApp"));

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense
      fallback={
        <p style={{ fontFamily: "sans-serif", padding: 32 }}>
          Opening your space…
        </p>
      }
    >
      <Experience />
    </Suspense>
  </React.StrictMode>,
);
