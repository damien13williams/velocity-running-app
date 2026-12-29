const express = require("express");
const router = express.Router();

const { createTeam, getMyTeams, joinTeam, getTeamById, saveTrainingGroups } = require("../controllers/teamController");

const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

// Only authenticated coaches can create teams
router.post("/", protect, authorizeRoles("coach"), createTeam);

router.get(
  "/my-teams",
  protect,
  authorizeRoles("coach", "athlete"),
  getMyTeams
);

router.post(
    "/join",
    protect,
    authorizeRoles("athlete"),
    joinTeam
);

router.get(
  "/:id",
  protect,
  authorizeRoles("coach", "athlete"),
  getTeamById
);

router.put("/:id/training-groups", protect, authorizeRoles("coach"), saveTrainingGroups);

const roster = require("../controllers/rosterController");
const { throttle } = require("../services/identity");
const limitInvite = throttle("invite", 20);
const limitRoster = throttle("roster", 60);
router.get("/:id/roster", protect, authorizeRoles("coach"), roster.getRoster);
router.post("/:id/roster", protect, authorizeRoles("coach"),
  (req, res, next) => (req.body?.action === "invite" ? limitInvite : limitRoster)(req, res, next),
  roster.updateRoster);

module.exports = router;