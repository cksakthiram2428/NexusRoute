import type { Response } from 'express';

interface SseClient {
  id: string;
  scopeKey: string; // 'public' or `user:${id}`
  res: Response;
}

class TelemetryStreamBroker {
  private clients = new Map<string, SseClient>();

  addClient(id: string, scopeKey: string, res: Response) {
    this.clients.set(id, { id, scopeKey, res });
  }

  removeClient(id: string) {
    this.clients.delete(id);
  }

  broadcast(scopeKey: string, event: string, payload: unknown) {
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const [id, client] of this.clients.entries()) {
      if (client.scopeKey !== scopeKey) continue;
      try {
        client.res.write(frame);
      } catch {
        this.clients.delete(id);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }
}

export const telemetryBroker = new TelemetryStreamBroker();
