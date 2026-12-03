const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const multer = require("multer");

const DEFAULT_UPLOAD_DIR = path.join(__dirname, "uploads");

function createFileStorage({
  env = process.env,
  provider = env.UPLOAD_STORAGE,
  uploadDir = DEFAULT_UPLOAD_DIR,
  blobClient
} = {}) {
  if (provider === "local") {
    const multerStorage = multer.diskStorage({
      destination(request, file, callback) {
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        callback(null, uploadDir);
      },
      filename(request, file, callback) {
        callback(null, file.originalname);
      }
    });

    return {
      provider,
      multerStorage,
      async open(filePath) {
        if (!fs.existsSync(filePath)) {
          return null;
        }
        return fs.createReadStream(filePath);
      },
      async remove(filePath) {
        if (fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath);
        }
      },
      async materialize(filePath) {
        return { path: filePath, cleanup: async () => {} };
      }
    };
  }

  if (provider !== "vercel-blob") {
    throw new Error("UPLOAD_STORAGE must be set to 'local' or 'vercel-blob'");
  }

  if (!blobClient && !env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN must be configured for Vercel Blob storage");
  }

  const blob = blobClient || require("@vercel/blob");
  const multerStorage = {
    _handleFile(request, file, callback) {
      let size = 0;
      const countedStream = file.stream.pipe(new Transform({
        transform(chunk, encoding, done) {
          size += chunk.length;
          done(null, chunk);
        }
      }));
      const pathname = `uploads/${randomUUID()}-${path.basename(file.originalname || "upload")}`;

      blob.put(pathname, Readable.toWeb(countedStream), {
        access: "private",
        contentType: file.mimetype,
        addRandomSuffix: false
      }).then((result) => {
        callback(null, {
          filename: file.originalname,
          path: result.pathname,
          size,
          contentType: result.contentType
        });
      }).catch(callback);
    },
    _removeFile(request, file, callback) {
      blob.del(file.path).then(() => callback(null)).catch(callback);
    }
  };

  return {
    provider,
    multerStorage,
    async open(pathname) {
      const result = await blob.get(pathname, { access: "private" });
      if (!result || result.statusCode !== 200) {
        return null;
      }
      return Readable.fromWeb(result.stream);
    },
    async remove(pathname) {
      await blob.del(pathname);
    },
    async materialize(pathname, filename) {
      const source = await this.open(pathname);
      if (!source) {
        return null;
      }

      const temporaryDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "upload-"));
      const temporaryPath = path.join(temporaryDirectory, path.basename(filename || "upload"));
      try {
        await pipeline(source, fs.createWriteStream(temporaryPath));
      } catch (error) {
        await fs.promises.rm(temporaryDirectory, { recursive: true, force: true });
        throw error;
      }

      return {
        path: temporaryPath,
        async cleanup() {
          await fs.promises.rm(temporaryDirectory, { recursive: true, force: true });
        }
      };
    }
  };
}

module.exports = { createFileStorage };
