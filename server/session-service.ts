import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { MOVEMENT_CATALOG } from '../shared/catalog';
import {
  AVOIDANCES,
  CODEX_LIFECYCLES,
  CONFIDENCE_LEVELS,
  ENVIRONMENTS,
  EQUIPMENT,
  EXPERIENCES,
  INTENSITIES,
  MOVEMENT_CATEGORIES,
  SESSION_ACTIONS,
  SESSION_MODES,
  SESSION_STATUSES,
  isRecord,
  parseJsonRecord,
  type CodexSessionLink,
  type Environment,
  type Movement,
  type MovementPlanStep,
  type PhonePlanStepDto,
  type PhoneSessionDto,
  type Profile,
  type ScheduledStep,
  type SessionActionRequest,
  type SessionMode,
  type SessionPlan,
  type WorkoutSession
} from '../shared/contracts';
import { createDatabase, inTransaction } from './database';

const STEP_KINDS = ['warmup', 'movement', 'rest', 'cooldown'] as const;

export interface Momentum {
  completedSessions: number;
  minutesMoved: number;
  varietyCount: number;
  badges: string[];
}

export interface LocalExport {
  version: 1;
  profile: Profile | null;
  sessions: WorkoutSession[];
}

export interface PhonePairing {
  sessionId: string;
  token: string;
  expiresAt: string;
}

export interface CreateSessionInput {
  mode: SessionMode;
  plan: SessionPlan;
  codexLink?: CodexSessionLink;
}

export interface SessionServiceOptions {
  now?: () => Date;
  idFactory?: () => string;
  pairingTtlMs?: number;
}

export interface SessionService {
  close(): void;
  saveProfile(profile: Profile): Profile;
  getProfile(): Profile | null;
  createSession(input: CreateSessionInput): WorkoutSession;
  getSession(sessionId: string): WorkoutSession | null;
  createPhonePairing(sessionId: string): PhonePairing;
  getPhoneSession(sessionId: string, token: string): PhoneSessionDto;
  applyPhoneAction(sessionId: string, token: string, request: SessionActionRequest): PhoneSessionDto;
  applyAction(sessionId: string, request: SessionActionRequest): WorkoutSession;
  updateCodexLink(sessionId: string, link: CodexSessionLink): WorkoutSession;
  getMomentum(): Momentum;
  exportData(): LocalExport;
  importData(payload: unknown): void;
}

function readRecord(value: unknown, context: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Expected an object for ' + context);
  }

  return value;
}

function readString(value: unknown, context: string): string {
  if (typeof value !== 'string') {
    throw new Error('Expected a string for ' + context);
  }

  return value;
}

function readNullableString(value: unknown, context: string): string | null {
  if (value === null) {
    return null;
  }

  return readString(value, context);
}

function readOptionalString(value: unknown, context: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  return readString(value, context);
}

function readNumber(value: unknown, context: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Expected a finite number for ' + context);
  }

  return value;
}

function readInteger(value: unknown, context: string): number {
  const number = readNumber(value, context);
  if (!Number.isInteger(number)) {
    throw new Error('Expected an integer for ' + context);
  }

  return number;
}

function readArray(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error('Expected an array for ' + context);
  }

  return value;
}

function readStringArray(value: unknown, context: string): string[] {
  return readArray(value, context).map((item, index) => readString(item, context + '[' + index + ']'));
}

function readEnum<T extends readonly string[]>(value: unknown, allowed: T, context: string): T[number] {
  if (typeof value !== 'string' || !allowed.some((item) => item === value)) {
    throw new Error('Invalid value for ' + context);
  }

  return value as T[number];
}

function readEnumArray<T extends readonly string[]>(value: unknown, allowed: T, context: string): T[number][] {
  return readArray(value, context).map((item, index) => readEnum(item, allowed, context + '[' + index + ']'));
}

function parseProfile(value: unknown): Profile {
  const record = readRecord(value, 'profile');
  const environments = readRecord(record['environments'], 'profile.environments');

  return {
    experience: readEnum(record['experience'], EXPERIENCES, 'profile.experience'),
    confidence: readEnum(record['confidence'], CONFIDENCE_LEVELS, 'profile.confidence'),
    environments: {
      desk: readEnumArray(environments['desk'], EQUIPMENT, 'profile.environments.desk'),
      home: readEnumArray(environments['home'], EQUIPMENT, 'profile.environments.home'),
      gym: readEnumArray(environments['gym'], EQUIPMENT, 'profile.environments.gym')
    },
    intensity: readEnum(record['intensity'], INTENSITIES, 'profile.intensity'),
    avoidances: readEnumArray(record['avoidances'], AVOIDANCES, 'profile.avoidances'),
    reducedMotion: record['reducedMotion'] === true
  };
}

