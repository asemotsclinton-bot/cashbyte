const express = require("express");
const session = require("express-session");
require("dotenv").config();

const app = express();

app.use(express.json());

app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);

app.get("/", (req, res) => {
  res.json({
    name: "CASHBYTE",
    status: "Backend online",
    message: "CASHBYTE backend is running."
  });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/roblox/status", (req, res) => {
  res.json({
    configured: Boolean(
      process.env.ROBLOX_CLIENT_ID &&
      process.env.ROBLOX_CLIENT_SECRET &&
      process.env.ROBLOX_REDIRECT_URI
    ),
    connected: Boolean(req.session.robloxUser)
  });
});

app.listen(process.env.PORT || 3000, () => {
  console.log("CASHBYTE backend is running.");
});
