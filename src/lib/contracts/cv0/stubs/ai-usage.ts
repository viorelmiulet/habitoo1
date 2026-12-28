import { cv0 } from "../state";
export async function writeAiUsage(_client: unknown, row: Record<string, unknown>) { cv0.usage.push(row); return true; }