function parseMovement(value: unknown): Movement {
  const record = readRecord(value, 'movement');
  const easierId = readOptionalString(record['easierId'], 'movement.easierId');
  const harderId = readOptionalString(record['harderId'], 'movement.harderId');
  const movement: Movement = {
    id: readString(record['id'], 'movement.id'),
    name: readString(record['name'], 'movement.name'),
    category: readEnum(record['category'], MOVEMENT_CATEGORIES, 'movement.category'),
    environments: readEnumArray(record['environments'], ENVIRONMENTS, 'movement.environments'),
    requiredEquipment: readEnumArray(record['requiredEquipment'], EQUIPMENT, 'movement.requiredEquipment'),
    demands: readEnumArray(record['demands'], AVOIDANCES, 'movement.demands'),
    minExperience: readEnum(record['minExperience'], EXPERIENCES, 'movement.minExperience'),
    minConfidence: readEnum(record['minConfidence'], CONFIDENCE_LEVELS, 'movement.minConfidence'),
    intensity: readEnum(record['intensity'], INTENSITIES, 'movement.intensity'),
    space: readEnum(record['space'], ['standing', 'clear-floor'] as const, 'movement.space'),
    requiresFloor: record['requiresFloor'] === true,
    cue: readString(record['cue'], 'movement.cue')
  };

  return {
    ...movement,
    ...(easierId === undefined ? {} : { easierId }),
    ...(harderId === undefined ? {} : { harderId })
  };
}

function parseStep(value: unknown): ScheduledStep {
  const record = readRecord(value, 'step');
  const kind = readEnum(record['kind'], STEP_KINDS, 'step.kind');
  const id = readString(record['id'], 'step.id');
  const durationSeconds = readInteger(record['durationSeconds'], 'step.durationSeconds');

  if (durationSeconds <= 0) {
    throw new Error('Step duration must be positive');
  }

  if (kind === 'movement') {
    return { kind, id, movement: parseMovement(record['movement']), durationSeconds };
  }

  return {
    kind,
    id,
    title: readString(record['title'], 'step.title'),
    cue: readString(record['cue'], 'step.cue'),
    durationSeconds
  };
}

function parsePlan(value: unknown): SessionPlan {
  const record = readRecord(value, 'plan');
  const durationMinutes = readInteger(record['durationMinutes'], 'plan.durationMinutes');
  const totalDurationSeconds = readInteger(record['totalDurationSeconds'], 'plan.totalDurationSeconds');
  const fallbackValue = record['fallbackReason'];
  const steps = readArray(record['steps'], 'plan.steps').map(parseStep);
  const scheduledDuration = steps.reduce((total, step) => total + step.durationSeconds, 0);

  if (durationMinutes <= 0 || totalDurationSeconds !== durationMinutes * 60 || scheduledDuration !== totalDurationSeconds) {
    throw new Error('Invalid safe plan duration');
  }

  return {
    id: readString(record['id'], 'plan.id'),
    title: readString(record['title'], 'plan.title'),
    durationMinutes,
    totalDurationSeconds,
    environment: readEnum(record['environment'], ENVIRONMENTS, 'plan.environment'),
    safetyNotice: readString(record['safetyNotice'], 'plan.safetyNotice'),
    fallbackReason: fallbackValue === null ? null : readString(fallbackValue, 'plan.fallbackReason'),
    movements: readArray(record['movements'], 'plan.movements').map(parseMovement),
    steps,
    allowedActions: readEnumArray(record['allowedActions'], SESSION_ACTIONS, 'plan.allowedActions')
  };
}

function parseCodexLink(value: unknown): CodexSessionLink {
  const record = readRecord(value, 'codexLink');
  const eventGeneration = readInteger(record['eventGeneration'], 'codexLink.eventGeneration');
  if (eventGeneration < 0) {
    throw new Error('Invalid Codex event generation');
  }

  return {
    threadId: readNullableString(record['threadId'], 'codexLink.threadId'),
    turnId: readNullableString(record['turnId'], 'codexLink.turnId'),
    lifecycle: readEnum(record['lifecycle'], CODEX_LIFECYCLES, 'codexLink.lifecycle'),
    eventGeneration,
    updatedAt: readString(record['updatedAt'], 'codexLink.updatedAt')
  };
}

