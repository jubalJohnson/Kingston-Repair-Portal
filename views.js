const { SUGGESTIONS, locationKey } = require("./intersections");

const STATUSES = ["Reported", "Temporarily patched", "Permanently repaired"];
const FOLLOW_UP = STATUSES[1];
const REPAIRED = STATUSES[2];
const PORTAL_NAME = "Kingston Road Repair Portal";
const KINGSTON_DATE = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "medium",
  timeZone: "America/Toronto",
});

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

function reportDate(report) {
  const date = Date.parse(report.lastReportedAt);
  return Number.isFinite(date)
    ? `<time datetime="${new Date(date).toISOString()}">${KINGSTON_DATE.format(date)}</time>`
    : "Not recorded";
}

function queue(
  reports,
  {
    staff = false,
    savedId = 0,
    filters = "",
    emptyMessage = "No reports yet.",
    headingId = "queue-heading",
    title = "Public report list",
    returnedIds = new Set(),
  } = {},
) {
  const cards = reports
    .map((report) => {
      const high = report.count >= 2;
      const pending = report.status === FOLLOW_UP;
      const repaired = report.status === REPAIRED;
      return `<li class="report" id="report-${report.id}">
      <div><strong>${escapeHtml(report.location)}</strong>
      <small>${report.count} ${report.count === 1 ? "report" : "reports"} · Last reported: ${reportDate(report)}</small>
      ${staff && !repaired && returnedIds.has(report.id) ? '<span class="return-flag">Reported again after a permanent repair</span>' : ""}
      </div>
      <div class="report-status">
        <span class="badge ${repaired ? "repaired" : pending ? "pending" : ""}">${escapeHtml(report.status)}</span>
        ${!pending && !repaired ? `<span class="priority ${high ? "high" : "low"}">${high ? "High priority" : "Low priority"}</span>` : ""}
      </div>
      ${
        staff
          ? `<form class="status-form" action="/update" method="post">
        <input type="hidden" name="id" value="${report.id}">
        <div><label for="status-${report.id}">Update repair status<span class="visually-hidden"> for ${escapeHtml(report.location)}</span></label>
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
  return `<section aria-labelledby="${headingId}">
    <h2 id="${headingId}">${title}</h2>
    ${staff ? "" : '<p class="muted">Reports for the same open issue are grouped together. Open issues appear first. High priority means two or more reports, not a safety rating.</p>'}
    ${filters}
    ${cards ? `<ul class="reports">${cards}</ul>` : `<p class="empty">${emptyMessage}</p>`}
  </section>`;
}

function searchWords(value) {
  return (
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .match(/[\p{L}\p{N}]+/gu) || []
  );
}

function publicQueue(reports, { search, status }) {
  // Match each part of the search, so either street can come first.
  const terms = searchWords(search).filter(
    (word) => word !== "and" && word !== "at",
  );
  const matching = reports.filter((report) => {
    if (status && report.status !== status) return false;
    const locationWords = searchWords(report.location);
    return terms.every((term) =>
      locationWords.some((word) => word.includes(term)),
    );
  });
  // Keep the existing priority order within each group without changing the staff list.
  const ordered = [
    ...matching.filter((report) => report.status !== REPAIRED),
    ...matching.filter((report) => report.status === REPAIRED),
  ];
  const filters = `<form class="report-filters" action="/#queue-heading" method="get">
    <div><label for="report-search">Search by street or intersection</label>
    <input id="report-search" name="q" type="search" value="${escapeHtml(search)}" maxlength="90" placeholder="Example: Division Princess"></div>
    <div><label for="report-filter-status">Repair status</label>
    <select id="report-filter-status" name="status">
      <option value="">All statuses</option>
      ${STATUSES.map((option) => `<option value="${option}"${option === status ? " selected" : ""}>${option}</option>`).join("")}
    </select></div>
    <button type="submit">Apply filters</button>
    ${search || status ? '<a class="clear-filters" href="/#queue-heading">Clear filters</a>' : ""}
  </form>
  <p class="result-count">Showing ${matching.length} of ${reports.length} ${reports.length === 1 ? "entry" : "entries"}</p>`;
  return queue(ordered, {
    filters,
    emptyMessage: reports.length
      ? "No reports match your search or status filter."
      : "No reports yet.",
  });
}

function publicPage(reports, added, filters = { search: "", status: "" }) {
  return layout(
    PORTAL_NAME,
    `
  <section class="submit-panel" aria-labelledby="submit-heading"><h2 id="submit-heading">Report a pothole</h2>
  <p>Send a sample report or check whether a repair is complete. No account needed.</p>
  <form method="post" action="/report"><div><label for="location">Street or intersection</label>
  <input id="location" name="location" required maxlength="90" list="intersection-suggestions" placeholder="Start typing an intersection" aria-describedby="location-help">
  <datalist id="intersection-suggestions">${SUGGESTIONS.map((location) => `<option value="${escapeHtml(location)}"></option>`).join("")}</datalist></div>
  <button type="submit">Submit report</button></form>
  <p id="location-help" class="muted">Choose a suggestion or type a location. Use sample entries only and do not include personal details.</p>
  ${
    added === "repeat"
      ? '<p class="notice" role="status">Your report was added to the open issue at this location.</p>'
      : added === "new"
        ? '<p class="notice" role="status">Report submitted.</p>'
        : ""
  }
  </section>${publicQueue(reports, filters)}`,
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
  const groups = [
    {
      status: STATUSES[0],
      id: "new-reports",
      title: "New reports",
      empty: "No new reports.",
    },
    {
      status: FOLLOW_UP,
      id: "temporary-patches",
      title: "Temporarily patched",
      empty: "No temporary patches.",
    },
    {
      status: REPAIRED,
      id: "permanent-repairs",
      title: "Permanently repaired",
      empty: "No permanent repairs yet.",
    },
  ].map((group) => ({
    ...group,
    reports: reports.filter((report) => report.status === group.status),
  }));
  const { returnedIds, locations } = recurringLocations(reports);
  return layout(
    "Staff workspace",
    `
  <section class="toolbar">
    <div><h2>Signed in as demo staff</h2>
      <p class="muted">Update a repair status below. Residents can see changes on the public page.</p></div>
    <form action="/logout" method="post"><button type="submit">Sign out</button></form>
  </section>
  <nav class="staff-shortcuts" aria-label="Jump to a staff section">
    ${groups.map((group) => `<a href="#${group.id}"><span>${group.title}</span><strong aria-label="${group.reports.length} entries">${group.reports.length}</strong></a>`).join("")}
    <a href="#repeat-locations"><span>Reported again after repair</span><strong aria-label="${locations.length} locations">${locations.length}</strong></a>
  </nav>
  <p class="muted">Locations with more reports appear first in each group. Report counts don’t tell you how dangerous a pothole is.</p>
  ${groups
    .map((group) =>
      queue(group.reports, {
        staff: true,
        savedId,
        headingId: group.id,
        title: group.title,
        emptyMessage: group.empty,
        returnedIds,
      }),
    )
    .join("")}
  ${repeatLocationsList(locations)}`,
    "staff",
  );
}

function recurringLocations(reports) {
  const returnedIds = new Set();
  const latestByLocation = new Map();
  const repairedLocations = new Set();
  for (const report of [...reports].sort((a, b) => a.id - b.id)) {
    const key = locationKey(report.location);
    // Older files don't store this link, so use an earlier completed repair at the same location.
    const returned =
      report.previousRepairId === undefined
        ? repairedLocations.has(key)
        : Number.isSafeInteger(report.previousRepairId) &&
          report.previousRepairId > 0;
    if (returned) {
      returnedIds.add(report.id);
      latestByLocation.set(key, report);
    }
    if (report.status === REPAIRED) repairedLocations.add(key);
  }
  const locations = [...latestByLocation.values()].sort(
    (a, b) =>
      Number(a.status === REPAIRED) - Number(b.status === REPAIRED) ||
      b.id - a.id,
  );
  return { returnedIds, locations };
}

function repeatLocationsList(locations) {
  return `<section aria-labelledby="repeat-locations">
    <h2 id="repeat-locations">Reported again after repair</h2>
    <p>These locations had a new report after a permanent repair. Open issues appear first so staff can see where to inspect.</p>
    ${
      locations.length
        ? `<ul class="reports repeat-list">
      ${locations
        .map(
          (report) => `<li class="report">
        <div><strong><a href="#report-${report.id}">${escapeHtml(report.location)}</a></strong>
        <small>Last reported: ${reportDate(report)}</small></div>
        <span class="badge ${report.status === REPAIRED ? "repaired" : report.status === FOLLOW_UP ? "pending" : ""}">${report.status === STATUSES[0] ? "New report" : escapeHtml(report.status)}</span>
      </li>`,
        )
        .join("")}
    </ul>`
        : '<p class="empty">No locations have been reported again after a permanent repair.</p>'
    }
  </section>`;
}

function errorPage(message) {
  return layout(
    "Request not completed",
    `<section><p>${escapeHtml(message)}</p><p><a href="/">Return to public reports</a></p></section>`,
    "",
  );
}

module.exports = { STATUSES, publicPage, staffPage, signInPage, errorPage };
