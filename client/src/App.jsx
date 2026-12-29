import { trainingRoutes } from "./trainingRoutes";
import AccountAction from "./pages/AccountAction";
import Workspaces from "./pages/Workspaces";
import { Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import UserManagement from "./pages/UserManagement";
import Signup from "./pages/Signup";
import { RoleRoute, Session, Workspace } from "./components/Workspace";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      {["verify", "forgot-password", "reset-password", "resend-verification"].map(action =>
        <Route key={action} path={"/" + action} element={<AccountAction key={action} action={action} />} />)}
      <Route element={<Session />}>
        <Route element={<RoleRoute roles={["admin"]} />}>
          <Route element={<Workspace />}><Route path="/admin/users" element={<UserManagement />} /></Route>
        </Route>
        {trainingRoutes({ workspaceRoute: <Route path="/workspaces" element={<Workspaces />} /> })}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
