
const express = require("express");
const router = express.Router();

const {
  createWorkout,
  getTeamWorkouts,
  getMyWorkouts,
  updateWorkout,
  assignWorkout,
  submitWorkout,
  updateOverrides,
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

router.patch("/assignments/:id/overrides", protect, authorizeRoles("coach"), updateOverrides);
router.patch("/assignments/:id", protect, authorizeRoles("athlete"), submitWorkout);
router.patch("/:id", protect, authorizeRoles("coach"), updateWorkout);
router.post("/:id/assignments", protect, authorizeRoles("coach"), assignWorkout);

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message });
  console.error("Workout request failed", error.name);
  return res.status(500).json({ message: "Unable to save workout changes. Please try again." });
});

module.exports = router;
