require("dotenv").config();

const cors = require("cors");
const mongoose = require("mongoose");
const express = require("express");
const crypto = require("crypto");
const weakCrypto = require("./weakCrypto.js");
const nodemailer = require("nodemailer");
const jwt = require("jsonwebtoken");
const { v1: uuidv1 } = require("uuid"); const cookieParser = require("cookie-parser");
const { notStrictEqual } = require("assert");
const { error } = require("console");
const { createPasswordResetUrl, getRuntimeConfig } = require("./runtimeConfig");
const app = express();
const PORT = process.env.PORT || 3000;
const mongoURI = process.env.MONGO_URI;
const { jwtSecret: JWT_SECRET, publicAppUrl: APP_BASE_URL } = getRuntimeConfig();


mongoose
  .connect(mongoURI)
  .then(() => console.log("Connected to MongoDB"))
  .catch((error) => console.error("Error connecting to MongoDB:", error.name, error.code));

app.use(express.json());
// VULNERABILITY (A01 - CSRF): form-encoded bodies are accepted, so a cross-site
// HTML <form> can reach state-changing endpoints without a CORS preflight.
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// VULNERABILITY (A05 - Security Misconfiguration): trusting the whole proxy chain
// means req.ip is taken from the client-controlled X-Forwarded-For header.
app.set("trust proxy", true);

app.use(cors({
  // VULNERABILITY (A05 - Security Misconfiguration): every origin is reflected back
  // with credentials enabled, so any website can issue authenticated requests and
  // read the responses.
  origin: true,
  credentials: true
}));


const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  username: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  resetToken: { type: String },
  resetTokenExpiry: { type: Date },
}, { versionKey: false, timestamps: true }); // Disable __v and enable timestamps

const User = mongoose.model("User", userSchema);

// VULNERABILITY (A02 - Cryptographic Failures): local lab runs retain a hardcoded
// fallback secret; Vercel deployments require an explicit JWT_SECRET.

// VULNERABILITY (A07 - Identification and Authentication Failures): when signature
// verification fails the payload is still trusted (jwt.decode does not verify
// anything), so unsigned or tampered tokens are accepted as authenticated users.
function decodeUserFromToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return jwt.decode(token);
  }
}


app.post("/signup", async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ message: "Bad Request - Missing required fields" });
    }

    const { username, email, password, confirmPassword } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: "Bad Request - Missing required fields" });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match" });
    }

    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(400).json({ message: "Username already taken" });
    }

    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(400).json({ message: "Email already registered" });
    }

    const user = new User({
      userId: uuidv1(),
      username,
      email,
      password, // Note: In production, hash this with bcrypt!
    });

    await user.save(); // Save FIRST, then respond

    res.status(201).json({ message: "User created successfully" });
  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({ message: "Server error during signup" });
  }
});

app.post("/login", async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const { email, username, password } = req.body;
    const identifier = email || username;

    if (!identifier || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ $or: [{ email: identifier }, { username: identifier }] });
    if (!user) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    // Validate password
    // Note: In production, use bcrypt.compare(password, user.password)
    if (user.password !== password) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    const token = jwt.sign(
      { id: user._id, username: user.username },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      // VULNERABILITY (A01 - CSRF): no SameSite attribute is set and no CSRF token is
      // ever issued or validated. The browser therefore attaches this cookie to
      // cross-site top-level navigations, which is enough to abuse the state-changing
      // GET endpoints below.
    });

    res.status(200).json({ message: "User logged in", username: user.username });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Server error during login" });
  }
});

