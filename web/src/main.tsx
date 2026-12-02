import "./lib/zod-without-eval.ts";
import { lazy, type ReactElement, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { JoinPage } from "./features/join/index.ts";
import { PlayPage } from "./features/play/index.ts";
import "@fontsource/lora/400.css";
import "@fontsource/lora/500.css";
import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "./styles/base.css";
import "./styles/shapes.css";
import "./styles/choices.css";
import "./styles/phone.css";
import "./styles/projector.css";
import "./styles/host-menu.css";
import "./styles/start-game.css";
import "./styles/motion.css";

const HostPage = lazy(() => import("./features/host/index.ts").then(({ HostPage }) => ({ default: HostPage })));

function App(): ReactElement {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  switch (path) {
    case "/play":
      return <PlayPage />;
    case "/host":
      return (
        <Suspense fallback={<main className="projector message">Connecting…</main>}>
          <HostPage />
        </Suspense>
      );
    default:
      return <JoinPage />;
  }
}

const root = document.getElementById("root");
if (!root) throw new Error("index.html needs a #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
