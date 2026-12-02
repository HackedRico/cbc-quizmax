const RTT_DECAY_MS = 5;

/** Postgres sends microseconds; trim to milliseconds so every browser parses the timestamp. */
export function parseInstant(value: string): number {
  return Date.parse(value.replace(/(\.\d{3})\d+/, "$1"));
}

/** Track the offset to the server clock, trusting the sample with the shortest round trip. */
export class ServerClock {
  private offsetMs = 0;
  private bestRttMs = Number.POSITIVE_INFINITY;

  observe(serverNow: string, sentAt: number, receivedAt: number): void {
    const rtt = receivedAt - sentAt;
    this.bestRttMs += RTT_DECAY_MS;
    if (rtt > this.bestRttMs) {
      return;
    }
    this.bestRttMs = rtt;
    this.offsetMs = parseInstant(serverNow) - (sentAt + receivedAt) / 2;
  }

  now(): number {
    return Date.now() + this.offsetMs;
  }
}
