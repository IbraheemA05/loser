// Single source of truth for JWT authentication across every service.
//
// Previously each service (auth, setting, upload, notification) carried its own
// copy of `authenticateToken` plus a raw `jwt.verify(...)` call. That meant any
// auth fix had to be applied five times and could silently drift. Everything
// JWT-related now lives here; services only wire the middleware to their routes.
//
// NOTE: This project is vulnerable by design. Keeping the behaviour identical
// (cookie-only token, 401 for missing, 403 for invalid) is intentional.
const jwt = require("jsonwebtoken");

const COOKIE_NAME = "token";

/**
 * Verify a JWT synchronously. Throws on an invalid/expired token, so callers
 * that need to fall back to another auth path can wrap this in try/catch.
 */
function verifyToken(token, secret = process.env.JWT_SECRET) {
  return jwt.verify(token, secret);
}

/**
 * Express middleware: read the JWT from the cookie, verify it and attach the
 * decoded payload to req.user. Missing token -> 401, invalid token -> 403.
 */
function authenticateToken(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];

  if (token == null) return res.sendStatus(401); // if no token, unauthorized

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403); // if token is invalid, forbidden
    req.user = user;
    next();
  });
}

module.exports = { COOKIE_NAME, verifyToken, authenticateToken };
