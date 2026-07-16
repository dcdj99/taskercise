// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createPlan } from '../shared/planner';
import type { Profile } from '../shared/contracts';
import { createSessionService, type SessionService } from './session-service';

const profile: Profile = {
  experience: 'beginner',
  confidence: 'comfortable',
  environments: {
    desk: ['none'],
    home: ['none', 'clear-floor', 'stable-chair', 'wall'],
    gym: ['none']
  },
  intensity: 'steady',
  avoidances: [],
  reducedMotion: false
};

let service: SessionService | undefined;

afterEach(() => {
  service?.close();
  service = undefined;
});

describe('createSessionService', () => {
  it('persists a completed session, momentum, and a validated local export', () => {
    service = createSessionService(':memory:');
    service.saveProfile(profile);
    const plan = createPlan({
      durationMinutes: 5,
      environment: 'desk',
      equipment: ['none'],
      experience: 'beginner',
      confidence: 'comfortable',
      intensity: 'steady',
      avoidances: [],
      recentMovementIds: []
    });
    const session = service.createSession({ mode: 'manual', plan });
    const completed = service.applyAction(session.id, { action: 'finish' });

    expect(completed.status).toBe('completed');
    expect(service.getMomentum()).toMatchObject({
      completedSessions: 1,
      minutesMoved: plan.durationMinutes
    });
    expect(service.exportData()).toMatchObject({ version: 1, profile });

    expect(() => service?.importData({ version: 99 })).toThrow('Unsupported export version');
    expect(service.getProfile()).toEqual(profile);
  });

  it('applies an easier compatible movement and a non-punitive stop', () => {
    service = createSessionService(':memory:');
    const plan = createPlan({
      durationMinutes: 15,
      environment: 'home',
      equipment: ['none', 'clear-floor', 'stable-chair', 'wall'],
      experience: 'beginner',
      confidence: 'comfortable',
      intensity: 'steady',
      avoidances: [],
      recentMovementIds: []
    });
    const session = service.createSession({ mode: 'manual', plan });
    const easier = service.applyAction(session.id, {
      action: 'easier',
      movementId: 'dead-bug'
    });
    const stopped = service.applyAction(easier.id, { action: 'stop' });

    expect(easier.plan.movements.some((movement) => movement.id === 'glute-bridge')).toBe(true);
    expect(stopped.status).toBe('cancelled');
    expect(service.getMomentum().completedSessions).toBe(0);
  });
});
