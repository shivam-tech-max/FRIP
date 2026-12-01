import React from "react";
import { createRoot } from "react-dom/client";
import FripApp from "./FripApp.jsx";
import "./frip-dashboard.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <FripApp />
  </React.StrictMode>,
);
