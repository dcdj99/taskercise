export const ENVIRONMENTS = ['desk', 'home', 'gym'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const EQUIPMENT = [
  'none',
  'clear-floor',
  'stable-chair',
  'wall',
  'resistance-band',
  'bench',
  'pull-up-bar',
  'basic-gym'
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const EXPERIENCES = ['beginner', 'intermediate', 'advanced'] as const;
export type Experience = (typeof EXPERIENCES)[number];

export const CONFIDENCE_LEVELS = ['new', 'comfortable', 'confident'] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

export const INTENSITIES = ['gentle', 'steady', 'challenging'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const AVOIDANCES = ['impact', 'floor', 'wrist', 'shoulder', 'knee'] as const;
export type Avoidance = (typeof AVOIDANCES)[number];
export type Demand = Avoidance;

export const MOVEMENT_CATEGORIES = [
  'circulation',
  'mobility',
  'squat',
  'push',
  'hinge',
  'core',
  'pull'
] as const;
export type MovementCategory = (typeof MOVEMENT_CATEGORIES)[number];

export const SESSION_MODES = ['manual', 'codex'] as const;
export type SessionMode = (typeof SESSION_MODES)[number];

export const SESSION_STATUSES = ['ready', 'active', 'paused', 'completed', 'cancelled'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const CODEX_LIFECYCLES = [
  'manual',
  'disconnected',
  'working',
  'needs-attention',
  'complete',
  'error'
] as const;
export type CodexLifecycle = (typeof CODEX_LIFECYCLES)[number];

export const SESSION_ACTIONS = ['start', 'pause', 'easier', 'swap', 'skip', 'finish', 'stop'] as const;
export type SessionAction = (typeof SESSION_ACTIONS)[number];

export interface Profile {
  experience: Experience;
  confidence: Confidence;
  environments: Record<Environment, Equipment[]>;
  intensity: Intensity;
  avoidances: Avoidance[];
  reducedMotion: boolean;
}

export interface PlanInput {
  durationMinutes: number;
  environment: Environment;
  equipment: Equipment[];
  experience: Experience;
  confidence: Confidence;
  intensity: Intensity;
  avoidances: Avoidance[];
  recentMovementIds: string[];
}

export interface Movement {
  id: string;
  name: string;
  category: MovementCategory;
  environments: readonly Environment[];
  requiredEquipment: readonly Equipment[];
  demands: readonly Demand[];
  minExperience: Experience;
  minConfidence: Confidence;
  intensity: Intensity;
  space: 'standing' | 'clear-floor';
  requiresFloor: boolean;
  cue: string;
  easierId?: string;
  harderId?: string;
}

export interface WarmupPlanStep {
  kind: 'warmup';
  id: string;
  title: string;
  cue: string;
  durationSeconds: number;
}

export interface MovementPlanStep {
  kind: 'movement';
  id: string;
  movement: Movement;
  durationSeconds: number;
}

export interface RestPlanStep {
  kind: 'rest';
  id: string;
  title: string;
  cue: string;
  durationSeconds: number;
}

export interface CooldownPlanStep {
  kind: 'cooldown';
  id: string;
  title: string;
  cue: string;
  durationSeconds: number;
}

export type ScheduledStep =
  | WarmupPlanStep
  | MovementPlanStep
  | RestPlanStep
  | CooldownPlanStep;

export interface SessionPlan {
  id: string;
  title: string;
  durationMinutes: number;
  totalDurationSeconds: number;
  environment: Environment;
  safetyNotice: string;
  fallbackReason: string | null;
  movements: Movement[];
  steps: ScheduledStep[];
  allowedActions: SessionAction[];
}

export interface CodexSessionLink {
  threadId: string | null;
  turnId: string | null;
  lifecycle: CodexLifecycle;
  eventGeneration: number;
  updatedAt: string;
}

export interface WorkoutSession {
  id: string;
  mode: SessionMode;
  status: SessionStatus;
  plan: SessionPlan;
  completedMovementIds: string[];
  skippedMovementIds: string[];
  currentStepIndex: number;
  codexLink: CodexSessionLink;
  createdAt: string;
  updatedAt: string;
}

export interface SessionActionRequest {
  action: SessionAction;
  movementId?: string;
}

export interface PhonePlanStepDto {
  id: string;
  kind: ScheduledStep['kind'];
  title: string;
  cue: string;
  durationSeconds: number;
}

export interface PhoneSessionDto {
  id: string;
  status: SessionStatus;
  title: string;
  totalDurationSeconds: number;
  currentStepIndex: number;
  steps: PhonePlanStepDto[];
  completedMovementIds: string[];
  skippedMovementIds: string[];
  codexLifecycle: CodexLifecycle;
  allowedActions: SessionAction[];
  safetyNotice: string;
}

export interface PairingResponse {
  sessionId: string;
  expiresAt: string;
  phoneUrl: string;
}

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | JsonRecord;
export interface JsonRecord {
  [key: string]: JsonValue;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return true;
  }

  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }

  if (isRecord(value)) {
    return Object.values(value).every(isJsonValue);
  }

  return false;
}

export function parseJsonRecord(serialized: string, context: string): JsonRecord {
  let parsed: unknown;

  try {
    parsed = JSON.parse(serialized) as unknown;
  } catch {
    throw new Error('Invalid JSON in ' + context);
  }

  if (!isRecord(parsed) || !isJsonValue(parsed)) {
    throw new Error('Expected a JSON object in ' + context);
  }

  return parsed;
}

export function isDurationMinutes(value: number): boolean {
  return Number.isInteger(value) && ((value >= 1 && value <= 3) || (value >= 5 && value <= 12) || (value >= 15 && value <= 45));
}

export function assertDurationMinutes(value: number): void {
  if (!isDurationMinutes(value)) {
    throw new Error('Duration must be 1-3, 5-12, or 15-45 minutes');
  }
}
