// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createPlan } from '../../shared/planner';
import { createSessionService } from '../session-service';
import { AppServerCodexAdapter, FakeCodexAdapter, ManualCodexAdapter } from './adapter';

describe('Taskercise Codex adapters', () => {
  it('keeps a managed lifecycle link isolated from stale events', async () => {
    const adapter = new FakeCodexAdapter();
    const updates: string[] = [];
    const unsubscribe = adapter.subscribe((link) => updates.push(link.lifecycle));
    const link = await adapter.start({ prompt: 'Move while this local task runs', cwd: process.cwd() });

    adapter.emit({ method: 'turn/completed', threadId: 'other-thread', turnId: 'other-turn' });
    expect(adapter.lifecycle()).toBe('working');

    adapter.emit({ method: 'turn/completed', threadId: link.threadId, turnId: link.turnId });
    expect(adapter.lifecycle()).toBe('complete');
    expect(updates).toEqual(['working', 'complete']);

    unsubscribe();
    await adapter.close();
  });

  it('uses manual lifecycle state when Codex is unavailable', async () => {
    const adapter = new ManualCodexAdapter();
    const link = await adapter.start({ prompt: 'Ignored by manual mode', cwd: process.cwd() });

    expect(link.lifecycle).toBe('manual');
    expect(adapter.lifecycle()).toBe('manual');
    await adapter.close();
  });

  it('falls back to disconnected state when the executable is absent without blocking manual sessions', async () => {
    const adapter = new AppServerCodexAdapter({
      spawnProcess: () => {
        throw new Error('missing executable');
      }
    });
    const link = await adapter.start({ prompt: 'Local task', cwd: process.cwd() });
    const service = createSessionService(':memory:');
    const plan = createPlan({
      durationMinutes: 1,
      environment: 'desk',
      equipment: ['none'],
      experience: 'beginner',
      confidence: 'new',
      intensity: 'gentle',
      avoidances: [],
      recentMovementIds: []
    });

    const session = service.createSession({ mode: 'manual', plan });

    expect(link.lifecycle).toBe('disconnected');
    expect(session.mode).toBe('manual');
    service.close();
  });
});
