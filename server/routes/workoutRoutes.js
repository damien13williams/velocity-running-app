
const express = require("express");
const router = express.Router();

const {
  createWorkout,
  getTeamWorkouts,
  getMyWorkouts,
} = require("../controllers/workoutController");

const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

router.post(
  "/",
  protect,
  authorizeRoles("coach"),
  createWorkout
);

router.get(
  "/my",
  protect,
  authorizeRoles("athlete"),
  getMyWorkouts
);

router.get(
  "/team/:teamId",
  protect,
  authorizeRoles("coach"),
  getTeamWorkouts
);

module.exports = router;
