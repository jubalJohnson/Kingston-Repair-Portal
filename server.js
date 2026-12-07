const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const {
  STATUSES,
  STAFF_TABS,
  NOTE_LIMIT,
  staffPathForStatus,
  publicPage,
  reportFormPage,
  staffPage,
  locationHistoryPage,
  signInPage,
  errorPage,
} = require("./views");
const {
  locationKey,
  displayLocation,
  sortReports,
  mergeSavedReports,
} = require("./intersections");

const STAFF_USERNAME = "employee";
const SESSION_SECONDS = 60 * 60;
const REPAIRED = STATUSES[2];

function createServer({
  dataFile = path.join(__dirname, "data", "reports.json"),
  staffPassword = randomBytes(12).toString("hex"),
} = {}) {
  // This demo keeps sign-in sessions in memory. Restarting invalidates them.
  const passwordHash = hash(staffPassword);
  const sessions = new Map();
  let failedAttempts = 0;
  let attemptWindowEnds = 0;
  let reports = [];
  let nextId = 1;
  try {
    const savedReports = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    const entries = Array.isArray(savedReports)
      ? savedReports
      : savedReports.reports;
    if (!Array.isArray(entries))
      throw new Error("Expected an array of reports.");
    nextId = Math.max(
      savedReports.nextId || 1,
      ...entries.map((report) => report.id + 1),
    );
    reports = mergeSavedReports(entries, STATUSES);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  function save(nextReports) {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    fs.writeFileSync(
      dataFile + ".tmp",
      JSON.stringify({ nextId, reports: nextReports }, null, 2),
    );
    fs.renameSync(dataFile + ".tmp", dataFile);
    reports = sortReports(nextReports);
  }

  return http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    try {
      const port = req.socket.localPort;
      const expectedHost = (host) =>
        ["127.0.0.1:" + port, "localhost:" + port].includes(host);
      if (!expectedHost(req.headers.host))
        return send(res, 403, errorPage("Use the local demo address."));
      const origin = "http://" + req.headers.host;
      const url = new URL(req.url, origin);
      const now = Date.now();
      const token = (req.headers.cookie || "").match(
        /(?:^|;\s*)repair_staff=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      for (const [session, expires] of sessions)
        if (expires <= now) sessions.delete(session);
      const isStaff = sessions.has(token);
      if (req.method === "GET") {
        if (url.pathname === "/style.css") {
          return send(
            res,
            200,
            fs.readFileSync(
              path.join(__dirname, "public", "style.css"),
              "utf8",
            ),
            "text/css",
          );
        }
        if (url.pathname === "/") {
          const search = readSearch(url.searchParams);
          const chosenStatus = url.searchParams.get("status");
          const status = STATUSES.includes(chosenStatus) ? chosenStatus : "";
          return send(res, 200, publicPage(reports, { search, status }));
        }
        if (url.pathname === "/report") {
          const added = url.searchParams.get("added");
          const id = Number(url.searchParams.get("id"));
          const report =
            ["new", "repeat"].includes(added) &&
            reports.find((entry) => entry.id === id);
          return send(
            res,
            200,
            reportFormPage(report ? { added, report } : {}),
          );
        }
        if (url.pathname === "/staff/location") {
          const id = Number(url.searchParams.get("id"));
          const returnTo =
            Number.isSafeInteger(id) && id > 0
              ? "/staff/location?id=" + id
              : "/staff";
          if (!isStaff) return send(res, 200, signInPage("", returnTo));
          const selected = reports.find((report) => report.id === id);
          if (!selected)
            return send(res, 404, errorPage("Location not found."));
          const key = locationKey(selected.location);
          const history = reports.filter(
            (report) => locationKey(report.location) === key,
          );
          return send(res, 200, locationHistoryPage(selected, history));
        }
        const staffTab = STAFF_TABS.find((tab) => tab.path === url.pathname);
        if (staffTab) {
          const savedId = Number(url.searchParams.get("saved"));
          const filters = {
            path: staffTab.path,
            search: readSearch(url.searchParams),
            repeatOnly:
              staffTab.path === "/staff/repeat" &&
              url.searchParams.get("repeat") === "1",
          };
          return send(
            res,
            200,
            isStaff
              ? staffPage(reports, savedId, filters)
              : signInPage("", staffTab.path),
          );
        }
        return send(res, 404, errorPage("Page not found."));
      }

      if (req.method !== "POST")
        return send(res, 405, errorPage("Method not allowed."));
      if (req.headers.origin && req.headers.origin !== origin)
        return send(
          res,
          403,
          errorPage("This form must come from the local portal."),
        );
      if (req.headers["sec-fetch-site"] === "cross-site")
        return send(
          res,
          403,
          errorPage("This form must come from the local portal."),
        );
      if (!["/report", "/login", "/logout", "/update"].includes(url.pathname)) {
        return send(res, 404, errorPage("Page not found."));
      }
      if (["/update", "/logout"].includes(url.pathname) && !isStaff) {
        return send(
          res,
          403,
          errorPage("Sign in as demo staff to make that change."),
        );
      }
      const form = await readForm(req);
      if (!form)
        return send(res, 400, errorPage("Invalid form or form too large."));
      if (url.pathname === "/login") {
        const destination = form.get("returnTo") || "";
        const knownPath =
          STAFF_TABS.some((tab) => tab.path === destination) ||
          /^\/staff\/location\?id=[1-9]\d*$/.test(destination);
        const returnTo = knownPath ? destination : "/staff";
        if (now >= attemptWindowEnds) {
          attemptWindowEnds = now + 60_000;
          failedAttempts = 0;
        }
        if (failedAttempts >= 8)
          return send(
            res,
            429,
            signInPage("Too many attempts. Try again in one minute.", returnTo),
          );
        const username = (form.get("username") || "").trim();
        const suppliedPassword = form.get("password") || "";
        const passwordMatches = timingSafeEqual(
          hash(suppliedPassword),
          passwordHash,
        );
        if (username !== STAFF_USERNAME || !passwordMatches) {
          failedAttempts++;
          return send(
            res,
            401,
            signInPage("The username or password did not match.", returnTo),
          );
        }
        failedAttempts = 0;
        if (token) sessions.delete(token);
        const newToken = randomBytes(32).toString("hex");
        sessions.set(newToken, now + SESSION_SECONDS * 1000);
        res.setHeader(
          "Set-Cookie",
          "repair_staff=" +
            newToken +
            "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
            SESSION_SECONDS,
        );
        return redirect(res, returnTo);
      }

      if (url.pathname === "/logout") {
        sessions.delete(token);
        res.setHeader(
          "Set-Cookie",
          "repair_staff=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        );
        return redirect(res, "/staff");
      }

      if (url.pathname === "/update") {
        const id = Number(form.get("id"));
        const status = form.get("status");
        if (!STATUSES.includes(status))
          return send(res, 400, errorPage("Choose a valid repair status."));
        const current = reports.find((report) => report.id === id);
        if (!current) return send(res, 404, errorPage("Report not found."));
        if (
          current.status === REPAIRED &&
          status !== REPAIRED &&
          reports.some(
            (report) =>
              report.id !== id &&
              report.status !== REPAIRED &&
              locationKey(report.location) === locationKey(current.location),
          )
        ) {
          return send(
            res,
            409,
            errorPage(
              "This intersection already has an open report. Update that report in the staff workspace.",
            ),
          );
        }
        save(
          reports.map((report) =>
            report.id === id ? { ...report, status } : report,
          ),
        );
        const params = new URLSearchParams({ saved: String(id) });
        const search = readSearch(form);
        if (search) params.set("q", search);
        return redirect(
          res,
          staffPathForStatus(status) +
            "?" +
            params.toString() +
            "#report-" +
            id,
        );
      }

      const input = (form.get("location") || "").trim();
      const key = locationKey(input);
      if (!key || input.length > 90)
        return send(
          res,
          400,
          errorPage("Enter a street or intersection, up to 90 characters."),
        );
      const description = (form.get("description") || "").trim();
      if (description.length > NOTE_LIMIT) {
        return send(
          res,
          400,
          reportFormPage({
            input,
            description,
            error: "Keep the location note to " + NOTE_LIMIT + " characters.",
          }),
        );
      }
      const lastReportedAt = new Date().toISOString();
      const newNotes = description
        ? [{ text: description, submittedAt: lastReportedAt }]
        : [];
      // A permanent repair closes this issue. Keep it as history when a new report comes in.
      const match = reports.find(
        (report) =>
          report.status !== REPAIRED && locationKey(report.location) === key,
      );
      if (match) {
        save(
          reports.map((report) =>
            report.id === match.id
              ? {
                  ...report,
                  count: report.count + 1,
                  lastReportedAt,
                  notes: [...(report.notes || []), ...newNotes],
                }
              : report,
          ),
        );
        return redirect(
          res,
          "/report?added=repeat&id=" + match.id + "#submission-confirmation",
        );
      }
      if (reports.length >= 300)
        return send(res, 409, errorPage("The local demo queue is full."));
      const previousRepairId = reports.reduce(
        (latest, report) =>
          report.status === REPAIRED && locationKey(report.location) === key
            ? Math.max(latest, report.id)
            : latest,
        0,
      );
      const report = {
        id: nextId++,
        location: displayLocation(input),
        status: STATUSES[0],
        count: 1,
        lastReportedAt,
        previousRepairId: previousRepairId || null,
        notes: newNotes,
      };
      save([report, ...reports]);
      return redirect(
        res,
        "/report?added=new&id=" + report.id + "#submission-confirmation",
      );
    } catch (error) {
      console.error(error.message);
      if (!res.headersSent)
        send(
          res,
          500,
          errorPage("The local demo could not save or read this request."),
        );
    }
  });
}

function readSearch(params) {
  return (params.get("q") || "").slice(0, 90).trim();
}

function hash(value) {
  return createHash("sha256").update(value).digest();
}

async function readForm(req) {
  if (
    !(req.headers["content-type"] || "").startsWith(
      "application/x-www-form-urlencoded",
    )
  )
    return null;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes <= 4096) chunks.push(chunk);
  }
  return bytes <= 4096
    ? new URLSearchParams(Buffer.concat(chunks).toString("utf8"))
    : null;
}

function send(res, status, body, type = "text/html") {
  res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}

if (require.main === module) {
  const staffPassword = randomBytes(12).toString("hex");
  createServer({ staffPassword }).listen(3000, "127.0.0.1", () => {
    console.log("Open http://127.0.0.1:3000");
    console.log("Demo staff username: " + STAFF_USERNAME);
    console.log("Demo staff password: " + staffPassword);
    console.log("This local password changes each time you start the app.");
  });
}
module.exports = { createServer };
