// CV0 — clientul de server al aplicației devine clientul fără RLS al bazei de date de probă.
import { cv0 } from "../state";
export const supabaseAdmin = new Proxy({}, { get: (_target, key) => (cv0.db!.admin as unknown as Record<string | symbol, unknown>)[key] });