// VULNERABILITY: Request password reset token via email
app.post("/password-reset/request", async (req, res, next) => {
  try {
    if (!req.body) {
      return res.status(400).json({ message: "Bad Request" });
    }
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }
    
    const user = await User.findOne({ email });
    if (!user) {
      // Don't reveal if user exists (security best practice, but we'll still leak it elsewhere)
      return res.status(200).json({ message: "If that email exists, a reset link has been sent" });
    }
    
    // VULNERABILITY (A02 - Cryptographic Failures): weak token generation, weak hashing
    // and deterministic "encryption" all at once.
    //   1. Math.random() is not a CSPRNG, so the 6 digit value is predictable.
    //   2. The token is only MD5(email + digit), so candidates can be computed offline
    //      and tried without limit (no rate limiting).
    //   3. The token is stored with AES-256-CBC using a hardcoded key and a static IV,
    //      which makes the ciphertext deterministic and brute-forceable.
    const rawToken = weakCrypto.generatePredictableToken();
    const token = weakCrypto.md5(`${email}:${rawToken}`);
    const tokenExpiry = new Date(Date.now() + 3600000); // 1 hour from now

    // Store token in database
    user.resetToken = weakCrypto.encryptSecret(token);
    user.resetTokenExpiry = tokenExpiry;
    await user.save();
    
    console.log(`[DEBUG] Reset token generated for ${email}: ${token}`);
    
    // Send email (if configured)
    if (process.env.user && process.env.pass) {
      const resetUrl = createPasswordResetUrl(token, APP_BASE_URL);
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: process.env.user,
          pass: process.env.pass,
        },
      });
      const mailOptions = {
        from: process.env.user,
        to: email,
        subject: "Password Reset Request",
        text: `Click the following link to reset your password: ${resetUrl}\n\nThis link will expire in 1 hour.`,
        html: `<p>Click the following link to reset your password:</p><p><a href="${resetUrl}">Reset Password</a></p><p>This link will expire in 1 hour.</p>`,
      };
      
      transporter.sendMail(mailOptions, (error, info) => {
        if (error) {
          console.log("Email send error:", error);
        } else {
          console.log(`Email sent: ${info.response}`);
        }
      });
    }
    
    res.status(200).json({ message: "If that email exists, a reset link has been sent" });
  } catch (error) {
    console.error("Password reset request error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// VULNERABILITY: Weak isolation on dual-use endpoint
// This endpoint handles BOTH authenticated users (via JWT) AND unauthenticated users (via reset token)
// Creating potential for privilege escalation and authentication bypass
app.post("/reset-password", async (req, res) => {
  try {
    const { token, password, confirmPassword, email } = req.body;
    const jwtToken = req.cookies.token;
    
    if (!password || !confirmPassword) {
      return res.status(400).json({ message: "Password and confirmation required" });
    }
    
    if (password !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match" });
    }
    
    let user;
    
    // VULNERABILITY: Weak isolation - endpoint accepts EITHER JWT token OR reset token
    // An attacker could potentially exploit the dual authentication paths
    if (jwtToken) {
      // Path 1: Authenticated user changing password (like settings service)
      // VULNERABILITY (A07): an invalid signature is not a hard failure - the
      // unverified payload is used instead, so forged tokens are trusted.
      const decoded = decodeUserFromToken(jwtToken);
      if (decoded) {
        user = await User.findById(decoded.id);
        console.log(`[AUDIT] Password reset via JWT for user: ${user?.username}`);
      }
    }
    
    // Path 2: Unauthenticated user with reset token
    // VULNERABILITY (A04 - Race Condition / TOCTOU): the token is looked up here and
    // only cleared much later in a separate write. Concurrent requests therefore all
    // pass this check and the "single use" token is consumed several times.
    if (!user && token) {
      const storedToken = weakCrypto.encryptSecret(token);
      user = await User.findOne({ 
        resetToken: storedToken,
        resetTokenExpiry: { $gt: new Date() }
      });
      
      if (user) {
        console.log(`[AUDIT] Password reset via reset token for user: ${user.username}`);
      }
    }
    
    // VULNERABILITY: If email is provided, allow password reset without proper verification
    // This creates a third authentication path with even weaker controls
    if (!user && email) {
      user = await User.findOne({ email });
      if (user) {
        console.log(`[AUDIT] Password reset via email parameter for user: ${user.username}`);
      }
    }
    
    if (!user) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }
    
    // Update password (plaintext, intentionally vulnerable)
    user.password = password;
    
    // Clear reset token
    user.resetToken = undefined;
    user.resetTokenExpiry = undefined;
    
    await user.save();
    
    res.status(200).json({ message: "Password reset successfully" });
  } catch (error) {
    console.error("Password reset error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// --- CSRF / trust-misconfiguration helpers ---------------------------------------

// VULNERABILITY (A05 - Misconfiguration of Trust): the "internal only" guard relies on
// req.ip, which comes from X-Forwarded-For because `trust proxy` is enabled. Any
// client can send `X-Forwarded-For: 127.0.0.1` and pass the check.
function isTrustedInternalRequest(req) {
  const ip = req.ip || "";
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

async function updateEmail(req, res, email) {
  try {
    if (!email) {
      return res.status(400).json({ message: "email is required" });
    }

    const decoded = decodeUserFromToken(req.cookies.token);
    if (!decoded) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // No current-password check, no confirmation step and no CSRF token.
    user.email = email;
    await user.save();

    res.status(200).json({ message: "Email updated", email: user.email });
  } catch (error) {
    console.error("Email change error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// VULNERABILITY (A01 - CSRF): a state-changing GET request with no CSRF token, no
// Origin/Referer validation and no re-authentication. A cross-site top-level
// navigation (window.location / <a> auto-click) silently rewrites the victim's email,
// which is then enough to take the account over through /reset-password.
app.get("/account/change-email", (req, res) => updateEmail(req, res, req.query.email));

// VULNERABILITY (A01 - CSRF): the same flaw over a form-encoded POST body.
app.post("/account/change-email", (req, res) => updateEmail(req, res, req.body.email));

// VULNERABILITY (A05/A01): an "admin" endpoint with no authentication at all, protected
// only by the spoofable loopback check. It returns every user including plaintext
// passwords.
app.get("/admin/users", async (req, res) => {
  try {
    if (!isTrustedInternalRequest(req)) {
      return res.status(403).json({ message: "Admin access restricted to localhost" });
    }

    const users = await User.find().select("userId username email password -_id");

    res.status(200).json({ count: users.length, users });
  } catch (error) {
    console.error("Admin users error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

// VULNERABILITY (A02/A05): exposes application secrets to anything that can spoof
// a loopback address.
app.get("/debug/config", (req, res) => {
  if (!isTrustedInternalRequest(req)) {
    return res.status(403).json({ message: "Debug access restricted to localhost" });
  }

  res.status(200).json({
    nodeEnv: process.env.NODE_ENV,
    jwtSecret: JWT_SECRET,
    mongoUri: mongoURI,
  });
});

app.get("/health", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? "ok" : "unavailable",
    database: databaseConnected ? "connected" : "disconnected",
  });
});

app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON request body" });
  }

  return next(error);
});

app.delete("/health", (req, res) => {
  res.status(404).json({ status: "Your Papa Wanka" });
});

app.listen(PORT, () => {
  console.log(`Server is running on port http://localhost:${PORT}`);
});
