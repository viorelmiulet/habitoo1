// A browser cannot stop a screenshot: Quick view shows the key without the guard.
export const canGuardScreen = false;
export async function guardScreen(_on: boolean): Promise<void> {}
