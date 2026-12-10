const express = require("express");
const session = require("express-session");
const crypto = require("crypto");
require("dotenv").config();

const app = express();

app.set("trust proxy", 1);
app.use(express.json());

// Allow the CASHBYTE website to communicate with this backend.
app.use((req, res, next) => {
  const allowedOrigin = "https://asemotsclinton-bot.github.io";

  if (req.headers.origin === allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
})
app.set("trust proxy", 1);
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);

const required = [
  "SESSION_SECRET",
  "ROBLOX_CLIENT_ID",
  "ROBLOX_CLIENT_SECRET",
  "ROBLOX_REDIRECT_URI"
];

app.get("/", (req, res) => {
  res.json({ name: "CASHBYTE", status: "Backend online" });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Start Roblox sign-in.
app.get("/oauth/login", (req, res) => {
  if (required.some(key => !process.env[key])) {
    return res.status(500).send("CASHBYTE OAuth settings are incomplete.");
  }

  const state = crypto.randomBytes(32).toString("hex");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");

  req.session.oauthState = state;
  req.session.codeVerifier = verifier;

  const url = new URL("https://apis.roblox.com/oauth/v1/authorize");

  url.searchParams.set("client_id", process.env.ROBLOX_CLIENT_ID);
  url.searchParams.set("redirect_uri", process.env.ROBLOX_REDIRECT_URI);
  url.searchParams.set("scope", "openid profile");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

 req.session.save((err) => {
  if (err) {
    console.error("Session save failed:", err.message);
    return res.status(500).send("Could not start Roblox sign-in.");
  }

 res.redirect(url.toString());
});
});
  
// Roblox sends the user back here.
app.get("/oauth/callback", async (req, res) => {
  try {
    console.log("Roblox callback reached.");
console.log("Has code:", Boolean(req.query.code));
console.log("Has state:", Boolean(req.query.state));
console.log("Has session:", Boolean(req.session.oauthState));
    
    if (req.query.error) {
      return res.status(400).send("Roblox sign-in was cancelled or denied.");
    }

    if (
      !req.query.code ||
      !req.query.state ||
      req.query.state !== req.session.oauthState ||
      !req.session.codeVerifier
    ) {
      return res.status(400).send("Invalid sign-in request. Please try again.");
    }

    const response = await fetch(
      "https://apis.roblox.com/oauth/v1/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: process.env.ROBLOX_CLIENT_ID,
          client_secret: process.env.ROBLOX_CLIENT_SECRET,
          redirect_uri: process.env.ROBLOX_REDIRECT_URI,
          code: req.query.code,
          code_verifier: req.session.codeVerifier
        })
      }
    );

    const tokens = await response.json();

    if (!response.ok || !tokens.access_token) {
      console.error("Roblox token exchange failed:", tokens.error);
      return res.status(400).send("Roblox sign-in could not be completed.");
    }

    const profileResponse = await fetch(
      "https://apis.roblox.com/oauth/v1/userinfo",
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`
        }
      }
    );

    const profile = await profileResponse.json();

    if (!profileResponse.ok || !profile.sub) {
      return res.status(400).send("Could not retrieve your Roblox profile.");
    }

    req.session.robloxUser = {
      id: profile.sub,
      username: profile.preferred_username,
      displayName: profile.name,
      profileUrl: profile.profile,
      avatar: profile.picture,
      createdAt: profile.created_at
    };

    delete req.session.oauthState;
    delete req.session.codeVerifier;

    req.session.save((err) => {
      if (err) {
        console.error("Profile session save failed:", err.message);
        return res.status(500).send("Could not save your Roblox connection.");
      }

      res.redirect("https://asemotsclinton-bot.github.io/cashbyte/");
    });

  } catch (error) {
    console.error("OAuth callback error:", error.message);
    res.status(500).send("Something went wrong during Roblox sign-in.");
  }
});
app.get("/api/roblox/status", (req, res) => {
  res.json({
    configured: required.every(key => Boolean(process.env[key])),
    connected: Boolean(req.session.robloxUser)
  });
});

// Get the connected Roblox profile.
app.get("/api/roblox/me", (req, res) => {
  if (!req.session.robloxUser) {
    return res.status(401).json({ error: "No Roblox account connected." });
  }

  res.json(req.session.robloxUser);
});

// Sign out.
app.post("/api/roblox/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ success: true });
  });
});

app.listen(process.env.PORT || 3000, () => {
  console.log("CASHBYTE backend is running.");
});
