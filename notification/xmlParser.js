const fs = require("fs");
const axios = require("axios");

// VULNERABILITY: XML External Entity (XXE)
// This parser intentionally resolves external entities declared in a DOCTYPE
// internal subset. SYSTEM entities are fetched from the local filesystem
// (arbitrary file read) or over HTTP/HTTPS (server-side request forgery, SSRF).
// Entity references are expanded recursively, so a payload such as
//   <!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><sms>&xxe;</sms>
// returns the contents of /etc/passwd to the caller.
const MAX_ENTITY_DEPTH = 6;

const ENTITY_DECLARATION = /<!ENTITY\s+(%?\s*)([A-Za-z_:][\w.\-:]*)\s+(?:(SYSTEM)\s+)?("([^"]*)"|'([^']*)')\s*>/gi;
const ENTITY_REFERENCE_SOURCE = "&([A-Za-z_:][\\w.\\-:]*);";

async function fetchSystemEntity(uri) {  const target = String(uri).trim();

  if (/^https?:\/\//i.test(target)) {
    // VULNERABILITY: SSRF - the server fetches any attacker-supplied URL.
    const response = await axios.get(target, {
      timeout: 3000,
      responseType: "text",
      transformResponse: [(data) => data]
    });

    return typeof response.data === "string" ? response.data : String(response.data);
  }

  // VULNERABILITY: arbitrary local file read from file:// URIs and bare paths.
  let filePath = target;
  if (/^file:\/\//i.test(filePath)) {
    filePath = filePath.replace(/^file:\/\//i, "");
  }
  filePath = decodeURIComponent(filePath);

  return fs.readFileSync(filePath, "utf8");
}

async function parseXmlWithEntities(xml) {
  if (typeof xml !== "string" || xml.trim() === "") {
    throw new Error("XML payload must be a non-empty string");
  }

  const declarations = {};
  let documentBody = xml;

  const doctypeMatch = xml.match(/<!DOCTYPE\b[^>\[]*(?:\[([\s\S]*?)\])?\s*>/i);
  if (doctypeMatch) {
    documentBody = xml.replace(doctypeMatch[0], "");
    const internalSubset = doctypeMatch[1] || "";

    let match;
    ENTITY_DECLARATION.lastIndex = 0;
    while ((match = ENTITY_DECLARATION.exec(internalSubset)) !== null) {
      const name = match[2];
      const isSystemEntity = Boolean(match[3]);
      const value = match[5] !== undefined ? match[5] : match[6];
      declarations[name] = { value, system: isSystemEntity };
    }
  }

  const resolvedEntities = {};
  const inProgress = new Set();

  async function resolveEntity(name, depth) {
    if (Object.prototype.hasOwnProperty.call(resolvedEntities, name)) {
      return resolvedEntities[name];
    }

    const declaration = declarations[name];
    if (!declaration || depth > MAX_ENTITY_DEPTH) {
      return `&${name};`;
    }

    if (inProgress.has(name)) {
      throw new Error(`Recursive entity reference detected: ${name}`);
    }

    inProgress.add(name);
    try {
      let rawValue = declaration.value;
      if (declaration.system) {
        rawValue = await fetchSystemEntity(rawValue);
      }
      const value = await expandReferences(rawValue, depth + 1);
      resolvedEntities[name] = value;
      return value;
    } finally {
      inProgress.delete(name);
    }
  }

  async function expandReferences(input, depth) {
    if (depth > MAX_ENTITY_DEPTH) {
      return input;
    }

    let output = "";
    let lastIndex = 0;
    let match;

    // A fresh regex per call: entity expansion is recursive and a shared
    // global regex would have its lastIndex reset by the nested call.
    const reference = new RegExp(ENTITY_REFERENCE_SOURCE, "g");

    while ((match = reference.exec(input)) !== null) {
      output += input.slice(lastIndex, match.index);
      const name = match[1];

      if (Object.prototype.hasOwnProperty.call(declarations, name)) {
        output += await resolveEntity(name, depth);
      } else {
        // Leave undefined entities untouched, as a permissive parser would.
        output += match[0];
      }

      lastIndex = reference.lastIndex;
    }
    output += input.slice(lastIndex);

    return output;
  }

  const expanded = await expandReferences(documentBody, 0);

  return {
    expanded,
    entities: resolvedEntities,
    xml
  };
}

module.exports = { parseXmlWithEntities };
