import { getDb, seedDatabase } from "./db";

const db = getDb();
seedDatabase(db, { force: true });
console.log("ReadyRoute database reset and seeded with 6 Mumbai hospitals.");
