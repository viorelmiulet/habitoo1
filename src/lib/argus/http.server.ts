/**
 * Helper-e server-only pentru răspunsurile HTTP și IP-ul apelantului.
 * Importul `@tanstack/react-start/server` trebuie să rămână într-un modul
 * `.server.ts`, ca să nu intre în graful clientului.
 */
import { argusClientIpFrom } from "./client-ip";
import { getRequestHeader, setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";

/** IP-ul utilizatorului, trimis Argus ca `client_ip` (doar IPv4 valid). În afara unei cereri nu se trimite niciun IP. */
export function argusClientIp(): string | null {
  try {
    return argusClientIpFrom((name) => getRequestHeader(name));
  } catch {
    return null;
  }
}

/** Fără cache pe răspunsurile cu stare de conexiune. */
export function argusNoStore(): void {
  setResponseHeader("Cache-Control", "no-store");
}

/** Cod de stare pentru refuzurile de acces. */
export function argusResponseStatus(status: number): void {
  setResponseStatus(status);
}
