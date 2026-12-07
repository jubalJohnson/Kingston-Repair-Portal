const {
  SUGGESTIONS,
  locationKey,
  reportPriority,
  reportGroup,
  compareReports,
  sortReports,
} = require("./intersections");

const STATUSES = ["Reported", "Temporarily patched", "Permanently repaired"];
const FOLLOW_UP = STATUSES[1];
const REPAIRED = STATUSES[2];
const PORTAL_NAME = "Kingston Road Repair Portal";
const NOTE_LIMIT = 240;
const KINGSTON_DATE = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "medium",
  timeZone: "America/Toronto",
});
const STAFF_TABS = [
  {
    path: "/staff",
    title: "New reports",
    status: STATUSES[0],
    empty: "No new reports.",
  },
  {
    path: "/staff/temporary",
    title: "Temporary patches",
    status: FOLLOW_UP,
    empty: "No temporary patches.",
  },
  {
    path: "/staff/permanent",
    title: "Permanent repairs",
    status: REPAIRED,
    empty: "No permanent repairs yet.",
  },
  { path: "/staff/repeat", title: "Repeat issues" },
];

function staffPathForStatus(status) {
  return STAFF_TABS.find((tab) => tab.status === status)?.path || "/staff";
}

const ICON_PATHS = {
  back: "M19 12H5m7 7-7-7 7-7",
  forward: "M5 12h14m-7-7 7 7-7 7",
  signout: "M10 17l5-5-5-5m5 5H3m10-8h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6",
  search: "M15.5 15.5 21 21M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  add: "M12 5v14M5 12h14",
  save: "m5 12 4 4L19 6",
  pin: "M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 0 1 16 0Z M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
};

function icon(name) {
  return `<svg class="control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${ICON_PATHS[name]}"/></svg>`;
}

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

function layout(title, content, active = "public", pageTitle = title) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${pageTitle === PORTAL_NAME ? PORTAL_NAME : pageTitle + " | " + PORTAL_NAME}</title>
<link rel="stylesheet" href="/style.css"></head>
<body><div class="site-shell">
<a class="skip-link" href="#main-content">Skip to main content</a>
<header class="portal-header"><span class="road-mark" aria-hidden="true"></span><div>
<p class="eyebrow">Road maintenance</p>
<h1>${title}</h1>
<p class="muted">Student project. Not an official City of Kingston service.</p></div></header>
<nav class="portal-nav" aria-label="Portal">
  <a href="/" ${active === "public" ? 'aria-current="page"' : ""}>Public report list</a>
  <a href="/report" ${active === "report" ? 'aria-current="page"' : ""}>Report a pothole</a>
  <a class="staff-nav-link" href="/staff" ${active === "staff" ? 'aria-current="page"' : ""}>Staff workspace</a>
