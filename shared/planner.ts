import { MOVEMENT_CATALOG, SAFE_FALLBACK_IDS } from './catalog';
import {
  assertDurationMinutes,
  type Confidence,
  type Experience,
  type Intensity,
  type Movement,
  type MovementCategory,
  type MovementPlanStep,
  type PlanInput,
  type ScheduledStep,
  type SessionPlan
} from './contracts';

const EXPERIENCE_RANK: Record<Experience, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2
};

const CONFIDENCE_RANK: Record<Confidence, number> = {
  new: 0,
  comfortable: 1,
  confident: 2
};

const INTENSITY_RANK: Record<Intensity, number> = {
  gentle: 0,
  steady: 1,
  challenging: 2
};

const BALANCED_CATEGORIES: readonly MovementCategory[] = [
  'mobility',
  'squat',
  'push',
  'hinge',
  'core',
  'circulation',
  'pull'
];

const SAFETY_NOTICE = 'Stop if movement hurts or makes you feel unwell. Choose an easier variation or skip it.';

function supportsInput(movement: Movement, input: PlanInput): boolean {
  return (
    movement.environments.includes(input.environment) &&
    movement.requiredEquipment.every((equipment) => input.equipment.includes(equipment)) &&
    (!movement.requiresFloor || input.equipment.includes('clear-floor')) &&
    movement.demands.every((demand) => !input.avoidances.includes(demand)) &&
    EXPERIENCE_RANK[movement.minExperience] <= EXPERIENCE_RANK[input.experience] &&
    CONFIDENCE_RANK[movement.minConfidence] <= CONFIDENCE_RANK[input.confidence] &&
    INTENSITY_RANK[movement.intensity] <= INTENSITY_RANK[input.intensity]
  );
}

export function compatibleMovements(input: PlanInput): Movement[] {
  assertDurationMinutes(input.durationMinutes);
  const recentIds = new Set(input.recentMovementIds);

  return [...MOVEMENT_CATALOG]
    .filter((movement) => supportsInput(movement, input))
    .sort((left, right) => Number(recentIds.has(left.id)) - Number(recentIds.has(right.id)));
}

function fallbackMovements(input: PlanInput): Movement[] {
  return SAFE_FALLBACK_IDS.flatMap((id) => {
    const movement = MOVEMENT_CATALOG.find((candidate) => candidate.id === id);
    if (movement === undefined || !supportsInput(movement, { ...input, equipment: ['none'] })) {
      return [];
    }

    return [movement];
  });
}

function planCandidates(input: PlanInput): { movements: Movement[]; fallbackReason: string | null } {
  const compatible = compatibleMovements(input);
  if (compatible.length > 0) {
    return { movements: compatible, fallbackReason: null };
  }

  const fallback = fallbackMovements(input);
  if (fallback.length === 0) {
    throw new Error('No safe movement is available for this session');
  }

  return {
    movements: fallback,
    fallbackReason: 'Your selection had no compatible catalog movements, so Taskercise prepared a standing no-equipment reset.'
  };
}

function fillToLength(selected: Movement[], pool: readonly Movement[], count: number): Movement[] {
  if (pool.length === 0) {
    throw new Error('Cannot schedule an empty movement pool');
  }

  let index = 0;
  while (selected.length < count) {
    const candidate = pool[index % pool.length];
    if (candidate === undefined) {
      throw new Error('Movement pool indexing failed');
    }

    selected.push(candidate);
    index += 1;
  }

  return selected;
}

function selectVaried(pool: readonly Movement[], count: number): Movement[] {
  const selected: Movement[] = [];
  const usedCategories = new Set<MovementCategory>();

  for (const movement of pool) {
    if (!usedCategories.has(movement.category)) {
      selected.push(movement);
      usedCategories.add(movement.category);
    }

    if (selected.length === count) {
      return selected;
    }
  }

  for (const movement of pool) {
    if (!selected.some((selectedMovement) => selectedMovement.id === movement.id)) {
      selected.push(movement);
    }

    if (selected.length === count) {
      return selected;
    }
  }

  return fillToLength(selected, pool, count);
}

function selectBalanced(pool: readonly Movement[], count: number): Movement[] {
  const selected: Movement[] = [];

  for (const category of BALANCED_CATEGORIES) {
    const movement = pool.find((candidate) => candidate.category === category);
    if (movement !== undefined) {
      selected.push(movement);
    }

    if (selected.length === count) {
      return selected;
    }
  }

  return fillToLength(selected, pool, count);
}

