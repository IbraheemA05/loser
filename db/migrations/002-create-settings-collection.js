async function up(db) {
  const validator = {
    $jsonSchema: {
      bsonType: "object",
      required: ["userId"],
      additionalProperties: false,
      properties: {
        _id: {},
        userId: { bsonType: "string" },
        preferences: {
          bsonType: "object",
          properties: {
            theme: { bsonType: "string" },
            language: { bsonType: "string" },
            timezone: { bsonType: "string" }
          }
        },
        notifications: {
          bsonType: "object",
          properties: {
            email: { bsonType: "bool" }
          }
        },
        privacy: {
          bsonType: "object",
          properties: {
            profileVisible: { bsonType: "bool" },
            searchIndexing: { bsonType: "bool" }
          }
        }
      }
    }
  };
  const exists = await db.listCollections({ name: "settings" }, { nameOnly: true }).hasNext();

  if (exists) {
    await db.command({ collMod: "settings", validator, validationLevel: "strict", validationAction: "error" });
  } else {
    await db.createCollection("settings", { validator });
  }

  await db.collection("settings").createIndex({ userId: 1 }, { unique: true });
}

module.exports = { up };