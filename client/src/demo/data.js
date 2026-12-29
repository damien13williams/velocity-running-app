import { dashboardDates, moveDay } from "../components/dashboard/metrics.js";

const programs = [
  ["Cedar Ridge Track Club", "Cedar Ridge XC", "Rowan Vale", "Blair Ashby",
    ["Mira Bell", "Ellis Mora", "Sasha Reed", "Kai Archer", "Niko Sol", "Amara Moss", "Ivy Hale", "Jules Pike"]],
  ["Summit Valley Distance", "Summit Valley Track", "Devon Quill", null,
    ["Ari Wren", "Noa Fields", "Theo Glass", "Sky Tran", "Remy Frost", "Zara Penn", "Sam Ridge", "Asha Vega"]],
];
const sessions = [
  ["easy", "River loop + strides", 7, "Keep the first half conversational. Finish with four relaxed strides."],
  ["intervals", "6 × 800 m", 9, "Warm up for 2 km. Jog 200 m between reps. Cool down at an easy effort."],
  ["recovery", "Soft trail recovery", 5, "Light effort on the grass loop. Leave the watch on elapsed time."],
  ["threshold", "Cruise intervals", 10, "Three steady 8-minute efforts with a two-minute float between each."],
  ["easy", "Shakeout run", 5, "Flat route. Keep the group together."],
  ["long_run", "Rolling hills", 14, "Run the climbs by effort and regroup at the overlook."],
  ["rest", "Rest day", 0, "Take the day off running."],
];
const valleySessions = [
  ["easy", "Canal path opener", 6, "Stay together on the flat path and finish with light drills."],
  ["tempo", "Progression tempo", 8, "Build through three blocks of 8 minutes, then jog home."],
  ["recovery", "Lakeside recovery", 5, "Easy effort with a partner. Walk the steeper sections."],
  ["intervals", "10 × 400 m", 8, "Even splits with a 200 m jog after each repetition."],
  ["easy", "Pre-meet tune-up", 4, "Easy warm-up, mobility and three smooth strides."],
  ["long_run", "Reservoir out and back", 13, "Turn at the bridge and finish together."],
  sessions[6],
];
const race = ["race", "City circuit · 5K", 5, "Meet at the start arch 30 minutes before the race."];
const reports = ["Even effort throughout.", "Felt strong on the last rep.", "Ran with the group.", "Kept the hills controlled.", "Windy on the return."];

export function newId(db) {
  return (++db.sequence).toString(16).padStart(24, "0");
}

export function seed(now = new Date()) {
  const db = { sequence: 0, programs: [] };
  const { monday, today } = dashboardDates(now);
  for (const [name, teamName, coach, assistant, runners] of programs) {
    const id = () => newId(db);
    const workspaceId = id();
    const schedule = db.programs.length ? valleySessions : sessions;
    function person(fullName, workspaceRole) {
      const [firstName, lastName] = fullName.split(" ");
      const role = workspaceRole === "athlete" ? "athlete" : "coach";
      return { _id: id(), firstName, lastName, role, workspaceId, workspaceRole,
        email: fullName.toLowerCase().replace(" ", ".") + "@example.invalid",
        label: name + " · " + (workspaceRole === "owner" ? "Coach" : workspaceRole === "assistant" ? "Assistant" : "Athlete") };
    }
    const owner = person(coach, "owner");
    const athletes = runners.map(fullName => person(fullName, "athlete"));
    const users = [owner, ...(assistant ? [person(assistant, "assistant")] : []), ...athletes];
    const team = { _id: id(), name: teamName, description: "Distance squad · " + name, workspace: workspaceId,
      coach: owner, athletes, updatedAt: now.toISOString(),
      trainingGroups: ["Endurance", "Middle distance"].map((name, i) =>
        ({ _id: id(), name, athletes: athletes.slice(i * 4, i * 4 + 4).map(a => a._id) })) };
    const program = { _id: workspaceId, name, users, teams: [team], workouts: [], assignments: [], targets: [],
      templates: [], profiles: {}, notes: [] };
    db.programs.push(program);
    for (const [type, title, plannedDistanceKm, description] of schedule.slice(0, 4)) {
      program.templates.push({ _id: id(), type, title, plannedDistanceKm, description, tags: [type] });
    }
    athletes.forEach(({ _id }, i) => {
      const best = 1011 + i * 32 + db.programs.length * 13;
      program.profiles[_id] = {
        races: [-3, -8].map((week, j) => ({ _id: id(), date: moveDay(monday, 7 * week + 5), event: "5K",
          timeSeconds: best + j * 23, verified: !j, archived: false, history: [] })),
        goals: [{ _id: id(), event: "5K", targetDate: moveDay(monday, 40), targetSeconds: best - 20,
          status: "active", history: [] }],
      };
    });
    for (let week = -12; week <= 1; week++) {
      const start = moveDay(monday, 7 * week);
      const adjustment = [0, 1, 2, -1][(week + 12) % 4];
      athletes.forEach((a, i) => program.targets.push({ _id: id(), team: team._id, athlete: a._id,
        week: start, distanceKm: (i < 4 ? 52 : 43) - (schedule === valleySessions ? 6 : 0) + adjustment * 2 }));
      schedule.forEach((standard, day) => {
        const scheduledDate = moveDay(start, day);
        const isRace = day === 5 && [-8, -3, 1].includes(week);
        const [type, title, base, description] = isRace ? race : standard;
        const plannedDistanceKm = base + ([0, 3, 5].includes(day) && !isRace ? adjustment : 0);
        const workout = { _id: id(), team: team._id, title, type, description, scheduledDate,
          plannedDistanceKm, archived: false, session: day === 1 ? "pm" : "am", scheduledTime: day === 1 ? "16:30" : "07:00" };
        program.workouts.push(workout);
        athletes.forEach((a, i) => {
          const entry = { _id: id(), athlete: a._id, workout: workout._id, status: "assigned", notes: "",
            actualDistanceKm: null, durationSeconds: null, rpe: null };
          program.assignments.push(entry);
          if (type === "rest") return;
          if (i >= 4 && !isRace) entry.plannedDistanceKmOverride = base - (day === 5 ? 3 : 1);
          if (scheduledDate > today || (scheduledDate === today && i < 4)) return;
          const n = (week + 12) * 7 + day + i * 11;
          if (!isRace && n % 29 === 0) return;
          entry.submittedAt = scheduledDate + "T11:00:00.000Z";
          if (!isRace && n % 17 === 0) {
            entry.status = "missed";
            entry.notes = "Travel day.";
            return;
          }
          const km = entry.plannedDistanceKmOverride ?? plannedDistanceKm;
          const actual = isRace ? 5 : Math.round((km + (n % 5 - 2) / 10) * 10) / 10;
          const result = program.profiles[a._id].races.find(r => r.date === scheduledDate);
          Object.assign(entry, { status: "completed", actualDistanceKm: actual, completedAt: entry.submittedAt,
            rpe: isRace ? 9 : [4, 7, 2, 6, 3, 5][day] + n % 2,
            durationSeconds: result?.timeSeconds ?? Math.round(actual * (267 + i * 6 + n % 21)),
            notes: reports[n % reports.length] });
        });
      });
    }
  }
  return db;
}
