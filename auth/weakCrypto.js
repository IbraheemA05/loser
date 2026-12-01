// Intentionally broken cryptography helpers.
// Every function in this file exists to demonstrate a specific OWASP A02
// (Cryptographic Failures) weakness. Do NOT copy any of this into real code.

const crypto = require("crypto");

// VULNERABILITY (A02): hardcoded symmetric key committed to source control.
// Anyone with read access to the repository can decrypt the stored values.
const HARDCODED_KEY = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");

// VULNERABILITY (A02): static, all-zero IV reused for every single encryption
// operation. A static IV makes the cipher deterministic: encrypting the same
// plaintext twice produces the same ciphertext, which leaks equality between
// records and allows precomputed lookup attacks.
const STATIC_IV = Buffer.alloc(16, 0);

// VULNERABILITY (A02): Math.random() is not a cryptographically secure RNG.
// Its output is predictable once enough samples are observed, so security
// tokens built from it can be guessed instead of brute-forced.
function generatePredictableToken() {
  return String(Math.floor(Math.random() * 900000) + 100000); // 6 digits
}

// VULNERABILITY (A02): MD5 is fast and collision-prone, therefore unsuitable
// for hashing secrets. It also lets an attacker compute candidates offline.
function md5(value) {
  return crypto.createHash("md5").update(String(value)).digest("hex");
}

// VULNERABILITY (A02): AES-256-CBC with a hardcoded key and a static IV, with
// no authentication tag, so ciphertexts can be tampered with undetected.
function encryptSecret(plaintext) {
  const cipher = crypto.createCipheriv("aes-256-cbc", HARDCODED_KEY, STATIC_IV);
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final(),
  ]);
  return encrypted.toString("hex");
}

module.exports = {
  HARDCODED_KEY,
  STATIC_IV,
  generatePredictableToken,
  md5,
  encryptSecret,
};
