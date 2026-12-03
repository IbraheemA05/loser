const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const mongoose = require("mongoose");
const { put } = require("@vercel/blob");

const fileSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  originalName: { type: String, required: true },
  filename: { type: String, required: true },
  mimetype: { type: String },
  size: { type: Number },
  path: { type: String, required: true },
  isPublic: { type: Boolean, default: false },
  downloadCount: { type: Number, default: 0 }
}, { timestamps: true });

async function migrateRecords({ fileModel, sourceDirectory, sourcePrefix, blobClient }) {
  const resolvedSourceDirectory = path.resolve(sourceDirectory);
  const resolvedSourcePrefix = path.resolve(sourcePrefix);
  const canonicalSourceDirectory = await fs.promises.realpath(resolvedSourceDirectory);
  const migratedPaths = new Map();
  let migratedCount = 0;

  for await (const record of fileModel.find({}).cursor()) {
    if (!path.isAbsolute(record.path)) {
      continue;
    }

    const relativePath = path.relative(resolvedSourcePrefix, path.resolve(record.path));
    if (
      !relativePath
      || relativePath === ".."
      || relativePath.startsWith(`..${path.sep}`)
      || path.isAbsolute(relativePath)
    ) {
      throw new Error(`File record ${record._id} is outside UPLOADS_SOURCE_PREFIX`);
    }

    const sourcePath = path.resolve(resolvedSourceDirectory, relativePath);
    const sourceRelativePath = path.relative(resolvedSourceDirectory, sourcePath);
    if (
      sourceRelativePath === ".."
      || sourceRelativePath.startsWith(`..${path.sep}`)
      || path.isAbsolute(sourceRelativePath)
    ) {
      throw new Error(`File record ${record._id} resolves outside UPLOADS_SOURCE_DIR`);
    }
    let canonicalSourcePath;
    try {
      canonicalSourcePath = await fs.promises.realpath(sourcePath);
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new Error(`Source file for record ${record._id} is missing: ${sourcePath}`);
      }
      throw error;
    }

    const canonicalRelativePath = path.relative(canonicalSourceDirectory, canonicalSourcePath);
    if (
      canonicalRelativePath === ".."
      || canonicalRelativePath.startsWith(`..${path.sep}`)
      || path.isAbsolute(canonicalRelativePath)
    ) {
      throw new Error(`Source file for record ${record._id} resolves outside UPLOADS_SOURCE_DIR`);
    }
    if (!(await fs.promises.stat(canonicalSourcePath)).isFile()) {
      throw new Error(`Source file for record ${record._id} is not a regular file`);
    }

    let blobPath = migratedPaths.get(record.path);
    if (!blobPath) {
      const result = await blobClient.put(
        `legacy/${record._id}/${path.basename(relativePath)}`,
        Readable.toWeb(fs.createReadStream(canonicalSourcePath)),
        {
          access: "private",
          addRandomSuffix: true,
          contentType: record.mimetype || "application/octet-stream"
        }
      );
      blobPath = result.pathname;
      migratedPaths.set(record.path, blobPath);
    }

    record.path = blobPath;
    await record.save();
    migratedCount += 1;
  }

  return migratedCount;
}

async function runMigration({ env = process.env, mongooseClient = mongoose, blobClient = { put } } = {}) {
  if (!env.MONGO_URI) {
    throw new Error("MONGO_URI must be set to the target database");
  }
  if (!env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN must be set for file migration");
  }
  if (!env.UPLOADS_SOURCE_DIR || !env.UPLOADS_SOURCE_PREFIX) {
    throw new Error("UPLOADS_SOURCE_DIR and UPLOADS_SOURCE_PREFIX must be set");
  }
  if (!fs.existsSync(env.UPLOADS_SOURCE_DIR) || !fs.statSync(env.UPLOADS_SOURCE_DIR).isDirectory()) {
    throw new Error("UPLOADS_SOURCE_DIR must point to an exported upload directory");
  }

  await mongooseClient.connect(env.MONGO_URI, {
    ...(env.MONGO_DB_NAME ? { dbName: env.MONGO_DB_NAME } : {})
  });
  try {
    const File = mongooseClient.models.File || mongooseClient.model("File", fileSchema);
    return await migrateRecords({
      fileModel: File,
      sourceDirectory: env.UPLOADS_SOURCE_DIR,
      sourcePrefix: env.UPLOADS_SOURCE_PREFIX,
      blobClient
    });
  } finally {
    await mongooseClient.disconnect();
  }
}

if (require.main === module) {
  runMigration()
    .then((count) => console.log(`Migrated ${count} file record(s) to Vercel Blob`))
    .catch((error) => {
      console.error("Upload migration failed:", error);
      process.exitCode = 1;
    });
}

module.exports = { migrateRecords, runMigration };
