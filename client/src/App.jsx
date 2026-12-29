import AccountAction from "./pages/AccountAction";
import Workspaces from "./pages/Workspaces";
import Profile from "./pages/Profile";
import { Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import UserManagement from "./pages/UserManagement";
import Dashboard from "./pages/Dashboard";
import Signup from "./pages/Signup";
import Teams from "./pages/Teams";
import TrainingPlanner from "./pages/TrainingPlanner";
import { CoachWorkouts, AthleteWorkouts } from "./pages/Workouts";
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
        <Route element={<RoleRoute roles={["coach", "athlete"]} />}>
          <Route element={<Workspace />}>
            <Route path="/workspaces" element={<Workspaces />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/profile" element={<Profile />} />
              <Route path="/teams" element={<Teams />} />
            <Route element={<RoleRoute roles={["coach"]} />}>
              <Route path="/teams/:teamId/athletes/:athleteId" element={<Profile />} />
              <Route path="/planner" element={<TrainingPlanner />} />
              <Route path="/workouts" element={<CoachWorkouts />} />
            </Route>
            <Route element={<RoleRoute roles={["athlete"]} />}>
              <Route path="/training" element={<AthleteWorkouts />} />
            </Route>
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
