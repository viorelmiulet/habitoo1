/** Amprentele interfeței fiecărei capturi, pentru `shoot.py`:  bun scripts/site-shots/prints.ts */
import { existsSync } from "node:fs";
import { ALL_SHOTS, shotPrints, shotSources } from "@/lib/marketing/site-shot-sources";

const missing = [...new Set(ALL_SHOTS.flatMap((shot) => shotSources(shot)))].filter((file) => !existsSync(file));
console.log(JSON.stringify({ prints: shotPrints(), missing }));
