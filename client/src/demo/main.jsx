import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Session } from "../components/Workspace";
import { trainingRoutes } from "../trainingRoutes";
import { demoUsers } from "./adapter.js";
import DemoBar from "./DemoBar";
import "../index.css";

demoUsers();
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route element={<Session />}>
          {trainingRoutes({ demoBar: <DemoBar /> })}
        </Route>
        <Route path="*" element={<Navigate replace to="/dashboard" />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
);
