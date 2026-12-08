import "./globals.css";
import { createRoot } from "react-dom/client";
import { Diary } from "./diary";

createRoot(document.getElementById("app")!).render(<Diary />);
