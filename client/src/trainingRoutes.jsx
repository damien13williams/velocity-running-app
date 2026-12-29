import Profile from "./pages/Profile";
import Dashboard from "./pages/Dashboard";
import Teams from "./pages/Teams";
import TrainingPlanner from "./pages/TrainingPlanner";
import { CoachWorkouts, AthleteWorkouts } from "./pages/Workouts";
import { Route } from "react-router-dom";
import { RoleRoute, Workspace } from "./components/Workspace";

export function trainingRoutes({ demoBar, workspaceRoute } = {}) {
  return (
    <Route element={<RoleRoute roles={["coach", "athlete"]} />}>
      <Route element={<Workspace demoBar={demoBar} />}>
        {workspaceRoute}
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
  );
}
