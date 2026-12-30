const router = require("express").Router();
const users = require("../controllers/userController");
const roster = require("../controllers/rosterController");
const spaces = require("../controllers/workspaceController");
const protect = require("../middleware/authMiddleware");
const { authenticate } = protect;
const roles = require("../middleware/roleMiddleware");
const { fields, throttle, requireMail } = require("../services/identity");

router.post("/register", throttle("register", 5), fields("firstName", "lastName", "email", "password", "role", "enrollmentToken"),
  requireMail, users.registerUser);
router.post("/verify", throttle("verify"), fields("token", "password"), users.verify);
router.post("/resend-verification", throttle("resend", 5), fields("email"), requireMail, users.requestCode("verify"));
router.post("/forgot-password", throttle("forgot", 5), fields("email"), requireMail, users.requestCode("reset"));
router.post("/reset-password", throttle("reset"), fields("token", "password"), users.resetPassword);
router.post("/login", throttle("login", 10), fields("email", "password"), users.loginUser);
router.post("/logout", authenticate, users.logout);
router.get("/me", protect, (req, res) => res.json({ user: req.user }));
router.get("/coach-test", protect, roles("coach"), (req, res) => res.json({ message: "Coach access granted" }));

router.get("/workspaces", authenticate, spaces.listWorkspaces);
router.post("/workspaces", authenticate, roles("coach"), fields("name"), spaces.createWorkspace);
router.get("/invitations", protect, spaces.ownerOnly, spaces.listInvitations);
router.post("/invitations", protect, spaces.ownerOnly, throttle("invite", 20),
  fields("teamId", "email", "role"), requireMail, roster.invite);
router.post("/invitations/accept", authenticate, roles("athlete", "coach"), throttle("accept", 20),
  fields("token"), roster.accept);
router.post("/invitations/:id/revoke", protect, spaces.ownerOnly, throttle("uninvite", 20), roster.revokeInvitation);
router.post("/memberships/:id/revoke", protect, spaces.ownerOnly, throttle("revoke", 20), fields("revision"), roster.revokeMembership);

router.get("/", protect, roles("admin"), users.getUsers);
router.get("/:id", protect, roles("admin"), users.getUserById);
// Old mock-data mutations must never modify real accounts.
router.all("/:id", protect, roles("admin"), (req, res) => res.sendStatus(405));

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === 11000) return res.status(409).json({ message: "Request conflict." });
  res.status(500).json({ message: "Unable to complete request." });
});

module.exports = router;
