import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Placeholder } from "./placeholder";
import "./styles.css";

const rootElement = document.getElementById("root");

if (rootElement === null) {
  throw new Error("Taskercise root element is missing");
}

createRoot(rootElement).render(
  <StrictMode>
    <Placeholder />
  </StrictMode>
);