</nav>
<main id="main-content" tabindex="-1">${content}</main></div></body></html>`;
}

function dateLabel(value) {
  const date = Date.parse(value);
  return Number.isFinite(date)
    ? `<time datetime="${new Date(date).toISOString()}">${KINGSTON_DATE.format(date)}</time>`
    : "Not recorded";
}

function locationNotesPath(id) {
  return "/staff/location?id=" + id;
}

function statusBadge(status, newLabel = "Reported") {
  const style =
    status === REPAIRED
      ? "repaired"
      : status === FOLLOW_UP
        ? "pending"
        : "reported";
  return `<span class="badge ${style}">${escapeHtml(status === STATUSES[0] ? newLabel : status)}</span>`;
}

function priorityBadge(report) {
  if (report.status !== STATUSES[0]) return "";
  const level = reportPriority(report.count);
  return `<span class="priority ${level}">${level[0].toUpperCase() + level.slice(1)} priority</span>`;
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
    staffFilters = {},
  } = {},
) {
  const cards = reports
    .map((report) => {
      const repaired = report.status === REPAIRED;
      return `<li class="report" id="report-${report.id}" tabindex="-1">
      <div><strong>${staff ? `<a href="${locationNotesPath(report.id)}">${escapeHtml(report.location)}</a>` : escapeHtml(report.location)}</strong>
      <small>${report.count} ${report.count === 1 ? "report" : "reports"} · Last reported: ${dateLabel(report.lastReportedAt)}</small>
      ${staff && !repaired && returnedIds.has(report.id) ? '<span class="return-flag">Reported again after a permanent repair</span>' : ""}
      </div>
      <div class="report-status">
        ${statusBadge(report.status)}
        ${priorityBadge(report)}
      </div>
      ${
        staff
          ? `<form class="status-form" action="/update" method="post">
        <input type="hidden" name="id" value="${report.id}">
        ${staffFilters.search ? `<input type="hidden" name="q" value="${escapeHtml(staffFilters.search)}">` : ""}
        ${staffFilters.order ? `<input type="hidden" name="order" value="${staffFilters.order}">` : ""}
        <div><label for="status-${report.id}">Update repair status<span class="visually-hidden"> for ${escapeHtml(report.location)}</span></label>
        <select id="status-${report.id}" name="status">
          ${STATUSES.map((status) => `<option value="${status}" ${status === report.status ? "selected" : ""}>${status}</option>`).join("")}
        </select></div>
        <button class="icon-control" type="submit">${icon("save")} Save status</button>
      </form>`
          : ""
      }
      ${staff && report.id === savedId ? '<p class="notice report-notice" role="status">Status saved. The public list shows the new status.</p>' : ""}
    </li>`;
    })
    .join("");
  return `<section aria-labelledby="${headingId}">
    <h2 id="${headingId}">${title}</h2>
    ${filters}
    ${cards ? `<ul class="reports${staff ? " staff-reports" : ""}">${cards}</ul>` : `<p class="empty">${emptyMessage}</p>`}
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

function locationMatches(location, search) {
  const terms = searchWords(search).filter(
    (word) => word !== "and" && word !== "at",
  );
  const words = searchWords(location);
  return terms.every((term) => words.some((word) => word.includes(term)));
}

function arrangeMenu(id, order, countValue = "count", includeRepairs = false) {
  const options = [
    [countValue, "Most reports"],
    ["date", "Newest first"],
  ];
  if (includeRepairs) options.push(["repairs", "Most repeat repairs"]);
  return `<div><label for="${id}">Arrange by</label>
    <select id="${id}" name="order">
      ${options.map(([value, label]) => `<option value="${value}"${value === order ? " selected" : ""}>${label}</option>`).join("")}
    </select></div>`;
}

function publicQueue(reports, { search, status, order = "standard" }) {
  // Match each part of the search, so either street can come first.
  const matching = reports.filter(
    (report) =>
      (!status || report.status === status) &&
      locationMatches(report.location, search),
  );
  const filters = `<p class="muted">${
    order === "date"
      ? "Entries are arranged by last-reported date, regardless of priority or repair status. Entries without a date appear last."
      : "New reports come first: high (6+ reports), medium (2–5), then low (1). Temporary patches and permanent repairs follow. Priority reflects report counts, not road safety."
  }</p>
  <form class="report-filters" action="/#queue-heading" method="get">
    <div><label for="report-search">Search by street or intersection</label>
    <input id="report-search" name="q" type="search" value="${escapeHtml(search)}" maxlength="90" placeholder="Example: Division Princess"></div>
    <div><label for="report-filter-status">Repair status</label>
    <select id="report-filter-status" name="status">
      <option value="">All statuses</option>
      ${STATUSES.map((option) => `<option value="${option}"${option === status ? " selected" : ""}>${option}</option>`).join("")}
    </select></div>
    ${arrangeMenu("public-order", order, "standard")}
    <button class="icon-control" type="submit">${icon("search")} Apply filters</button>
    ${search || status || order !== "standard" ? '<a class="clear-filters" href="/#queue-heading">Reset</a>' : ""}
  </form>
  <p class="result-count">Showing ${matching.length} of ${reports.length} ${reports.length === 1 ? "entry" : "entries"}</p>`;
  return queue(sortReports(matching, STATUSES, order), {
    filters,
    emptyMessage: reports.length
      ? "No reports match your search or status filter."
      : 'No reports yet. <a href="/report">Report a pothole</a> to add one.',
  });
}

