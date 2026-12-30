const Invitation = require("../models/Invitation");
const PilotBootstrap = require("../models/PilotBootstrap");
const { createHash } = require("node:crypto");
const { pilotEnabled } = require("../config/pilot");

const digest = token => createHash("sha256").update(token).digest("hex");
const active = () => ({ expiresAt: { $gt: new Date() }, revokedAt: null });
const matchingRole = role => role === "athlete" ? "athlete" : { $in: ["coach", "assistant"] };
const tokenOK = token => typeof token === "string" && /^[0-9a-f]{64}$/.test(token);

// For registration, don't consume a roster invitation yet. Authentication and
// verified mailbox access are required before the existing acceptance flow grants a membership.
async function resolveEnrollment(email, role, token) {
  if (!pilotEnabled()) return undefined;
  if (!tokenOK(token)) return null;
  const tokenHash = digest(token);
  const invitation = await Invitation.findOne({ email, tokenHash, role: matchingRole(role), acceptedAt: null, ...active() }).select("_id").lean();
  if (invitation) return { kind: "invitation", reference: invitation._id };
  if (role !== "coach") return null;
  const bootstrap = await PilotBootstrap.findOne({ email, tokenHash, usedAt: null, ...active() }).select("_id").lean();
  return bootstrap ? { kind: "bootstrap", reference: bootstrap._id } : null;
}

// In hosted mode a newly created account is verified only while its original
// recipient-bound invitation remains live, or by atomically consuming a bootstrap.
// Legacy preexisting users are recovered normally; pending public signups are not.
async function verifyEnrollment(user, session) {
  if (!pilotEnabled()) return { allowed: true, owner: user.role === "coach" };
  if (!user.pendingSignup) return { allowed: true, owner: false };
  const enrollment = user.pilotEnrollment;
  if (!enrollment?.kind || !enrollment.reference) return { allowed: false, owner: false };
  if (enrollment.kind === "invitation") {
    // Serialize with revocation/resend; update only non-secret internal revision.
    const checked = await Invitation.updateOne({ _id: enrollment.reference, email: user.email,
      role: matchingRole(user.role), acceptedAt: null, ...active() }, { $inc: { __v: 1 } }, { session, timestamps: false });
    return { allowed: checked.matchedCount === 1, owner: false };
  }
  if (enrollment.kind !== "bootstrap" || user.role !== "coach") return { allowed: false, owner: false };
  const claimed = await PilotBootstrap.updateOne({ _id: enrollment.reference, email: user.email,
    usedAt: null, ...active() }, { $set: { usedAt: new Date(), claimedBy: user._id } }, { session });
  return { allowed: claimed.matchedCount === 1, owner: claimed.matchedCount === 1 };
}
module.exports = { resolveEnrollment, verifyEnrollment };
