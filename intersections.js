// Starter suggestions, not a complete street directory or preloaded reports.
// Source: City of Kingston traffic-signal upgrade locations and parking by-law.
// https://getinvolved.cityofkingston.ca/traffic-signal-control-and-detection-upgrades/news_feed/2025-and-2026-intersection-control-upgrades
// https://www.cityofkingston.ca/by-laws-and-animal-services/commonly-requested-by-laws/by-law-library/parking-by-law/
const SUGGESTIONS = [
  "Division Street at Princess Street",
  "Princess Street at Barrie Street",
  "Princess Street at Sydenham Street",
  "Princess Street at Wellington Street",
  "Princess Street at Ontario Street",
  "Princess Street at Portsmouth Avenue",
  "Princess Street at Bayridge Drive",
  "Gardiners Road at Princess Street",
  "Gardiners Road at Bath Road",
  "Gardiners Road at Taylor Kidd Boulevard",
  "Gardiners Road at Cataraqui Woods Drive",
  "Bayridge Drive at Taylor Kidd Boulevard",
  "Division Street at John Counter Boulevard",
  "Montreal Street at John Counter Boulevard",
  "Highway 15 at Gore Road",
  "King Street West at Yonge Street",
];

const abbreviations = {
  st: "street",
  rd: "road",
  ave: "avenue",
  dr: "drive",
  blvd: "boulevard",
  ct: "court",
  cres: "crescent",
  n: "north",
  s: "south",
  e: "east",
  w: "west",
};

function expand(word) {
  return Object.hasOwn(abbreviations, word) ? abbreviations[word] : word;
}

function streetKey(value) {
  const words = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[.'’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ");
  // Keep this one familiar typo explicit instead of guessing what any other typo means.
  if (["diviston", "divistion"].includes(words[0])) words[0] = "division";
  const last = words.length - 1;
  if (last > 0 && /^(n|s|e|w|north|south|east|west)$/.test(words[last])) {
    words[last] = expand(words[last]);
    if (last > 1) words[last - 1] = expand(words[last - 1]);
  } else if (last > 0) {
    words[last] = expand(words[last]);
  }
  return words.join(" ");
}

const intersectionSeparator = /\b(?:at|and)\b|[&/@+]/i;

function splitLocation(value) {
  return value.split(intersectionSeparator).map(streetKey);
}

function pairKey(first, second) {
  return "intersection:" + [first, second].sort().join("|");
}

function withoutRoadType(street) {
  return street.replace(
    /\s+(?:street|road|avenue|drive|boulevard|court|crescent)(?=\s+(?:north|south|east|west)$|$)/,
    "",
  );
}

// Allow a street type to be omitted for these known intersections.
// If a shortened alias ever matches two suggestions, it will not pick either.
const aliasToLabel = new Map();
for (const label of SUGGESTIONS) {
  const [first, second] = splitLocation(label);
  for (const left of [first, withoutRoadType(first)]) {
    for (const right of [second, withoutRoadType(second)]) {
      const key = pairKey(left, right);
      if (!aliasToLabel.has(key)) aliasToLabel.set(key, label);
      else if (aliasToLabel.get(key) !== label) aliasToLabel.set(key, null);
    }
  }
}

function suggestedLabel(value) {
  const parts = splitLocation(value);
  return parts.length === 2 && parts.every(Boolean)
    ? aliasToLabel.get(pairKey(...parts))
    : null;
}

function locationKey(value) {
  const label = suggestedLabel(value);
  if (label) return pairKey(...splitLocation(label));
  const parts = splitLocation(value);
  if (parts.length === 2 && parts.every(Boolean)) {
    return pairKey(...parts.map((street) => street.replace(/\s+street$/, "")));
  }
  const key = streetKey(value).replace(/\s+street$/, "");
  return key ? "location:" + key : "";
}

function formatStreet(value) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(
      /\s(st|rd|ave|dr|blvd|ct|cres)\.?(?=(?:\s+(?:north|south|east|west|n|s|e|w)\.?)?$)/,
      (_, type) => " " + expand(type),
    )
    .replace(
      /(\b(?:street|road|avenue|drive|boulevard|court|crescent))\s([nsew])\.?$/,
      (_, type, direction) => type + " " + expand(direction),
    )
    .replace(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu, (word, index, full) => {
      // Keep possessives like King's and ordinals like 2nd readable.
      if (word === "s" && /['’]/.test(full[index - 1] || "")) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    });
}

function displayLocation(input) {
  const known = suggestedLabel(input);
  if (known) return known;
  const parts = input.split(intersectionSeparator);
  if (parts.length === 2 && parts.every((part) => streetKey(part))) {
    return parts.map(formatStreet).join(" at ");
  }
  return formatStreet(input);
}

function reportPriority(count) {
  if (count >= 6) return "high";
  if (count >= 2) return "medium";
  return "low";
}

function reportGroup(report, statuses) {
  if (report.status === statuses[2]) return 4;
  if (report.status === statuses[1]) return 3;
  return ["high", "medium", "low"].indexOf(reportPriority(report.count));
}

function newestFirst(a, b) {
  const aTime = Date.parse(a.lastReportedAt);
  const bTime = Date.parse(b.lastReportedAt);
  if (Number.isFinite(aTime) !== Number.isFinite(bTime))
    return Number.isFinite(bTime) ? 1 : -1;
  return bTime - aTime || b.id - a.id;
}

function compareReports(a, b, statuses, order = "standard") {
  if (order === "date") return newestFirst(a, b);
  const aGroup = reportGroup(a, statuses);
  const bGroup = reportGroup(b, statuses);
  const byCount = order === "count" || (order === "standard" && aGroup < 3);
  return (
    aGroup - bGroup || (byCount ? b.count - a.count : 0) || newestFirst(a, b)
  );
}

function sortReports(reports, statuses, order) {
  return [...reports].sort((a, b) => compareReports(a, b, statuses, order));
}

function mergeSavedReports(reports, statuses) {
  const openReports = new Map();
  const repairedReports = [];
  for (const report of [...reports].sort((a, b) => a.id - b.id)) {
    const key = locationKey(report.location);
    const count =
      Number.isSafeInteger(report.count) && report.count > 0 ? report.count : 1;
    const saved = {
      ...report,
      location: displayLocation(report.location),
      count,
      notes: Array.isArray(report.notes)
        ? report.notes.filter(
            (note) => note && typeof note.text === "string" && note.text.trim(),
          )
        : [],
    };
    if (saved.status === statuses[2]) {
      repairedReports.push(saved);
      continue;
    }
    const match = openReports.get(key);
    if (match) {
      match.count += count;
      match.notes = match.notes.concat(saved.notes);
      // Keep the oldest report number and any repair status already recorded.
      if (statuses.indexOf(report.status) > statuses.indexOf(match.status))
        match.status = report.status;
      if (
        Date.parse(report.lastReportedAt) >
        (Date.parse(match.lastReportedAt) || -Infinity)
      ) {
        match.lastReportedAt = report.lastReportedAt;
      }
    } else {
      openReports.set(key, saved);
    }
  }
  return sortReports([...openReports.values(), ...repairedReports], statuses);
}

module.exports = {
  SUGGESTIONS,
  locationKey,
  displayLocation,
  reportPriority,
  reportGroup,
  compareReports,
  sortReports,
  mergeSavedReports,
};
