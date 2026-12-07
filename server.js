const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { STATUSES, publicPage, errorPage } = require("./views");
const {
  locationKey,
  displayLocation,
  sortReports,
  mergeSavedReports,
} = require("./intersections");

function createServer({
  dataFile = path.join(__dirname, "data", "reports.json"),
} = {}) {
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
        if (url.pathname === "/")
          return send(
            res,
            200,
            publicPage(reports, url.searchParams.get("added")),
          );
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
      if (url.pathname !== "/report")
        return send(res, 404, errorPage("Page not found."));
      const form = await readForm(req);
      if (!form)
        return send(res, 400, errorPage("Invalid form or form too large."));
      const input = (form.get("location") || "").trim();
      const key = locationKey(input);
      if (!key || input.length > 90)
        return send(
          res,
          400,
          errorPage("Enter a street or intersection, up to 90 characters."),
        );
      const match = reports.find(
        (report) => locationKey(report.location) === key,
      );
      if (match) {
        save(
          reports.map((report) =>
            report.id === match.id
              ? { ...report, count: report.count + 1 }
              : report,
          ),
        );
        return redirect(res, "/?added=repeat");
      }
      if (reports.length >= 300)
        return send(res, 409, errorPage("The local demo queue is full."));
      const report = {
        id: nextId++,
        location: displayLocation(input),
        status: STATUSES[0],
        count: 1,
      };
      save([report, ...reports]);
      return redirect(res, "/?added=new");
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
  createServer().listen(3000, "127.0.0.1", () =>
    console.log("Open http://127.0.0.1:3000"),
  );
}
module.exports = { createServer };