function parseSession(value: unknown): WorkoutSession {
  const record = readRecord(value, 'session');
  const plan = parsePlan(record['plan']);
  const currentStepIndex = readInteger(record['currentStepIndex'], 'session.currentStepIndex');

  if (currentStepIndex < 0 || currentStepIndex > plan.steps.length) {
    throw new Error('Invalid current step index');
  }

  return {
    id: readString(record['id'], 'session.id'),
    mode: readEnum(record['mode'], SESSION_MODES, 'session.mode'),
    status: readEnum(record['status'], SESSION_STATUSES, 'session.status'),
    plan,
    completedMovementIds: readStringArray(record['completedMovementIds'], 'session.completedMovementIds'),
    skippedMovementIds: readStringArray(record['skippedMovementIds'], 'session.skippedMovementIds'),
    currentStepIndex,
    codexLink: parseCodexLink(record['codexLink']),
    createdAt: readString(record['createdAt'], 'session.createdAt'),
    updatedAt: readString(record['updatedAt'], 'session.updatedAt')
  };
}

function parseExport(payload: unknown): LocalExport {
  const record = readRecord(payload, 'export');
  if (record['version'] !== 1) {
    throw new Error('Unsupported export version');
  }

  const profileValue = record['profile'];
  const sessions = readArray(record['sessions'], 'export.sessions').map(parseSession);

  return {
    version: 1,
    profile: profileValue === null ? null : parseProfile(profileValue),
    sessions
  };
}

function serialize(value: unknown, context: string): string {
  const serialized = JSON.stringify(value);
  if (typeof serialized !== 'string') {
    throw new Error('Unable to serialize ' + context);
  }

  return serialized;
}

function readPersistedJson(row: Record<string, unknown>, column: string, context: string): Record<string, unknown> {
  return parseJsonRecord(readString(row[column], context + '.' + column), context);
}

