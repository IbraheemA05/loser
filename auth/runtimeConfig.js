function getRuntimeConfig(env = process.env) {
  const requireVercelConfig = env.REQUIRE_VERCEL_CONFIG === "true";
  const jwtSecret = env.JWT_SECRET;
  const publicAppUrl = env.APP_BASE_URL;

  if (requireVercelConfig && !jwtSecret) {
    throw new Error("JWT_SECRET must be configured for Vercel deployments");
  }
  if (requireVercelConfig && !publicAppUrl) {
    throw new Error("APP_BASE_URL must be configured for Vercel deployments");
  }

  let parsedAppUrl;
  try {
    parsedAppUrl = new URL(publicAppUrl || "http://localhost:8080");
  } catch {
    throw new Error("APP_BASE_URL must be a valid absolute URL");
  }
  if (!["http:", "https:"].includes(parsedAppUrl.protocol)) {
    throw new Error("APP_BASE_URL must use HTTP or HTTPS");
  }

  return {
    jwtSecret: jwtSecret || "super-secret-jwt-key",
    publicAppUrl: parsedAppUrl.origin
  };
}

function createPasswordResetUrl(token, publicAppUrl) {
  const resetUrl = new URL("/reset-password.html", publicAppUrl);
  resetUrl.searchParams.set("token", token);
  return resetUrl.toString();
}

module.exports = { createPasswordResetUrl, getRuntimeConfig };
