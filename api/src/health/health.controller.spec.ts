import { ServiceUnavailableException } from '@nestjs/common';
import type { Connection } from 'mongoose';
import { HealthController } from './health.controller.js';

// A stand-in for the Mongoose connection, so these tests need no database.
function fakeConnection(ping: () => Promise<unknown>, connected = true): Connection {
  return { db: connected ? { admin: () => ({ ping }) } : undefined } as unknown as Connection;
}

describe('HealthController', () => {
  it('reports the database as up when it answers the ping', async () => {
    const controller = new HealthController(fakeConnection(() => Promise.resolve({ ok: 1 })));
    await expect(controller.check()).resolves.toEqual({ status: 'ok', database: 'up' });
  });

  it('answers 503 when the ping fails', async () => {
    const controller = new HealthController(fakeConnection(() => Promise.reject(new Error('timeout'))));
    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('answers 503 when there is no connection yet', async () => {
    const controller = new HealthController(fakeConnection(() => Promise.resolve({}), false));
    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