function defaultCodexLink(mode: SessionMode, timestamp: string): CodexSessionLink {
  return {
    threadId: null,
    turnId: null,
    lifecycle: mode === 'codex' ? 'disconnected' : 'manual',
    eventGeneration: 0,
    updatedAt: timestamp
  };
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

function pairingTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toPhoneStep(step: ScheduledStep): PhonePlanStepDto {
  if (step.kind === 'movement') {
    return {
      id: step.id,
      kind: step.kind,
      title: step.movement.name,
      cue: step.movement.cue,
      durationSeconds: step.durationSeconds
    };
  }

  return {
    id: step.id,
    kind: step.kind,
    title: step.title,
    cue: step.cue,
    durationSeconds: step.durationSeconds
  };
}

function toPhoneSession(session: WorkoutSession): PhoneSessionDto {
  return {
    id: session.id,
    status: session.status,
    title: session.plan.title,
    totalDurationSeconds: session.plan.totalDurationSeconds,
    currentStepIndex: session.currentStepIndex,
    steps: session.plan.steps.map(toPhoneStep),
    completedMovementIds: session.completedMovementIds,
    skippedMovementIds: session.skippedMovementIds,
    codexLifecycle: session.codexLink.lifecycle,
    allowedActions: session.plan.allowedActions,
    safetyNotice: session.plan.safetyNotice
  };
}

interface MovementTarget {
  step: MovementPlanStep;
  index: number;
}

function findMovementTarget(session: WorkoutSession, movementId: string | undefined): MovementTarget {
  const indexes = [
    ...Array.from({ length: session.plan.steps.length - session.currentStepIndex }, (_, offset) => session.currentStepIndex + offset),
    ...Array.from({ length: session.currentStepIndex }, (_, index) => index)
  ];

  for (const index of indexes) {
    const step = session.plan.steps[index];
    if (step !== undefined && step.kind === 'movement' && (movementId === undefined || step.movement.id === movementId)) {
      return { step, index };
    }
  }

  throw new Error('No matching movement is available for this action');
}

function replaceMovement(session: WorkoutSession, target: MovementTarget, replacement: Movement): WorkoutSession {
  const steps = session.plan.steps.map((step) => {
    if (step.kind === 'movement' && step.id === target.step.id) {
      return { ...step, movement: replacement };
    }

    return step;
  });
  const movements = steps
    .filter((step): step is MovementPlanStep => step.kind === 'movement')
    .map((step) => step.movement);

  return {
    ...session,
    plan: { ...session.plan, steps, movements }
  };
}

function isSaferReplacement(source: Movement, replacement: Movement, environment: Environment): boolean {
  return (
    replacement.environments.includes(environment) &&
    replacement.requiredEquipment.every((item) => source.requiredEquipment.includes(item)) &&
    replacement.demands.every((demand) => source.demands.includes(demand))
  );
}

export function createSessionService(databasePath: string, options: SessionServiceOptions = {}): SessionService {
  const database = createDatabase(databasePath);
  const now = options.now ?? (() => new Date());
  const idFactory = options.idFactory ?? randomUUID;
  const pairingTtlMs = options.pairingTtlMs ?? 90 * 60 * 1000;

  function timestamp(): string {
    return now().toISOString();
  }

  function requireAuthorizedPhoneSession(sessionId: string, token: string): WorkoutSession {
    const row = database
      .prepare('SELECT expires_at FROM pairings WHERE token_hash = ? AND session_id = ?')
      .get(pairingTokenHash(token), sessionId);

    if (row === undefined) {
      throw new Error('Invalid or expired pairing');
    }

    const expiresAt = Date.parse(readString(row['expires_at'], 'pairings.expires_at'));
    if (!Number.isFinite(expiresAt) || expiresAt <= now().getTime()) {
      database.prepare('DELETE FROM pairings WHERE token_hash = ?').run(pairingTokenHash(token));
      throw new Error('Invalid or expired pairing');
    }

    const session = readSession(sessionId);
    if (session === null) {
      throw new Error('Invalid or expired pairing');
    }

    return session;
  }

  function persistSession(session: WorkoutSession): WorkoutSession {
    database
      .prepare(`
        INSERT INTO sessions (
          id, session_json, status, thread_id, turn_id, lifecycle,
          event_generation, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          session_json = excluded.session_json,
          status = excluded.status,
          thread_id = excluded.thread_id,
          turn_id = excluded.turn_id,
          lifecycle = excluded.lifecycle,
          event_generation = excluded.event_generation,
          updated_at = excluded.updated_at
      `)
      .run(
        session.id,
        serialize(session, 'session'),
        session.status,
        session.codexLink.threadId,
        session.codexLink.turnId,
        session.codexLink.lifecycle,
        session.codexLink.eventGeneration,
        session.createdAt,
        session.updatedAt
      );

    return session;
  }

  function readSession(sessionId: string): WorkoutSession | null {
    const row = database.prepare('SELECT session_json FROM sessions WHERE id = ?').get(sessionId);
    if (row === undefined) {
      return null;
    }

    return parseSession(readPersistedJson(row, 'session_json', 'sessions'));
  }

  function listSessions(): WorkoutSession[] {
    return database
      .prepare('SELECT session_json FROM sessions ORDER BY created_at ASC')
      .all()
      .map((row) => parseSession(readPersistedJson(row, 'session_json', 'sessions')));
  }

  function saveChanged(session: WorkoutSession): WorkoutSession {
    return persistSession({ ...session, updatedAt: timestamp() });
  }

  return {
    close(): void {
      database.close();
    },

    saveProfile(profile: Profile): Profile {
      database
        .prepare(`
          INSERT INTO profile (id, profile_json) VALUES (1, ?)
          ON CONFLICT(id) DO UPDATE SET profile_json = excluded.profile_json
        `)
        .run(serialize(profile, 'profile'));
      return profile;
    },

    getProfile(): Profile | null {
      const row = database.prepare('SELECT profile_json FROM profile WHERE id = 1').get();
      if (row === undefined) {
        return null;
      }

      return parseProfile(readPersistedJson(row, 'profile_json', 'profile'));
    },

    createSession(input: CreateSessionInput): WorkoutSession {
      const createdAt = timestamp();
      const session: WorkoutSession = {
        id: idFactory(),
        mode: input.mode,
        status: 'ready',
        plan: input.plan,
        completedMovementIds: [],
        skippedMovementIds: [],
        currentStepIndex: 0,
        codexLink: input.codexLink ?? defaultCodexLink(input.mode, createdAt),
        createdAt,
        updatedAt: createdAt
      };

      return persistSession(session);
    },

    getSession(sessionId: string): WorkoutSession | null {
      return readSession(sessionId);
    },

    createPhonePairing(sessionId: string): PhonePairing {
      const session = readSession(sessionId);
      if (session === null) {
        throw new Error('Session not found');
      }

      const token = randomBytes(32).toString('base64url');
      const createdAt = timestamp();
      const expiresAt = new Date(now().getTime() + pairingTtlMs).toISOString();
      database
        .prepare('INSERT INTO pairings (token_hash, session_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
        .run(pairingTokenHash(token), session.id, expiresAt, createdAt);

      return { sessionId: session.id, token, expiresAt };
    },

    getPhoneSession(sessionId: string, token: string): PhoneSessionDto {
      return toPhoneSession(requireAuthorizedPhoneSession(sessionId, token));
    },

    applyPhoneAction(sessionId: string, token: string, request: SessionActionRequest): PhoneSessionDto {
      const session = requireAuthorizedPhoneSession(sessionId, token);
      if (!session.plan.allowedActions.includes(request.action)) {
        throw new Error('This action is not available on the phone');
      }

      return toPhoneSession(this.applyAction(sessionId, request));
    },

    applyAction(sessionId: string, request: SessionActionRequest): WorkoutSession {
      const session = readSession(sessionId);
      if (session === null) {
        throw new Error('Session not found');
      }

      if (session.status === 'completed' || session.status === 'cancelled') {
        throw new Error('This session can no longer be changed');
      }

      if (request.action === 'start') {
        if (session.status !== 'ready' && session.status !== 'paused') {
          throw new Error('Session cannot be started');
        }

        return saveChanged({ ...session, status: 'active' });
      }

      if (request.action === 'pause') {
        if (session.status !== 'active') {
          throw new Error('Only an active session can pause');
        }

        return saveChanged({ ...session, status: 'paused' });
      }

      if (request.action === 'finish') {
        return saveChanged({
          ...session,
          status: 'completed',
          completedMovementIds: uniqueIds(session.plan.movements.map((movement) => movement.id)),
          currentStepIndex: session.plan.steps.length
        });
      }

      if (request.action === 'stop') {
        return saveChanged({ ...session, status: 'cancelled' });
      }

      const target = findMovementTarget(session, request.movementId);

      if (request.action === 'skip') {
        return saveChanged({
          ...session,
          skippedMovementIds: uniqueIds([...session.skippedMovementIds, target.step.movement.id]),
          currentStepIndex: Math.min(session.plan.steps.length, target.index + 1)
        });
      }

      if (request.action === 'easier') {
        const easierId = target.step.movement.easierId;
        const replacement = easierId === undefined
          ? undefined
          : MOVEMENT_CATALOG.find((movement) => movement.id === easierId);

        if (replacement === undefined || !isSaferReplacement(target.step.movement, replacement, session.plan.environment)) {
          throw new Error('No safer compatible variation is available');
        }

        return saveChanged(replaceMovement(session, target, replacement));
      }

      if (request.action === 'swap') {
        const replacement = session.plan.movements.find(
          (movement) => movement.id !== target.step.movement.id && movement.category === target.step.movement.category
        ) ?? session.plan.movements.find((movement) => movement.id !== target.step.movement.id);

        if (replacement === undefined) {
          throw new Error('No compatible swap is available');
        }

        return saveChanged(replaceMovement(session, target, replacement));
      }

      const unsupportedAction: never = request.action;
      throw new Error('Unsupported action ' + unsupportedAction);
    },

    updateCodexLink(sessionId: string, link: CodexSessionLink): WorkoutSession {
      const session = readSession(sessionId);
      if (session === null) {
        throw new Error('Session not found');
      }

      if (link.eventGeneration < session.codexLink.eventGeneration) {
        return session;
      }

      return saveChanged({ ...session, codexLink: link });
    },

    getMomentum(): Momentum {
      const completedSessions = listSessions().filter((session) => session.status === 'completed');
      const minutesMoved = completedSessions.reduce((total, session) => total + session.plan.durationMinutes, 0);
      const categories = new Set(
        completedSessions.flatMap((session) => session.plan.movements.map((movement) => movement.category))
      );
      const badges: string[] = [];

      if (completedSessions.length >= 1) {
        badges.push('first-session');
      }
      if (minutesMoved >= 30) {
        badges.push('steady-mover');
      }
      if (categories.size >= 3) {
        badges.push('variety-builder');
      }

      return {
        completedSessions: completedSessions.length,
        minutesMoved,
        varietyCount: categories.size,
        badges
      };
    },

    exportData(): LocalExport {
      return {
        version: 1,
        profile: this.getProfile(),
        sessions: listSessions()
      };
    },

    importData(payload: unknown): void {
      const imported = parseExport(payload);

      inTransaction(database, () => {
        database.exec('DELETE FROM pairings; DELETE FROM sessions; DELETE FROM profile;');

        if (imported.profile !== null) {
          database.prepare('INSERT INTO profile (id, profile_json) VALUES (1, ?)').run(serialize(imported.profile, 'profile'));
        }

        for (const session of imported.sessions) {
          persistSession(session);
        }
      });
    }
  };
}
