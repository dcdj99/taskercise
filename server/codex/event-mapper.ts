import type { CodexLifecycle } from '../../shared/contracts';
import type { AppServerMessage } from './protocol';

export function mapAppServerMessage(message: AppServerMessage): CodexLifecycle | null {
  if (message.errorMessage !== null) {
    return 'error';
  }

  if (message.method === null) {
    return null;
  }

  const method = message.method.toLowerCase();

  if (method.includes('approval') || method.includes('elicitation') || method.includes('requestpermission')) {
    return 'needs-attention';
  }

  if (method === 'turn/started' || method === 'item/started' || method === 'item/completed') {
    return 'working';
  }

  if (method === 'turn/completed') {
    return 'complete';
  }

  if (method === 'turn/interrupted' || method === 'turn/cancelled') {
    return 'disconnected';
  }

  return null;
}
