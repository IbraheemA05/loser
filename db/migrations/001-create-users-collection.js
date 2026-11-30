async function up(db) {
  const validator = {
    $jsonSchema: {
      bsonType: "object",
      required: ["userId", "username", "email", "password"],
      additionalProperties: false,
      properties: {
        _id: {},
        userId: { bsonType: "string" },
        username: { bsonType: "string" },
        email: { bsonType: "string" },
        password: { bsonType: "string" },
        resetToken: { bsonType: ["string", "null"] },
        resetTokenExpiry: { bsonType: ["date", "null"] },
        createdAt: { bsonType: "date" },
        updatedAt: { bsonType: "date" }
      }
    }
  };
  const exists = await db.listCollections({ name: "users" }, { nameOnly: true }).hasNext();

  if (exists) {
    await db.command({ collMod: "users", validator, validationLevel: "strict", validationAction: "error" });
  } else {
    await db.createCollection("users", { validator });
  }

  await db.collection("users").createIndexes([
    { key: { userId: 1 }, unique: true },
    { key: { email: 1 }, unique: true },
    { key: { username: 1 }, unique: true },
    { key: { resetToken: 1 }, sparse: true }
  ]);
}

module.exports = { up };
