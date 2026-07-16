// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mapAppServerMessage } from './event-mapper';

describe('mapAppServerMessage', () => {
  it('maps neutral lifecycle states without exposing raw protocol data', () => {
    expect(mapAppServerMessage({ id: null, method: 'turn/started', threadId: 'thread-a', turnId: 'turn-a', errorMessage: null })).toBe('working');
    expect(mapAppServerMessage({ id: null, method: 'item/started', threadId: 'thread-a', turnId: 'turn-a', errorMessage: null })).toBe('working');
    expect(mapAppServerMessage({ id: null, method: 'turn/completed', threadId: 'thread-a', turnId: 'turn-a', errorMessage: null })).toBe('complete');
    expect(mapAppServerMessage({ id: null, method: 'mcpServer/elicitation/request', threadId: 'thread-a', turnId: 'turn-a', errorMessage: null })).toBe('needs-attention');
    expect(mapAppServerMessage({ id: null, method: 'turn/unknown', threadId: 'thread-a', turnId: 'turn-a', errorMessage: null })).toBeNull();
  });
});
