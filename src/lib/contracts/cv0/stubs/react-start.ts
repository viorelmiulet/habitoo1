// CV0 — înlocuitorul `@tanstack/react-start` în suită: funcția de server devine o funcție obișnuită, care își
// validează datele și primește contextul utilizatorului curent al testului.
import { cv0 } from "../state";

const chain: Record<string, unknown> = {};
for (const key of ["server", "client", "middleware", "inputValidator"]) chain[key] = () => chain;
export const createMiddleware = () => chain;
export const useServerFn = (fn: unknown) => fn;
export function createServerFn() {
  let validate = (input: unknown) => input;
  const builder = {
    middleware: () => builder,
    inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
    handler: (fn: (args: { data: unknown; context: unknown }) => unknown) =>
      async (input?: { data?: unknown }) => fn({ data: validate(input?.data), context: cv0.context }),
  };
  return builder;
}
