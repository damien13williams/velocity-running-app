import { useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { api, useResource } from "../api";
import TrainingGroups from "../components/TrainingGroups";
import { Feedback } from "../components/Workspace";

function Teams() {
  const user = useOutletContext();
  const isCoach = user?.role === "coach";
  const isAthlete = user?.role === "athlete";

  const teamList = useResource("/teams/my-teams");
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("team");
  const setSelectedId = (id) => setParams(id ? { team: id } : {});
  const details = useResource(selectedId ? `/teams/${selectedId}` : null);
  const selectedTeam = details.data?.team;
  const teams = teamList.data?.teams ?? [];
  const { loading } = teamList;

  const [teamName, setTeamName] = useState("");
  const [description, setDescription] = useState("");
  const [joinCode, setJoinCode] = useState("");

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Coach: Create a team
  const handleCreateTeam = async (event) => {
    event.preventDefault();

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      await api("/teams", { method: "POST", body: { name: teamName, description } });

      setMessage("Team created successfully!");
      setTeamName("");
      setDescription("");
      setShowCreateForm(false);

      teamList.reload();
      window.dispatchEvent(new Event("velocity:teams"));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Athlete: Join a team
  const handleJoinTeam = async (event) => {
    event.preventDefault();

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      await api("/teams/join", { method: "POST", body: { joinCode } });

      setMessage("You successfully joined the team!");
      setJoinCode("");

      teamList.reload();
      window.dispatchEvent(new Event("velocity:teams"));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewTeam = (teamId) => {
    setMessage("");
    setError("");
    setSelectedId(teamId);
  };

  return (
    <div className="min-h-screen bg-slate-100 p-6 lg:p-10">
      <div className="mx-auto max-w-6xl">
        {/* HEADER */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-600">
              Velocity Team Management
            </p>

            <h1 className="mt-2 text-3xl font-bold text-slate-900">
              {selectedTeam
                ? selectedTeam.name
                : isCoach
                ? "Teams & groups"
                : "My Teams"}
            </h1>

            <p className="mt-2 text-slate-500">
              {isCoach
                ? "Create teams, manage rosters, and prepare training."
                : "View your training groups or join a team."}
            </p>
          </div>

          {selectedId ? (
            <button
              onClick={() => setSelectedId(null)}
              className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Teams
            </button>
          ) : (
            isCoach && (
              <button
                onClick={() => setShowCreateForm(!showCreateForm)}
                className="rounded-lg bg-emerald-400 px-5 py-3 font-semibold text-slate-950 hover:bg-emerald-400"
              >
                + Create Team
              </button>
            )
          )}
        </div>

        {/* SUCCESS / ERROR MESSAGES */}
        {message && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-700"
          >
            {message}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700"
          >
            {error}
          </div>
        )}

        <Feedback error={teamList.error} reload={teamList.reload} />
        <Feedback {...details} />
        {/* TEAM DETAILS */}
        {selectedId ? (selectedTeam &&
          <div className="space-y-6">
            {isCoach && <Link to={`/workouts?team=${selectedTeam._id}`} className="font-semibold text-emerald-700 hover:underline">Manage team workouts</Link>}
            {isCoach && <TrainingGroups key={selectedTeam._id} team={selectedTeam} reload={details.reload} />}
            {!isCoach && selectedTeam.trainingGroups?.length > 0 &&
              <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm">Training group <strong>{selectedTeam.trainingGroups[0].name}</strong></p>}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-bold text-slate-900">
                Team Information
              </h2>

              <p className="mt-3 text-slate-600">
                {selectedTeam.description || "No description provided."}
              </p>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <InfoCard
                  label="Head Coach"
                  value={
                    `${selectedTeam.coach?.firstName || ""} ${
                      selectedTeam.coach?.lastName || ""
                    }`.trim()
                  }
                />

                <InfoCard
                  label="Athletes"
                  value={selectedTeam.memberCount ?? selectedTeam.athletes?.length ?? 0}
                />
              </div>

              {isCoach && (
                <div className="mt-6 rounded-xl bg-emerald-50 p-4">
                  <p className="text-sm font-semibold text-emerald-800">
                    Team Join Code
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    <span className="font-mono text-xl font-bold tracking-wider text-slate-900">
                      {selectedTeam.joinCode}
                    </span>

                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            selectedTeam.joinCode
                          );
                          setMessage("Join code copied!");
                        } catch {
                          setError("Could not copy the join code.");
                        }
                      }}
                      className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-700"
                    >
                      Copy Code
                    </button>
                  </div>
                </div>
              )}
            </div>

            {isCoach && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="mb-6 text-xl font-bold text-slate-900">
                  Team Roster
                </h2>

                {!selectedTeam.athletes?.length ? (
                  <p className="text-slate-500">
                    No athletes have joined this team yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selectedTeam.athletes.map((athlete) => (
                      <div
                        key={athlete._id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
                      >
                        <div className="flex items-center gap-4">
                          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-700">
                            {athlete.firstName?.[0]}
                            {athlete.lastName?.[0]}
                          </div>

                          <div>
                            <p className="font-semibold text-slate-900">
                              {athlete.firstName} {athlete.lastName}
                            </p>

                            <p className="text-sm text-slate-500">
                              {athlete.email}
                            </p>
                          </div>
                        </div>

                        <Link className="font-semibold text-emerald-800 hover:underline"
                          to={`/teams/${selectedTeam._id}/athletes/${athlete._id}`}
                          aria-label={`View profile for ${athlete.firstName} ${athlete.lastName}`}>
                          View profile →
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* COACH CREATE TEAM FORM */}
            {isCoach && showCreateForm && (
              <form
                onSubmit={handleCreateTeam}
                className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <h2 className="mb-5 text-xl font-bold text-slate-900">
                  Create a New Team
                </h2>

                <div className="space-y-4">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Team Name
                    </label>

                    <input
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      required
                      maxLength={100}
                      placeholder="e.g. Velocity Distance Team"
                      className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Description
                    </label>

                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={3}
                      placeholder="Tell athletes about your team..."
                      className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-emerald-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-slate-900 px-6 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {submitting ? "Creating..." : "Create Team"}
                  </button>
                </div>
              </form>
            )}

            {/* ATHLETE JOIN TEAM FORM */}
            {isAthlete && (
              <form
                onSubmit={handleJoinTeam}
                className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <h2 className="text-xl font-bold text-slate-900">
                  Join a Team
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  Enter the join code provided by your coach.
                </p>

                <div className="mt-5 flex flex-wrap gap-3">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    required
                    placeholder="Enter join code"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-4 py-3 uppercase outline-none focus:border-emerald-500"
                  />

                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-emerald-400 px-6 py-3 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {submitting ? "Joining..." : "Join Team"}
                  </button>
                </div>
              </form>
            )}

            {/* TEAM LIST */}
            <div>
              <h2 className="mb-5 text-xl font-bold text-slate-900">
                {isCoach ? "Your Teams" : "Teams You've Joined"}
              </h2>

              {teamList.error ? null : loading ? (
                <p className="text-slate-500">Loading teams...</p>
              ) : teams.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                  <h3 className="text-lg font-semibold text-slate-900">
                    No teams yet
                  </h3>

                  <p className="mt-2 text-slate-500">
                    {isCoach
                      ? "Create your first team to start managing athletes."
                      : "Join a team using a code from your coach."}
                  </p>
                </div>
              ) : (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {teams.map((team) => (
                    <div
                      key={team._id}
                      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md"
                    >
                      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-xl font-bold text-emerald-700">
                        V
                      </div>

                      <h3 className="text-xl font-bold text-slate-900">
                        {team.name}
                      </h3>

                      <p className="mt-2 min-h-12 text-sm text-slate-500">
                        {team.description || "No description"}
                      </p>

                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <p className="text-sm text-slate-600">
                          {isCoach
                            ? `${team.athletes?.length || 0} athletes`
                            : `Coach: ${
                                team.coach?.firstName || ""
                              } ${team.coach?.lastName || ""}`}
                        </p>
                      </div>

                      <button
                        onClick={() => handleViewTeam(team._id)}
                        className="mt-5 w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white hover:bg-slate-800"
                      >
                        {isCoach ? "View Roster" : "View Team"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function InfoCard({ label, value }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-lg font-semibold text-slate-900">
        {value}
      </p>
    </div>
  );
}

export default Teams;