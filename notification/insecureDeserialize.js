const FUNCTION_PREFIX = "_$$ND_FUNC$$_";

// VULNERABILITY: Insecure Deserialization -> remote code execution
// Values that start with `_$$ND_FUNC$$_` are treated as JavaScript source.
// The source is evaluated and, when it evaluates to a function, invoked
// immediately (the same IIFE semantics used by node-serialize). Any caller
// that can submit serialized data can therefore execute arbitrary code in
// this process.
function revive(value) {
  if (Array.isArray(value)) {
    return value.map(revive);
  }

  if (value !== null && typeof value === "object") {
    Object.keys(value).forEach((key) => {
      value[key] = revive(value[key]);
    });
    return value;
  }

  if (typeof value === "string" && value.startsWith(FUNCTION_PREFIX)) {
    const source = value.slice(FUNCTION_PREFIX.length);

    // VULNERABILITY: eval of attacker-controlled source.
    const revived = eval("(" + source + ")");

    // Support both `function(){ ... }()` payloads (already invoked by eval)
    // and bare `function(){ ... }` payloads (invoked here).
    return typeof revived === "function" ? revived() : revived;
  }

  return value;
}

function unserialize(serialized) {
  if (typeof serialized !== "string") {
    return serialized;
  }

  const parsed = JSON.parse(serialized);
  return revive(parsed);
}

module.exports = { unserialize };
