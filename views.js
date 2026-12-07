const { SUGGESTIONS } = require("./intersections");

const STATUSES = ["Reported", "Temporarily patched", "Permanently repaired"];
const FOLLOW_UP = STATUSES[1];
const PORTAL_NAME = "Kingston Road Repair Portal";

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

function layout(title, content, active = "public") {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title === PORTAL_NAME ? PORTAL_NAME : title + " | " + PORTAL_NAME}</title>
<link rel="stylesheet" href="/style.css"></head>
<body><main>
<header class="portal-header"><span class="road-mark" aria-hidden="true"></span><div>
<p class="eyebrow">Road maintenance</p>
<h1>${title}</h1>
<p class="muted">Student project. Not an official City of Kingston service.</p></div></header>
<nav aria-label="Portal">
  <a href="/" ${active === "public" ? 'aria-current="page"' : ""}>Public reports</a>
  <a href="/staff" ${active === "staff" ? 'aria-current="page"' : ""}>Staff workspace</a>
</nav>
${content}</main></body></html>`;
}

function queue(reports, { staff = false, savedId = 0 } = {}) {
  const cards = reports
    .map((report) => {
      const high = report.count >= 2;
      return `<li class="report" id="report-${report.id}">
      <div><strong>${escapeHtml(report.location)}</strong>
      <small>Report #${report.id} · ${report.count} ${report.count === 1 ? "submission" : "submissions"}</small></div>
      <div class="report-status">
        <span class="badge ${report.status === FOLLOW_UP ? "pending" : ""}">${escapeHtml(report.status)}</span>
        <span class="priority ${high ? "high" : "low"}">${high ? "High priority" : "Low priority"}</span>
      </div>
      ${
        staff
          ? `<form class="status-form" action="/update" method="post">
        <input type="hidden" name="id" value="${report.id}">
        <div><label for="status-${report.id}">Repair status for report #${report.id}</label>
        <select id="status-${report.id}" name="status">
          ${STATUSES.map((status) => `<option value="${status}" ${status === report.status ? "selected" : ""}>${status}</option>`).join("")}
        </select></div>
        <button type="submit">Save status</button>
      </form>`
          : ""
      }
      ${staff && report.id === savedId ? '<p class="notice report-notice" role="status">Status saved. The public list shows the new status.</p>' : ""}
    </li>`;
    })
    .join("");
  return `<section aria-labelledby="queue-heading">
    <h2 id="queue-heading">${staff ? "Staff repair queue" : "Public report list"}</h2>
    <p class="muted">Most submissions first. High priority means two or more submissions, not a safety assessment.</p>
    ${cards ? `<ul class="reports">${cards}</ul>` : '<p class="empty">No reports yet.</p>'}
  </section>`;
}

function publicPage(reports, added) {
  return layout(
    PORTAL_NAME,
    `
  <section aria-labelledby="submit-heading"><h2 id="submit-heading">Report a pothole</h2>
  <p>Anyone can submit a sample report and see its status. No account needed.</p>
  <form method="post" action="/report"><div><label for="location">Street or intersection</label>
  <input id="location" name="location" required maxlength="90" list="intersection-suggestions" placeholder="Start typing an intersection" aria-describedby="location-help">
  <datalist id="intersection-suggestions">${SUGGESTIONS.map((location) => `<option value="${escapeHtml(location)}"></option>`).join("")}</datalist></div>
  <button type="submit">Submit report</button></form>
  <p id="location-help" class="muted">Choose a suggestion or type a location. Use sample entries only and do not include personal details.</p>
  ${
    added === "repeat"
      ? '<p class="notice" role="status">Added to the existing report for this location.</p>'
      : added === "new"
        ? '<p class="notice" role="status">Report submitted.</p>'
        : ""
  }
  </section>${queue(reports)}`,
  );
}

function signInPage(message = "") {
  return layout(
    "Staff workspace",
    `
  <section class="staff-panel" aria-labelledby="sign-in-heading">
    <h2 id="sign-in-heading">Staff sign-in</h2>
    <p>Use the demo username and password shown in the terminal when the server starts.</p>
    ${message ? `<p class="notice" role="alert">${escapeHtml(message)}</p>` : ""}
    <form method="post" action="/login" class="staff-login">
      <div><label for="username">Username</label>
      <input id="username" name="username" required maxlength="50" autocomplete="username"></div>
      <div><label for="password">Password</label>
      <input id="password" name="password" type="password" required maxlength="200" autocomplete="current-password"></div>
      <button type="submit">Sign in</button>
    </form>
  </section>`,
    "staff",
  );
}

function staffPage(reports, savedId) {
  return layout(
    "Staff workspace",
    `
  <section class="toolbar">
    <div><h2>Signed in as demo staff</h2>
      <p class="muted">Update a repair status below. Residents can see changes on the public page.</p></div>
    <form action="/logout" method="post"><button type="submit">Sign out</button></form>
  </section>
  ${queue(reports, { staff: true, savedId })}`,
    "staff",
  );
}

function errorPage(message) {
  return layout(
    "Request not completed",
    `<section><p>${escapeHtml(message)}</p><p><a href="/">Return to public reports</a></p></section>`,
    "",
  );
}

module.exports = { STATUSES, publicPage, staffPage, signInPage, errorPage };
