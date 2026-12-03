const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const { test } = require("node:test");
const { migrateRecords } = require("../upload/migrate-to-blob");

test("legacy local files are uploaded once and file records are updated", async () => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "upload-migration-test-"));
  const sourcePrefix = path.join(root, "legacy", "uploads");
  const sourceDirectory = path.join(root, "exported");
  await fs.promises.mkdir(sourcePrefix, { recursive: true });
  await fs.promises.mkdir(sourceDirectory, { recursive: true });
  await fs.promises.writeFile(path.join(sourceDirectory, "sample.txt"), "legacy content");

  const records = [
    { _id: "first", path: path.join(sourcePrefix, "sample.txt"), mimetype: "text/plain", async save() {} },
    { _id: "second", path: path.join(sourcePrefix, "sample.txt"), mimetype: "text/plain", async save() {} },
    { _id: "already-blob", path: "uploads/existing.txt", async save() {} }
  ];
  const uploads = [];
  const blobClient = {
    async put(pathname, body, options) {
      const chunks = [];
      for await (const chunk of Readable.fromWeb(body)) {
        chunks.push(chunk);
      }
      uploads.push({ pathname, content: Buffer.concat(chunks).toString(), options });
      return { pathname: `legacy/stored-${uploads.length}` };
    }
  };
  const fileModel = {
    find() {
      return {
        async *cursor() {
          yield* records;
        }
      };
    }
  };

  try {
    const count = await migrateRecords({
      fileModel,
      sourceDirectory,
      sourcePrefix,
      blobClient
    });

    assert.equal(count, 2);
    assert.equal(uploads.length, 1);
    assert.equal(uploads[0].content, "legacy content");
    assert.equal(records[0].path, records[1].path);
    assert.equal(records[2].path, "uploads/existing.txt");
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
});

test("legacy file migration rejects paths outside the exported upload root", async () => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "upload-migration-outside-test-"));
  const sourceDirectory = path.join(root, "exported");
  await fs.promises.mkdir(sourceDirectory, { recursive: true });
  const fileModel = {
    find() {
      return {
        async *cursor() {
          yield { _id: "outside", path: path.join(root, "outside", "passwd") };
        }
      };
    }
  };

  try {
    await assert.rejects(
      migrateRecords({
        fileModel,
        sourceDirectory,
        sourcePrefix: path.join(root, "legacy", "uploads"),
        blobClient: { put: async () => assert.fail("must not upload an out-of-root file") }
      }),
      /outside UPLOADS_SOURCE_PREFIX/
    );
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
});

test("legacy file migration rejects symlinks that escape the export directory", async () => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "upload-migration-symlink-test-"));
  const sourceDirectory = path.join(root, "exported");
  const outsideFile = path.join(root, "outside.txt");
  const sourcePrefix = path.join(root, "legacy", "uploads");
  await fs.promises.mkdir(sourceDirectory, { recursive: true });
  await fs.promises.mkdir(sourcePrefix, { recursive: true });
  await fs.promises.writeFile(outsideFile, "outside content");
  await fs.promises.symlink(outsideFile, path.join(sourceDirectory, "linked.txt"));

  const fileModel = {
    find() {
      return {
        async *cursor() {
          yield {
            _id: "symlink",
            path: path.join(sourcePrefix, "linked.txt"),
            async save() {}
          };
        }
      };
    }
  };

  try {
    await assert.rejects(
      migrateRecords({ fileModel, sourceDirectory, sourcePrefix, blobClient: { put: async () => {} } }),
      /resolves outside UPLOADS_SOURCE_DIR/
    );
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
});
