const STATUSES = ["Reported", "Temporarily patched", "Permanently repaired"];
const FOLLOW_UP = STATUSES[1];

// User-submitted text is displayed, never interpreted as HTML.
function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

function layout(title, current, content) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | Kingston Repair Portal</title><link rel="stylesheet" href="/style.css"></head>
<body><main>
<header><p class="eyebrow">Road maintenance</p>
<h1>${title}</h1></header>
<nav aria-label="Portal"><a href="/" ${current === "public" ? 'aria-current="page"' : ""}>Public reports</a></nav>
${content}</main></body></html>`;
}

function queue(reports, filter, staff) {
  const rows = reports;
  const cards = rows
    .map(
      (report) => `<li class="report">
    <div><strong>${escapeHtml(report.location)}</strong><small>Report #${report.id}</small>
    </div><span class="badge ${report.status === FOLLOW_UP ? "pending" : ""}">${escapeHtml(report.status)}</span>

    </li>`,
    )
    .join("");
  return `<section aria-labelledby="queue-heading"><h2 id="queue-heading">${staff ? "Staff repair queue" : "Public report list"}</h2>

  ${cards ? `<ul class="reports">${cards}</ul>` : "<p>No reports match this status.</p>"}</section>`;
}

function publicPage(reports, filter, added) {
  return layout(
    "Kingston Repair Portal",
    "public",
    `
  <section aria-labelledby="submit-heading"><h2 id="submit-heading">Report a pothole</h2>
  <p>Anyone can submit a sample report and see its status. No account needed.</p>
  <form method="post" action="/report"><div><label for="location">Street or intersection</label>
  <input id="location" name="location" required maxlength="90" placeholder="e.g. Demo St. at Sample Ave." aria-describedby="location-help"></div>
  <button type="submit">Submit report</button></form>
  <p id="location-help" class="muted">This location appears publicly. Do not include names, phone numbers or home addresses.</p>
  ${added ? '<p class="notice" role="status">Report submitted. Look for it at the top of the list.</p>' : ""}
  </section>${queue(reports, filter, false)}`,
  );
}

function errorPage(message) {
  return layout(
    "Request not completed",
    "",
    `<section><p>${escapeHtml(message)}</p><p><a href="/">Return to public reports</a></p></section>`,
  );
}

module.exports = { STATUSES, publicPage, errorPage };