function publicPage(
  reports,
  filters = { search: "", status: "" },
  sampleData = false,
) {
  const disclosure = sampleData
    ? '<p class="notice"><strong>Sample data.</strong> Reports here are for demonstration, not current road conditions.</p>'
    : "";
  return layout(
    PORTAL_NAME,
    disclosure + publicQueue(reports, filters),
    "public",
    "Public report list",
  );
}

function reportFormPage({
  added,
  report,
  input = "",
  description = "",
  error = "",
  field = "",
} = {}) {
  const locationError = field === "location";
  const descriptionError = field === "description";
  return layout(
    PORTAL_NAME,
    `
  <section class="submit-panel" aria-labelledby="submit-heading"><h2 id="submit-heading">Report a pothole</h2>
  <p>Send a sample report. No account needed.</p>
  ${error ? `<p id="report-error" class="notice form-error" role="alert">${escapeHtml(error)} <a href="#${locationError ? "location" : "description"}">Go to the field</a>.</p>` : ""}
  ${
    report
      ? `<div id="submission-confirmation" class="notice" tabindex="-1">
    <p role="status">${added === "repeat" ? "Your report was added to the open issue at" : "Report submitted for"} <strong>${escapeHtml(report.location)}</strong>.</p>
    <p><a class="icon-control secondary-control" href="/#report-${report.id}">View this report ${icon("forward")}</a></p>
  </div>`
      : ""
  }
  <form method="post" action="/report"><div><label for="location">Street or intersection</label>
  <input id="location" name="location" required maxlength="90" list="intersection-suggestions" value="${escapeHtml(input)}" placeholder="Start typing an intersection" aria-describedby="location-help${locationError ? " report-error" : ""}"${locationError ? ' aria-invalid="true"' : ""}>
  <datalist id="intersection-suggestions">${SUGGESTIONS.map((location) => `<option value="${escapeHtml(location)}"></option>`).join("")}</datalist>
  <small id="location-help">Choose a suggestion or type a sample location.</small></div>
  <div class="description-field">
    <label for="description"><span class="icon-label">${icon("pin")} Where exactly? <span class="muted">(optional)</span></span></label>
    <textarea id="description" name="description" rows="3" maxlength="${NOTE_LIMIT}" aria-describedby="description-help${descriptionError ? " report-error" : ""}"${descriptionError ? ' aria-invalid="true"' : ""} placeholder="Example: Right lane near the northeast corner">${escapeHtml(description)}</textarea>
    <small id="description-help">Staff only. Up to ${NOTE_LIMIT} characters. Use sample details, not names or contact information.</small>
  </div>
  <button class="icon-control" type="submit">${icon("add")} Submit report</button></form>
  </section>`,
    "report",
    "Report a pothole",
  );
}

