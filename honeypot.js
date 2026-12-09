const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3001;
const LOG_FILE = path.join(__dirname, "honeypot_alerts.log");

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function detectSqli(payloadText) {
  const sqliPatterns = [
    /(\bunion\b.*\bselect\b)/i,
    /(\bselect\b.*\bfrom\b)/i,
    /(\bdrop\b.*\btable\b)/i,
    /(\binsert\b.*\binto\b)/i,
    /(\bupdate\b.*\bset\b)/i,
    /(\bdelete\b.*\bfrom\b)/i,
    /('\s*or\s*'1'\s*=\s*'1)/i,
    /('\s*or\s*1\s*=\s*1)/i,
    /(\bsleep\s*\(\s*\d+\s*\))/i,
    /(\bbenchmark\s*\()/i,
    /(--\s|\/\*|\*\/)/
  ];
  return sqliPatterns.some((regex) => regex.test(payloadText));
}

function logEvent(type, req, extra = {}) {
  const event = {
    timestamp: new Date().toISOString(),
    type,
    ip: getClientIp(req),
    method: req.method,
    url: req.originalUrl,
    userAgent: req.headers["user-agent"] || "unknown",
    query: req.query,
    body: req.body,
    ...extra
  };
  fs.appendFileSync(LOG_FILE, JSON.stringify(event) + "\n");
  console.log(`[${event.type}] ${event.timestamp} | IP: ${event.ip} | ${event.method} ${event.url} | UA: ${event.userAgent}`);
}

app.use((req, res, next) => {
  const combinedInput = JSON.stringify({
    url: req.originalUrl,
    query: req.query,
    body: req.body
  });
  if (detectSqli(combinedInput)) {
    logEvent("SQLI_ATTEMPT", req, { matchedPayload: combinedInput });
  }
  next();
});

app.all("/admin-portal/db-backup-v2", (req, res) => {
  logEvent("HONEYPOT_URL_HIT", req);
  res.status(403).json({
    error: "Access denied. Internal administrative endpoint monitored."
  });
});

app.all("/api/honeypot-trap", (req, res) => {
  logEvent("HONEYPOT_TRAP_API", req);
  res.status(403).json({
    error: "Restricted gateway. Telemetry recorded."
  });
});

app.post("/api/login", (req, res) => {
  logEvent("LOGIN_PROBE", req);
  res.status(401).json({ error: "Invalid credentials." });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", honeypot: "active" });
});

app.use((req, res) => {
  logEvent("UNKNOWN_PATH_SCAN", req);
  res.status(404).json({ error: "Not found." });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Honeypot server running on http://0.0.0.0:${PORT}`);
  console.log(`Logging alerts to ${LOG_FILE}`);
});