function allocateSeconds(totalSeconds: number, blockCount: number): number[] {
  const secondsPerBlock = Math.floor(totalSeconds / blockCount);
  const remainder = totalSeconds % blockCount;

  return Array.from({ length: blockCount }, (_, index) => secondsPerBlock + (index < remainder ? 1 : 0));
}

function movementStep(movement: Movement, durationSeconds: number, index: number): MovementPlanStep {
  return {
    kind: 'movement',
    id: 'movement-' + (index + 1) + '-' + movement.id,
    movement,
    durationSeconds
  };
}

function shortPlanSteps(movements: Movement[], totalSeconds: number): ScheduledStep[] {
  const durations = allocateSeconds(totalSeconds, movements.length);

  return movements.map((movement, index) => {
    const durationSeconds = durations[index];
    if (durationSeconds === undefined) {
      throw new Error('Missing scheduled duration');
    }

    return movementStep(movement, durationSeconds, index);
  });
}

function workoutPlanSteps(movements: Movement[], totalSeconds: number): ScheduledStep[] {
  const warmupSeconds = totalSeconds >= 1_800 ? 180 : 120;
  const cooldownSeconds = warmupSeconds;
  const restCount = Math.floor((movements.length - 1) / 2);
  const restSeconds = 30;
  const movementSeconds = totalSeconds - warmupSeconds - cooldownSeconds - restCount * restSeconds;

  if (movementSeconds < movements.length * 60) {
    throw new Error('Requested duration cannot safely schedule this workout');
  }

  const durations = allocateSeconds(movementSeconds, movements.length);
  const steps: ScheduledStep[] = [
    {
      kind: 'warmup',
      id: 'warmup',
      title: 'Easy warm-up',
      cue: 'Move gently, breathe normally, and use a comfortable range.',
      durationSeconds: warmupSeconds
    }
  ];

  for (const [index, movement] of movements.entries()) {
    const durationSeconds = durations[index];
    if (durationSeconds === undefined) {
      throw new Error('Missing scheduled duration');
    }

    steps.push(movementStep(movement, durationSeconds, index));

    if (index % 2 === 1 && index < movements.length - 1) {
      steps.push({
        kind: 'rest',
        id: 'rest-' + (index + 1),
        title: 'Easy rest',
        cue: 'Pause, sip water if useful, and choose an easier option if needed.',
        durationSeconds: restSeconds
      });
    }
  }

  steps.push({
    kind: 'cooldown',
    id: 'cooldown',
    title: 'Easy cooldown',
    cue: 'Slow down, let your breathing settle, and finish feeling steady.',
    durationSeconds: cooldownSeconds
  });

  return steps;
}

function titleFor(input: PlanInput): string {
  if (input.durationMinutes <= 3) {
    return 'Your ' + input.durationMinutes + '-minute reset';
  }

  if (input.durationMinutes <= 12) {
    return 'Your ' + input.durationMinutes + '-minute session';
  }

  return 'Your ' + input.durationMinutes + '-minute focus workout';
}

export function createPlan(input: PlanInput): SessionPlan {
  assertDurationMinutes(input.durationMinutes);
  const candidatePlan = planCandidates(input);
  const totalDurationSeconds = input.durationMinutes * 60;
  const movementCount = input.durationMinutes <= 3 ? input.durationMinutes : input.durationMinutes <= 12 ? 3 : input.durationMinutes <= 20 ? 5 : input.durationMinutes <= 30 ? 6 : 8;
  const movements = input.durationMinutes >= 15
    ? selectBalanced(candidatePlan.movements, movementCount)
    : selectVaried(candidatePlan.movements, movementCount);
  const steps = input.durationMinutes >= 15
    ? workoutPlanSteps(movements, totalDurationSeconds)
    : shortPlanSteps(movements, totalDurationSeconds);

  const scheduledSeconds = steps.reduce((total, step) => total + step.durationSeconds, 0);
  if (scheduledSeconds !== totalDurationSeconds) {
    throw new Error('Planned duration does not match the requested duration');
  }

  return {
    id: 'plan-' + input.durationMinutes + '-' + input.environment + '-' + movements.map((movement) => movement.id).join('-'),
    title: titleFor(input),
    durationMinutes: input.durationMinutes,
    totalDurationSeconds,
    environment: input.environment,
    safetyNotice: SAFETY_NOTICE,
    fallbackReason: candidatePlan.fallbackReason,
    movements,
    steps,
    allowedActions: ['start', 'pause', 'easier', 'swap', 'skip', 'finish', 'stop']
  };
}
