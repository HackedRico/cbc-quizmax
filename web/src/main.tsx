import "./lib/zod-without-eval.ts";
import { type ReactElement, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { HostPage } from "./features/host/index.ts";
import { JoinPage } from "./features/join/index.ts";
import { PlayPage } from "./features/play/index.ts";
import "./styles.css";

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
      return <HostPage />;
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
