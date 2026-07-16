import { Router, type Request, type Response } from 'express';
import { isAbsolute } from 'node:path';
import { AppServerCodexAdapter, type CodexAdapter } from './codex/adapter';
import {
  AVOIDANCES,
  CONFIDENCE_LEVELS,
  ENVIRONMENTS,
  EQUIPMENT,
  EXPERIENCES,
  INTENSITIES,
  SESSION_ACTIONS,
  SESSION_MODES,
  assertDurationMinutes,
  isRecord,
  type PlanInput,
  type Profile,
  type SessionActionRequest,
  type SessionMode
} from '../shared/contracts';
import { createPlan } from '../shared/planner';
import type { SessionService } from './session-service';

export interface DesktopRoutesOptions {
  service: SessionService;
  phoneOrigin: string | null;
  createCodexAdapter?: () => CodexAdapter;
}

function bodyRecord(request: Request): Record<string, unknown> {
  if (!isRecord(request.body as unknown)) {
    throw new Error('Expected a JSON object');
  }

  return request.body as Record<string, unknown>;
}

function stringValue(value: unknown, context: string): string {
  if (typeof value !== 'string') {
    throw new Error('Expected a string for ' + context);
  }

  return value;
}

function optionalString(value: unknown, context: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  return stringValue(value, context);
}

function arrayValue(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error('Expected an array for ' + context);
  }

  return value;
}

function enumValue<T extends readonly string[]>(value: unknown, allowed: T, context: string): T[number] {
  if (typeof value !== 'string' || !allowed.some((item) => item === value)) {
    throw new Error('Invalid value for ' + context);
  }

  return value as T[number];
}

function enumArray<T extends readonly string[]>(value: unknown, allowed: T, context: string): T[number][] {
  return arrayValue(value, context).map((item, index) => enumValue(item, allowed, context + '[' + index + ']'));
}

function stringArray(value: unknown, context: string): string[] {
  return arrayValue(value, context).map((item, index) => stringValue(item, context + '[' + index + ']'));
}

function booleanValue(value: unknown, context: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error('Expected a boolean for ' + context);
  }

  return value;
}

function assertOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      throw new Error('Unexpected field ' + key);
    }
  }
}

function parsePlanInput(value: unknown): PlanInput {
  if (!isRecord(value)) {
    throw new Error('Expected a plan input');
  }
  const durationMinutes = value['durationMinutes'];

  if (typeof durationMinutes !== 'number') {
    throw new Error('Expected a numeric duration');
  }
  assertDurationMinutes(durationMinutes);

  return {
    durationMinutes,
    environment: enumValue(value['environment'], ENVIRONMENTS, 'input.environment'),
    equipment: enumArray(value['equipment'], EQUIPMENT, 'input.equipment'),
    experience: enumValue(value['experience'], EXPERIENCES, 'input.experience'),
    confidence: enumValue(value['confidence'], CONFIDENCE_LEVELS, 'input.confidence'),
    intensity: enumValue(value['intensity'], INTENSITIES, 'input.intensity'),
    avoidances: enumArray(value['avoidances'], AVOIDANCES, 'input.avoidances'),
    recentMovementIds: stringArray(value['recentMovementIds'], 'input.recentMovementIds')
  };
}

function parseProfile(value: unknown): Profile {
  if (!isRecord(value) || !isRecord(value['environments'])) {
    throw new Error('Expected a profile');
  }
  const environments = value['environments'];

  return {
    experience: enumValue(value['experience'], EXPERIENCES, 'profile.experience'),
    confidence: enumValue(value['confidence'], CONFIDENCE_LEVELS, 'profile.confidence'),
    environments: {
      desk: enumArray(environments['desk'], EQUIPMENT, 'profile.environments.desk'),
      home: enumArray(environments['home'], EQUIPMENT, 'profile.environments.home'),
      gym: enumArray(environments['gym'], EQUIPMENT, 'profile.environments.gym')
    },
    intensity: enumValue(value['intensity'], INTENSITIES, 'profile.intensity'),
    avoidances: enumArray(value['avoidances'], AVOIDANCES, 'profile.avoidances'),
    reducedMotion: booleanValue(value['reducedMotion'], 'profile.reducedMotion')
  };
}

function parseSessionAction(value: unknown): SessionActionRequest {
  if (!isRecord(value)) {
    throw new Error('Expected an action');
  }
  assertOnlyKeys(value, ['action', 'movementId']);
  const movementId = optionalString(value['movementId'], 'action.movementId');

  return {
    action: enumValue(value['action'], SESSION_ACTIONS, 'action.action'),
    ...(movementId === undefined ? {} : { movementId })
  };
}

function desktopError(response: Response, error: unknown): void {
  const message = error instanceof Error ? error.message : 'Request could not be completed';
  response.status(400).json({ error: message });
}

function phoneError(response: Response, error: unknown): void {
  const message = error instanceof Error ? error.message : '';
  if (message === 'Invalid or expired pairing') {
    response.status(401).json({ error: 'Invalid or expired pairing' });
    return;
  }

  response.status(400).json({ error: 'Phone action could not be completed' });
}

function phoneToken(request: Request): string | null {
  const authorization = request.get('authorization');
  const prefix = 'Bearer ';
  if (authorization === undefined || !authorization.startsWith(prefix)) {
    return null;
  }

  const token = authorization.slice(prefix.length).trim();
  return token.length === 0 ? null : token;
}

