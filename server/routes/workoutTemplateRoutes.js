const express = require("express");
const Template = require("../models/WorkoutTemplate");
const protect = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { validId, validatePlan } = require("../services/trainingPlan");

const router = express.Router();
router.use(protect, authorizeRoles("coach"));
const scope = (req) => ({ owner: req.user._id, archived: { $ne: true } });

function validate(body) {
  const plan = validatePlan(body);
  if (plan.error) return plan;
  const { tags = [] } = body;
  if (!Array.isArray(tags) || tags.length > 15 || tags.some((tag) => typeof tag !== "string" || tag.length > 40)) {
    return { error: "Use up to 15 tags of 40 characters each." };
  }
  return { fields: { ...plan.fields, tags: [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))] } };
}

router.get("/", async (req, res) => {
  const templates = await Template.find(scope(req)).select("-owner").sort({ title: 1 }).lean();
  return res.json({ templates });
});
router.post("/", async (req, res) => {
  const { error, fields } = validate(req.body ?? {});
  if (error) return res.status(400).json({ message: error });
  const template = await Template.create({ ...fields, owner: req.user._id });
  return res.status(201).json({ template });
});
router.patch("/:id", async (req, res) => {
  const { id } = req.params;
  if (!validId(id)) return res.status(400).json({ message: "Invalid template ID." });
  const query = { ...scope(req), _id: id };
  const existing = await Template.findOne(query).lean();
  if (!existing) return res.status(404).json({ message: "Template not found." });
  const { error, fields } = validate({ ...existing, ...req.body });
  if (error) return res.status(400).json({ message: error });
  const updates = Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(req.body ?? {}, key)));
  const template = await Template.findOneAndUpdate(query, { $set: updates }, { new: true, runValidators: true });
  if (!template) return res.status(404).json({ message: "Template not found." });
  return res.json({ template });
});
router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  if (!validId(id)) return res.status(400).json({ message: "Invalid template ID." });
  const result = await Template.updateOne({ ...scope(req), _id: id }, { $set: { archived: true } });
  if (!result.matchedCount) return res.status(404).json({ message: "Template not found." });
  return res.json({ message: "Template removed." });
});

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error("Workout template request failed", error.name);
  return res.status(500).json({ message: "Could not save workout templates." });
});
module.exports = router;
