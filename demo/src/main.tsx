import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Safety } from "./parts/Safety";

createRoot(document.getElementById("root")!).render(<Safety><App /></Safety>);
