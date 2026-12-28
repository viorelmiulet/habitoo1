export async function withAiProviderFallback<T>(primary: unknown, run: (provider: unknown) => Promise<T>) {
  return { result: await run(primary), provider: primary, fallbackUsed: false };
}
