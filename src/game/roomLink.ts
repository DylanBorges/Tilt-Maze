const ROOM_PREFIX = 'TILTMAZE:';

/** Confere se o texto é um endereço IPv4 válido (4 números de 0 a 255). */
export function isValidIpv4(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/** Texto que vai dentro do QR code da sala. */
export function buildRoomCode(ip: string): string {
  return ROOM_PREFIX + ip;
}

/**
 * Lê o texto de um QR code e devolve o endereço da sala, ou `null` se não for um QR do Tilt Maze.
 * Também aceita o endereço puro (ex.: 192.168.1.10).
 */
export function parseRoomCode(text: string): string | null {
  const trimmed = text.trim();
  const ip = trimmed.toUpperCase().startsWith(ROOM_PREFIX)
    ? trimmed.slice(ROOM_PREFIX.length).trim()
    : trimmed;
  return isValidIpv4(ip) ? ip : null;
}