function sessionIdFrom(request: Request): string {
  return stringValue(request.params['sessionId'], 'session id');
}

export function validatePhoneOrigin(value: string): string {
  const origin = new URL(value);
  const host = origin.hostname.toLowerCase();

  if ((origin.protocol !== 'http:' && origin.protocol !== 'https:') || host === 'localhost' || host === '::1' || host.startsWith('127.')) {
    throw new Error('TASKERCISE_PHONE_ORIGIN must be an explicit LAN origin, not localhost');
  }
  if (origin.pathname !== '/' || origin.search !== '' || origin.hash !== '') {
    throw new Error('TASKERCISE_PHONE_ORIGIN must contain only an origin');
  }

  return origin.origin;
}

export function createDesktopRouter(options: DesktopRoutesOptions): Router {
  const router = Router();
  const createCodexAdapter = options.createCodexAdapter ?? (() => new AppServerCodexAdapter());
  const adapters = new Map<string, { adapter: CodexAdapter; unsubscribe: () => void }>();

  router.get('/bootstrap', (_request, response) => {
    response.json({ profile: options.service.getProfile(), momentum: options.service.getMomentum() });
  });

  router.put('/profile', (request, response) => {
    try {
      response.json(options.service.saveProfile(parseProfile(request.body as unknown)));
    } catch (error: unknown) {
      desktopError(response, error);
    }
  });

  router.post('/sessions', (request, response) => {
    try {
      const body = bodyRecord(request);
      const mode = enumValue(body['mode'], SESSION_MODES, 'mode') as SessionMode;
      const input = parsePlanInput(body['input']);
      const session = options.service.createSession({ mode, plan: createPlan(input) });
      response.status(201).json(session);
    } catch (error: unknown) {
      desktopError(response, error);
    }
  });

  router.get('/sessions/:sessionId', (request, response) => {
    const session = options.service.getSession(sessionIdFrom(request));
    if (session === null) {
      response.status(404).json({ error: 'Session not found' });
      return;
    }

    response.json(session);
  });

  router.post('/sessions/:sessionId/actions', (request, response) => {
    try {
      response.json(options.service.applyAction(sessionIdFrom(request), parseSessionAction(request.body as unknown)));
    } catch (error: unknown) {
      desktopError(response, error);
    }
  });

  router.post('/sessions/:sessionId/pairings', (request, response) => {
    try {
      if (options.phoneOrigin === null) {
        response.status(503).json({ error: 'Phone handoff needs an explicit LAN origin' });
        return;
      }

      const pairing = options.service.createPhonePairing(sessionIdFrom(request));
      response.status(201).json({
        sessionId: pairing.sessionId,
        expiresAt: pairing.expiresAt,
        phoneUrl: options.phoneOrigin + '/phone/' + pairing.sessionId + '#pairing=' + encodeURIComponent(pairing.token)
      });
    } catch (error: unknown) {
      desktopError(response, error);
    }
  });

  router.get('/progress/export', (_request, response) => {
    response.json(options.service.exportData());
  });

  router.post('/import', (request, response) => {
    try {
      options.service.importData(request.body as unknown);
      response.json({ imported: true, momentum: options.service.getMomentum() });
    } catch (error: unknown) {
      desktopError(response, error);
    }
  });

  router.post('/codex/start', async (request, response) => {
    try {
      const body = bodyRecord(request);
      const prompt = stringValue(body['prompt'], 'prompt');
      const cwd = stringValue(body['cwd'], 'cwd');
      if (prompt.trim().length === 0 || !isAbsolute(cwd)) {
        throw new Error('Codex requires non-empty task text and an absolute working folder');
      }

      const input = parsePlanInput(body['input']);
      const session = options.service.createSession({ mode: 'codex', plan: createPlan(input) });
      const adapter = createCodexAdapter();
      const unsubscribe = adapter.subscribe((link) => {
        options.service.updateCodexLink(session.id, link);
      });
      adapters.set(session.id, { adapter, unsubscribe });
      const threadId = optionalString(body['threadId'], 'threadId');
      const link = await adapter.start({
        prompt,
        cwd,
        ...(threadId === undefined ? {} : { threadId })
      });
      const updated = options.service.updateCodexLink(session.id, link);
      response.status(201).json(updated);
    } catch (error: unknown) {
      desktopError(response, error);
    }
  });

  return router;
}

export function createPhoneRouter(service: SessionService): Router {
  const router = Router();

  router.get('/phone/sessions/:sessionId', (request, response) => {
    const token = phoneToken(request);
    if (token === null) {
      response.status(401).json({ error: 'Invalid or expired pairing' });
      return;
    }

    try {
      response.json(service.getPhoneSession(sessionIdFrom(request), token));
    } catch (error: unknown) {
      phoneError(response, error);
    }
  });

  router.post('/phone/sessions/:sessionId/actions', (request, response) => {
    const token = phoneToken(request);
    if (token === null) {
      response.status(401).json({ error: 'Invalid or expired pairing' });
      return;
    }

    try {
      response.json(service.applyPhoneAction(sessionIdFrom(request), token, parseSessionAction(request.body as unknown)));
    } catch (error: unknown) {
      phoneError(response, error);
    }
  });

  return router;
}
