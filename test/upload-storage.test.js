const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const { test } = require("node:test");
const { createFileStorage } = require("../upload/storage");

function callbackResult(callback) {
  return new Promise((resolve, reject) => {
    callback((error, result) => error ? reject(error) : resolve(result));
  });
}

test("the local storage provider writes, reads, and removes uploaded files", async () => {
  const uploadDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "upload-local-test-"));
  const storage = createFileStorage({ provider: "local", uploadDir });

  try {
    const file = await callbackResult((callback) => {
      storage.multerStorage._handleFile({}, {
        originalname: "lab.txt",
        stream: Readable.from("local content")
      }, callback);
    });

    assert.equal(await fs.promises.readFile(file.path, "utf8"), "local content");
    const stream = await storage.open(file.path);
    let content = "";
    for await (const chunk of stream) {
      content += chunk.toString();
    }
    assert.equal(content, "local content");
    await storage.remove(file.path);
    assert.equal(fs.existsSync(file.path), false);
  } finally {
    await fs.promises.rm(uploadDir, { recursive: true, force: true });
  }
});

test("the Vercel Blob provider streams, retrieves, and deletes files by pathname", async () => {
  const blobs = new Map();
  const blobCalls = [];
  const blobClient = {
    async put(pathname, body, options) {
      const chunks = [];
      for await (const chunk of Readable.fromWeb(body)) {
        chunks.push(chunk);
      }
      const contents = Buffer.concat(chunks);
      blobs.set(pathname, contents);
      blobCalls.push({ pathname, options });
      return { pathname, contentType: options.contentType };
    },
    async get(pathname, options) {
      const contents = blobs.get(pathname);
      if (!contents) {
        return { statusCode: 404 };
      }
      return {
        statusCode: 200,
        stream: Readable.toWeb(Readable.from(contents))
      };
    },
    async del(pathname) {
      blobs.delete(pathname);
    }
  };
  const storage = createFileStorage({ provider: "vercel-blob", blobClient });
  const file = await callbackResult((callback) => {
    storage.multerStorage._handleFile({}, {
      originalname: "lab.txt",
      mimetype: "text/plain",
      stream: Readable.from("blob content")
    }, callback);
  });

  assert.equal(file.filename, "lab.txt");
  assert.equal(file.size, 12);
  assert.match(file.path, /^uploads\/[a-f0-9-]+-lab\.txt$/);
  assert.deepEqual(blobCalls[0].options, {
    access: "private",
    contentType: "text/plain",
    addRandomSuffix: false
  });

  const stream = await storage.open(file.path);
  let content = "";
  for await (const chunk of stream) {
    content += chunk.toString();
  }
  assert.equal(content, "blob content");

  const localCopy = await storage.materialize(file.path, file.filename);
  assert.equal(await fs.promises.readFile(localCopy.path, "utf8"), "blob content");
  await localCopy.cleanup();
  assert.equal(fs.existsSync(localCopy.path), false);

  await storage.remove(file.path);
  assert.equal(blobs.has(file.path), false);
  assert.equal(await storage.open(file.path), null);
});

test("the upload provider must be selected explicitly", () => {
  assert.throws(() => createFileStorage({ provider: undefined }), /UPLOAD_STORAGE must be set/);
  assert.throws(
    () => createFileStorage({ provider: "vercel-blob", env: {} }),
    /BLOB_READ_WRITE_TOKEN must be configured/
  );
});
