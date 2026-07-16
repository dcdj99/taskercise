// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { Express } from 'express';
import { createTaskerciseApplication, type TaskerciseApplication } from './app';
import { isRecord } from '../shared/contracts';

let desktopServer: Server | undefined;
let phoneServer: Server | undefined;
let application: TaskerciseApplication | undefined;

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Expected JSON object');
  }

  return value;
}

function requireString(value: unknown): string {
  if (typeof value !== 'string') {
    throw new Error('Expected string');
  }

  return value;
}

async function listen(app: Express): Promise<{ server: Server; origin: string }> {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();

  if (address === null || typeof address === 'string') {
    throw new Error('Expected TCP server address');
  }

  return { server, origin: 'http://127.0.0.1:' + address.port };
}

async function closeServer(server: Server | undefined): Promise<void> {
  if (server === undefined) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    server.close((error) => error === undefined ? resolve() : reject(error));
  });
}

afterEach(async () => {
  await closeServer(desktopServer);
  await closeServer(phoneServer);
  application?.service.close();
  desktopServer = undefined;
  phoneServer = undefined;
  application = undefined;
});

describe('Taskercise local API and phone gateway', () => {
  it('authorizes only an active pairing and sends an allow-listed phone DTO', async () => {
    let currentTime = new Date('2026-07-16T00:00:00.000Z');
    application = createTaskerciseApplication({
      databasePath: ':memory:',
      phoneOrigin: 'http://192.168.1.20:8788',
      now: () => currentTime
    });
    const desktop = await listen(application.desktop);
    const phone = await listen(application.phoneGateway);
    desktopServer = desktop.server;
    phoneServer = phone.server;

    const sessionResponse = await fetch(desktop.origin + '/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: 'manual',
        input: {
          durationMinutes: 5,
          environment: 'desk',
          equipment: ['none'],
          experience: 'beginner',
          confidence: 'new',
          intensity: 'gentle',
          avoidances: [],
          recentMovementIds: []
        }
      })
    });
    const session = requireRecord(await sessionResponse.json());
    const sessionId = requireString(session['id']);

    const pairingResponse = await fetch(desktop.origin + '/api/sessions/' + sessionId + '/pairings', {
      method: 'POST'
    });
    const pairing = requireRecord(await pairingResponse.json());
    const phoneUrl = new URL(requireString(pairing['phoneUrl']));
    const token = phoneUrl.hash.replace('#pairing=', '');

    const unpaired = await fetch(phone.origin + '/phone/sessions/' + sessionId);
    expect(unpaired.status).toBe(401);

    const paired = await fetch(phone.origin + '/phone/sessions/' + sessionId, {
      headers: { authorization: 'Bearer ' + token }
    });
    const phoneBody = requireRecord(await paired.json());
    const serializedPhoneBody = JSON.stringify(phoneBody);

    expect(paired.status).toBe(200);
    expect(phoneUrl.hash.startsWith('#pairing=')).toBe(true);
    expect(phoneBody['allowedActions']).toContain('easier');
    expect(phoneBody['allowedActions']).toContain('stop');
    expect(serializedPhoneBody).not.toContain('SENTINEL_PROMPT');
    expect(serializedPhoneBody).not.toContain('SENTINEL_SOURCE_CODE');
    expect(serializedPhoneBody).not.toContain('SENTINEL_RAW_APP_SERVER');
    expect(serializedPhoneBody).not.toContain('approval');

    const complete = await fetch(phone.origin + '/phone/sessions/' + sessionId + '/actions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'finish' })
    });
    expect(requireRecord(await complete.json())['status']).toBe('completed');

    const secondSessionResponse = await fetch(desktop.origin + '/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: 'manual',
        input: {
          durationMinutes: 1,
          environment: 'desk',
          equipment: ['none'],
          experience: 'beginner',
          confidence: 'new',
          intensity: 'gentle',
          avoidances: [],
          recentMovementIds: []
        }
      })
    });
    const secondSession = requireRecord(await secondSessionResponse.json());
    const crossSession = await fetch(phone.origin + '/phone/sessions/' + requireString(secondSession['id']), {
      headers: { authorization: 'Bearer ' + token }
    });
    expect(crossSession.status).toBe(401);

    const secondSessionId = requireString(secondSession['id']);
    const secondPairingResponse = await fetch(desktop.origin + '/api/sessions/' + secondSessionId + '/pairings', {
      method: 'POST'
    });
    const secondPairing = requireRecord(await secondPairingResponse.json());
    const secondToken = new URL(requireString(secondPairing['phoneUrl'])).hash.replace('#pairing=', '');
    const stopped = await fetch(phone.origin + '/phone/sessions/' + secondSessionId + '/actions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + secondToken },
      body: JSON.stringify({ action: 'stop' })
    });
    expect(requireRecord(await stopped.json())['status']).toBe('cancelled');

    currentTime = new Date(currentTime.getTime() + 91 * 60 * 1000);
    const expired = await fetch(phone.origin + '/phone/sessions/' + sessionId, {
      headers: { authorization: 'Bearer ' + token }
    });
    expect(expired.status).toBe(401);
  });

  it('keeps desktop routes out of the phone gateway and rejects localhost pairing origins', async () => {
    expect(() => createTaskerciseApplication({
      databasePath: ':memory:',
      phoneOrigin: 'http://localhost:8788'
    })).toThrow('explicit LAN origin');

    application = createTaskerciseApplication({
      databasePath: ':memory:',
      phoneOrigin: 'http://192.168.1.20:8788'
    });
    const phone = await listen(application.phoneGateway);
    phoneServer = phone.server;

    const desktopRoute = await fetch(phone.origin + '/api/health');
    expect(desktopRoute.status).toBe(404);
  });
});