function signInPage(message = "", returnTo = "/staff", hosted = false) {
  return layout(
    "Staff workspace",
    `
  <section class="staff-panel" aria-labelledby="sign-in-heading">
    <h2 id="sign-in-heading">Staff sign-in</h2>
    <p>${hosted ? "Use the demo credentials shared privately by the project owner." : "Use the demo username and password shown in the terminal when the server starts."}</p>
    ${message ? `<p class="notice" role="alert">${escapeHtml(message)}</p>` : ""}
    <form method="post" action="/login" class="staff-login">
      <input type="hidden" name="returnTo" value="${escapeHtml(returnTo)}">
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

function locationHighlights(notes) {
  const unique = new Map();
  for (const note of notes) {
    const text = note.text.replace(/\s+/g, " ").trim();
    const key = text.toLowerCase();
    if (!unique.has(key)) unique.set(key, text);
  }
  if (!unique.size) return "";
  const directions = new Set();
  const opposites = [
    ["northbound", "southbound"],
    ["eastbound", "westbound"],
  ];
  for (const note of unique.values()) {
    for (const word of note.match(
      /\b(?:northbound|southbound|eastbound|westbound)\b/gi,
    ) || []) {
      directions.add(word.toLowerCase());
    }
  }
  const differences = opposites.filter((pair) =>
    pair.every((word) => directions.has(word)),
  );
  const examples = [...unique.values()].slice(0, 3);
  return `<div class="note-highlights">
    <h4>Quick highlights</h4>
    <p class="muted">Showing ${examples.length} of ${unique.size} distinct notes. Duplicate wording is shown once here; all original notes are above.</p>
    ${differences.length ? `<p><strong>Check the direction:</strong> Notes mention both ${differences.map((pair) => pair.join(" and ")).join(", and both ")}.</p>` : ""}
    <ul>${examples.map((example) => `<li>${escapeHtml(example)}</li>`).join("")}</ul>
  </div>`;
}

function staffPage(
  reports,
  savedId,
  { search = "", repeatOnly = false, order, path = "/staff" } = {},
) {
  const { returnedIds, locations } = recurringLocations(reports);
  const tab = STAFF_TABS.find((item) => item.path === path) || STAFF_TABS[0];
  const isRepeatPage = tab.status === undefined;
  const defaultOrder = isRepeatPage
    ? "standard"
    : tab.status === STATUSES[0]
      ? "count"
      : "date";
  const arrangeBy = order || defaultOrder;
  const tabReports = isRepeatPage
    ? []
    : reports.filter((report) => report.status === tab.status);
  const matches = (report) =>
    locationMatches(report.location, search) &&
    (!repeatOnly || (report.status !== REPAIRED && returnedIds.has(report.id)));
  const visibleReports = sortReports(
    tabReports.filter(matches),
    STATUSES,
    arrangeBy,
  );
  const visibleLocations = isRepeatPage
    ? locations
        .filter((location) => matches(location.report))
        .sort((a, b) => {
          if (arrangeBy === "date")
            return compareReports(a.report, b.report, STATUSES, "date");
          const group =
            reportGroup(a.report, STATUSES) - reportGroup(b.report, STATUSES);
          const repairs =
            arrangeBy === "repairs"
              ? b.fixedAgain - a.fixedAgain || b.reportedAgain - a.reportedAgain
              : 0;
          return (
            group || repairs || compareReports(a.report, b.report, STATUSES)
          );
        })
    : [];
  const filtered = Boolean(search || repeatOnly);
  const total = isRepeatPage ? locations.length : tabReports.length;
  const visible = isRepeatPage
    ? visibleLocations.length
    : visibleReports.length;
  const filters = `<form class="report-filters staff-filters" action="${tab.path}" method="get" aria-label="Filter ${tab.title.toLowerCase()}">
    <div><label for="staff-search">Search this tab</label>
    <input id="staff-search" type="search" name="q" maxlength="90" value="${escapeHtml(search)}" placeholder="Street or intersection"></div>
    ${arrangeMenu("staff-order", arrangeBy, isRepeatPage ? "standard" : "count", isRepeatPage)}
    ${isRepeatPage ? `<label class="filter-check"><input type="checkbox" name="repeat" value="1"${repeatOnly ? " checked" : ""}> Only open issues</label>` : ""}
    <button class="icon-control" type="submit">${icon("search")} Apply filters</button>
    ${filtered || arrangeBy !== defaultOrder ? `<a class="clear-filters" href="${tab.path}">Reset</a>` : ""}
  </form>
  ${filtered ? `<p class="result-count">Showing ${visible} of ${total}.</p>` : ""}`;
  return layout(
    "Staff workspace",
    `
  <div class="toolbar staff-tools">
    <span class="muted">Signed in as demo staff</span>
    <form action="/logout" method="post"><button class="icon-control secondary-control" type="submit">${icon("signout")} Sign out</button></form>
  </div>
  <nav class="staff-shortcuts" aria-label="Staff pages">
    ${STAFF_TABS.map((item) => {
      const count =
        item.status === undefined
          ? locations.length
          : reports.filter((report) => report.status === item.status).length;
      return `<a href="${item.path}"${item === tab ? ' aria-current="page"' : ""}><span>${item.title}</span><strong>${count}</strong></a>`;
    }).join("")}
  </nav>
  ${
    isRepeatPage
      ? repeatLocationsList(visibleLocations, filtered, filters, arrangeBy)
      : queue(visibleReports, {
          staff: true,
          savedId,
          headingId: "staff-queue",
          title: tab.title,
          returnedIds,
          filters:
            (tab.status === STATUSES[0]
              ? `<p class="muted">${
                  arrangeBy === "date"
                    ? "Newest by last-reported date, regardless of priority."
                    : "High (6+ reports), medium (2–5), then low (1). Higher report counts come first."
                }</p>`
              : "") + filters,
          emptyMessage: filtered
            ? "No reports match these filters."
            : tab.empty,
          staffFilters: {
            search,
            order: arrangeBy === defaultOrder ? "" : arrangeBy,
          },
        })
  }`,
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
      const entry = latestByLocation.get(key) || {
        report,
        reportedAgain: 0,
        fixedAgain: 0,
      };
      entry.reportedAgain++;
      if (report.status === REPAIRED) entry.fixedAgain++;
      if (report.status !== REPAIRED || entry.report.status === REPAIRED)
        entry.report = report;
      latestByLocation.set(key, entry);
    }
    if (report.status === REPAIRED) repairedLocations.add(key);
  }
  return { returnedIds, locations: [...latestByLocation.values()] };
}

function repeatLocationsList(locations, filtered, filters, order) {
  return `<section aria-labelledby="repeat-locations">
    <h2 id="repeat-locations">Repeat issues</h2>
    <p>${order === "date" ? "Locations are arranged by last-reported date, regardless of priority or repair status." : "New reports come first (high, medium, then low), followed by temporary patches and permanent repairs."} Select a location to read its notes and repair history.</p>
    ${filters}
    ${
      locations.length
        ? `<ol class="reports repeat-list">
      ${locations
        .map(
          ({ report, reportedAgain, fixedAgain }, index) => `<li class="report">
        <div class="ranked-location"><span class="repeat-rank" aria-label="Rank ${index + 1}">${index + 1}</span>
        <div><strong><a href="${locationNotesPath(report.id)}">${escapeHtml(report.location)}</a></strong>
        <small>Last reported: ${dateLabel(report.lastReportedAt)}</small>
        <small>Fixed again: ${fixedAgain} · Reported again: ${reportedAgain}</small></div></div>
        <div class="report-status">${statusBadge(report.status, "New report")} ${priorityBadge(report)}</div>
      </li>`,
        )
        .join("")}
    </ol>`
        : `<p class="empty">${filtered ? "No repeat locations match these filters." : "No locations have been reported again after a permanent repair."}</p>`
    }
  </section>`;
}

function locationHistoryPage(selected, reports) {
  const history = sortReports(reports, STATUSES);
  return layout(
    "Location notes",
    `
    <section aria-labelledby="location-history">
      <p class="history-links"><a class="icon-control secondary-control" href="${staffPathForStatus(selected.status)}#report-${selected.id}">${icon("back")} Back to report</a></p>
      <h2 id="location-history">${escapeHtml(selected.location)}</h2>
      <p class="muted">Staff only. Notes are grouped by issue, with open issues first. Earlier repairs remain below.</p>
      <ul class="issue-history">
        ${history
          .map((report) => {
            const notes = [...(report.notes || [])]
              .reverse()
              .sort(
                (a, b) =>
                  (Date.parse(b.submittedAt) || 0) -
                  (Date.parse(a.submittedAt) || 0),
              );
            return `<li class="history-entry">
            <h3>${escapeHtml(report.status)}</h3>
            <p class="muted">${report.count} ${report.count === 1 ? "report" : "reports"} · Last reported: ${dateLabel(report.lastReportedAt)}</p>
            ${
              notes.length
                ? `<ul class="location-notes">
              ${notes.map((note) => `<li><p>${escapeHtml(note.text)}</p><small>${dateLabel(note.submittedAt)}</small></li>`).join("")}
            </ul>${locationHighlights(notes)}`
                : '<p class="muted">No location notes were added for this issue.</p>'
            }
            ${report.id === selected.id ? "" : `<a href="${staffPathForStatus(report.status)}#report-${report.id}">Open this report in staff queue</a>`}
          </li>`;
          })
          .join("")}
      </ul>
    </section>`,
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

module.exports = {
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
};
