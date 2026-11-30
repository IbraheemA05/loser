const fs = require("node:fs");
const path = require("node:path");
const { MongoClient } = require("mongodb");

async function runMigrations() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error("MONGO_URI must be set before running migrations");
  }

  const uriDatabase = new URL(uri).pathname.replace(/^\/+/, "");
  const databaseName = process.env.MONGO_DB_NAME || uriDatabase || "microservices";
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });

  try {
    await client.connect();
    const db = client.db(databaseName);
    const metadata = db.collection("_migrations");
    const applied = await metadata.find({}, { projection: { name: 1 } }).toArray();
    const appliedNames = new Set(applied.map((migration) => migration.name));
    const migrationsDir = path.join(__dirname, "migrations");
    const files = fs.readdirSync(migrationsDir)
      .filter((file) => file.endsWith(".js"))
      .sort();

    for (const file of files) {
      if (appliedNames.has(file)) {
        console.log(`Skipping ${file}`);
        continue;
      }

      const migration = require(path.join(migrationsDir, file));
      if (typeof migration.up !== "function") {
        throw new Error(`Migration ${file} must export an up(db) function`);
      }

      console.log(`Running ${file}`);
      await migration.up(db);
      await metadata.insertOne({ name: file, appliedAt: new Date() });
      console.log(`Applied ${file}`);
    }
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  runMigrations().catch((error) => {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  });
}

module.exports = { runMigrations };
