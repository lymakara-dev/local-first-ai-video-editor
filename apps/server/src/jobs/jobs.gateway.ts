import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { WebSocket } from 'ws';
import type { Job } from '@lfve/core';

/** Pushes job status updates to every connected renderer. */
@WebSocketGateway({ path: '/ws' })
export class JobsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly clients = new Set<WebSocket>();

  handleConnection(client: WebSocket): void {
    this.clients.add(client);
  }

  handleDisconnect(client: WebSocket): void {
    this.clients.delete(client);
  }

  broadcastJob(job: Job): void {
    const msg = JSON.stringify({ type: 'job', job });
    for (const c of this.clients) {
      if (c.readyState === 1) c.send(msg);
    }
  }
}
