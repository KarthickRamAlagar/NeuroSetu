import { createRoot } from "react-dom/client";
import { AppProvider } from "./store";
import WizardApp from "./App";
import "./ui.css";
createRoot(document.getElementById("root")!).render(<AppProvider><WizardApp /></AppProvider>);
