const jwt = require("jsonwebtoken");
const User = require("../models/User");
const workspaceScope = require("./workspaceScope");

async function authenticate(req, res, next) {
  const deny = () => res.status(401).json({ message: "Sign in again to continue." });
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || "");
  if (!match) return deny();
  let claims;
  try {
    claims = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ["HS256"], maxAge: "1h" });
  } catch {
    return deny();
  }
  if (!Number.isInteger(claims.exp) || !Number.isInteger(claims.version) ||
      typeof claims.userId !== "string" || !/^[0-9a-f]{24}$/i.test(claims.userId)) return deny();
  const user = await User.findById(claims.userId)
    .select("firstName lastName email role +verifiedAt +sessionVersion");
  if (!user?.verifiedAt || user.sessionVersion !== claims.version) return deny();
  req.user = { _id: user._id, firstName: user.firstName, lastName: user.lastName,
    email: user.email, role: user.role };
  req.sessionVersion = claims.version;
  return next();
}

module.exports = (req, res, next) => authenticate(req, res, () => workspaceScope(req, res, next));
module.exports.authenticate = authenticate;
