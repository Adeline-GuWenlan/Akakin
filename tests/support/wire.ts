/** A wire between a browser and the server on this computer, which a test can cut or freeze, as a phone does with a page in the background. */
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

export interface Wire {
  port: number;
  /** How many connections were made */
  made(): number;
  /** Nothing goes through the open connections any more, and neither side is told. New ones work. */
  freeze(): void;
  /** Break all connections. New ones break too, until `mend`. */
  cut(): void;
  mend(): void;
  close(): Promise<void>;
}

export async function startWire(target: number): Promise<Wire> {
  const open = new Set<Socket>();
  let broken = false;
  let made = 0;
  const server = createServer((client) => {
    made += 1;
    if (broken) return void client.destroy();
    const outgoing = connect(target, '127.0.0.1');
    client.pipe(outgoing).pipe(client);
    for (const [one, other] of [[client, outgoing], [outgoing, client]] as const) {
      open.add(one);
      one.on('error', () => other.destroy());
      one.on('close', () => (open.delete(one), other.destroy()));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const cut = () => {
    broken = true;
    for (const socket of open) socket.destroy();
  };
  return {
    port: (server.address() as AddressInfo).port,
    made: () => made,
    freeze: () => {
      for (const socket of open) socket.unpipe().pause();
    },
    cut,
    mend: () => void (broken = false),
    close: () => {
      cut();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
