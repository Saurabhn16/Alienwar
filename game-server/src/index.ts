import { createWriteStream, mkdirSync } from "node:fs";
import { MatchRoom } from "./rooms/MatchRoom";
import { createServer } from "./server";

const port = Number(process.env.PORT ?? 2567);
const debugCommands = process.argv.includes("--debug");

// One JSON line per core roll, for fairness audits.
mkdirSync("logs", { recursive: true });
const rolls = createWriteStream("logs/alien-rolls.jsonl", { flags: "a" });
rolls.on("error", (error) => console.error("could not write the roll log", error));
MatchRoom.logRoll = (entry) => void rolls.write(`${JSON.stringify(entry)}\n`);

await createServer({ debugCommands }).listen(port);
console.log(`THE LAST 16 server on port ${port}${debugCommands ? " (debug commands on)" : ""}`);
