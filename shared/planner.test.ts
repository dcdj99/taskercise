import { describe, expect, it } from 'vitest';
import type { MovementPlanStep, PlanInput } from './contracts';
import { createPlan } from './planner';

const deskReset: PlanInput = {
  durationMinutes: 5,
  environment: 'desk',
  equipment: ['none'],
  experience: 'beginner',
  confidence: 'new',
  intensity: 'gentle',
  avoidances: ['floor', 'wrist'],
  recentMovementIds: []
};

function movementSteps(input: PlanInput): MovementPlanStep[] {
  return createPlan(input).steps.filter(
    (step): step is MovementPlanStep => step.kind === 'movement'
  );
}

describe('createPlan', () => {
  it('creates a deterministic compatible five-minute desk reset', () => {
    const first = createPlan(deskReset);
    const second = createPlan(deskReset);
    const movements = movementSteps(deskReset);

    expect(first).toEqual(second);
    expect(first.totalDurationSeconds).toBe(300);
    expect(first.safetyNotice).toContain('Stop');
    expect(movements).toHaveLength(3);
    expect(
      movements.every(
        (step) =>
          !step.movement.demands.includes('floor') &&
          !step.movement.demands.includes('wrist')
      )
    ).toBe(true);
  });

  it('schedules a complete workout with a safe exact duration total', () => {
    const plan = createPlan({
      durationMinutes: 15,
      environment: 'home',
      equipment: ['none', 'clear-floor', 'stable-chair'],
      experience: 'beginner',
      confidence: 'new',
      intensity: 'steady',
      avoidances: [],
      recentMovementIds: []
    });

    expect(plan.totalDurationSeconds).toBe(900);
    expect(plan.steps.some((step) => step.kind === 'warmup')).toBe(true);
    expect(plan.steps.some((step) => step.kind === 'rest')).toBe(true);
    expect(plan.steps.some((step) => step.kind === 'cooldown')).toBe(true);
    expect(plan.steps.reduce((total, step) => total + step.durationSeconds, 0)).toBe(900);
  });
});
