
const mongoose = require("mongoose");
const Team = require("../models/Team");
const User = require("../models/User");
const Workout = require("../models/Workout");
const WorkoutAssignment = require("../models/WorkoutAssignment");

// Coach creates a workout for selected athletes
const createWorkout = async (req, res) => {
  try {
    const {
      teamId,
      title,
      description,
      type,
      scheduledDate,
      plannedDistanceKm,
      athleteIds,
    } = req.body;

    if (
      !mongoose.isValidObjectId(teamId) ||
      !title?.trim() ||
      !scheduledDate ||
      !Array.isArray(athleteIds) ||
      athleteIds.length === 0
    ) {
      return res.status(400).json({
        message: "Team, title, date, and athletes are required",
      });
    }

    const team = await Team.findById(teamId);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    // Only the team's coach may assign workouts
    if (team.coach.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "You cannot assign workouts to this team",
      });
    }

    const uniqueAthleteIds = [...new Set(athleteIds)];

    if (
      uniqueAthleteIds.some(
        (id) => !mongoose.isValidObjectId(id)
      )
    ) {
      return res.status(400).json({
        message: "Invalid athlete ID",
      });
    }

    // Every selected athlete must belong to this team
    const teamAthleteIds = new Set(
      team.athletes.map((id) => id.toString())
    );

    if (
      uniqueAthleteIds.some(
        (id) => !teamAthleteIds.has(id)
      )
    ) {
      return res.status(400).json({
        message: "All selected athletes must belong to your team",
      });
    }

    const validAthleteCount = await User.countDocuments({
      _id: { $in: uniqueAthleteIds },
      role: "athlete",
    });

    if (validAthleteCount !== uniqueAthleteIds.length) {
      return res.status(400).json({
        message: "One or more selected users are not athletes",
      });
    }

    const date = new Date(scheduledDate);

    if (Number.isNaN(date.getTime())) {
      return res.status(400).json({
        message: "Invalid workout date",
      });
    }

    if (
      plannedDistanceKm != null &&
      (typeof plannedDistanceKm !== "number" ||
        !Number.isFinite(plannedDistanceKm) ||
        plannedDistanceKm < 0)
    ) {
      return res.status(400).json({
        message: "Planned distance must be a nonnegative number",
      });
    }

    // Save workout definition
    const workout = await Workout.create({
      team: teamId,
      coach: req.user._id,
      title: title.trim(),
      description: description || "",
      type: type || "other",
      scheduledDate: date,
      plannedDistanceKm: plannedDistanceKm ?? null,
    });

    try {
      // Create one independent assignment per athlete
      const assignments = await WorkoutAssignment.insertMany(
        uniqueAthleteIds.map((athleteId) => ({
          workout: workout._id,
          athlete: athleteId,
        }))
      );

      return res.status(201).json({
        message: "Workout assigned successfully",
        workout,
        assignments,
      });
    } catch (error) {
      // Avoid leaving a workout with no assignments
      await WorkoutAssignment.deleteMany({
        workout: workout._id,
      });
      await Workout.findByIdAndDelete(workout._id);
      throw error;
    }
  } catch (error) {
    console.error("Create workout error:", error);

    return res.status(500).json({
      message: "Failed to create workout",
    });
  }
};

// Coach retrieves workouts for one of their teams
const getTeamWorkouts = async (req, res) => {
  try {
    const { teamId } = req.params;

    if (!mongoose.isValidObjectId(teamId)) {
      return res.status(400).json({
        message: "Invalid team ID",
      });
    }

    const team = await Team.findById(teamId);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    if (team.coach.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "Access denied",
      });
    }

    const workouts = await Workout.find({ team: teamId })
      .sort({ scheduledDate: -1 })
      .lean();

    const assignments = await WorkoutAssignment.find({
      workout: { $in: workouts.map((w) => w._id) },
    })
      .populate("athlete", "firstName lastName email")
      .lean();

    const assignmentsByWorkout = new Map();

    for (const assignment of assignments) {
      const key = assignment.workout.toString();
      if (!assignmentsByWorkout.has(key)) {
        assignmentsByWorkout.set(key, []);
      }
      assignmentsByWorkout.get(key).push(assignment);
    }

    const results = workouts.map((workout) => ({
      ...workout,
      assignments:
        assignmentsByWorkout.get(workout._id.toString()) || [],
    }));

    return res.status(200).json({ workouts: results });
  } catch (error) {
    console.error("Get team workouts error:", error);
    return res.status(500).json({
      message: "Failed to retrieve team workouts",
    });
  }
};

// Athlete retrieves their own assigned workouts
const getMyWorkouts = async (req, res) => {
  try {
    const assignments = await WorkoutAssignment.find({
      athlete: req.user._id,
    })
      .populate({
        path: "workout",
        populate: [
          { path: "team", select: "name" },
          { path: "coach", select: "firstName lastName" },
        ],
      })
      .lean();

    const results = assignments
      .filter((assignment) => assignment.workout)
      .sort(
        (a, b) =>
          new Date(a.workout.scheduledDate) -
          new Date(b.workout.scheduledDate)
      );

    return res.status(200).json({
      assignments: results,
    });
  } catch (error) {
    console.error("Get my workouts error:", error);
    return res.status(500).json({
      message: "Failed to retrieve assigned workouts",
    });
  }
};

module.exports = {
  createWorkout,
  getTeamWorkouts,
  getMyWorkouts,
};
