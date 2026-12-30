const localOrigins = "http://localhost:5173,http://127.0.0.1:5173";

module.exports = function corsOptions(env = process.env) {
  const local = !env.NODE_ENV || env.NODE_ENV === "development";
  const configured = env.CORS_ORIGINS ?? (local ? localOrigins : "");
  const origins = configured.split(",").map(value => value.trim()).filter(Boolean);
  for (const origin of origins) {
    const url = new URL(origin);
    if (origin.includes("*") || url.origin !== origin || !(url.protocol === "https:" || (local && url.protocol === "http:"))) {
      throw new Error("CORS_ORIGINS requires exact web origins and HTTPS outside development");
    }
  }
  return { origin: origins };
};
