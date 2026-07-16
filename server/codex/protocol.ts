import { isRecord, type JsonRecord } from '../../shared/contracts';

export interface AppServerMessage {
  id: number | null;
  method: string | null;
  threadId: string | null;
  turnId: string | null;
  errorMessage: string | null;
}

export interface AppServerRequest {
  id?: number;
  method: string;
  params: JsonRecord;
}

function nestedRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function identifierFrom(record: Record<string, unknown>, directKey: string, nestedKey: string): string | null {
  const direct = record[directKey];
  if (typeof direct === 'string') {
    return direct;
  }

  const nested = nestedRecord(record[nestedKey]);
  const identifier = nested?.['id'];
  return typeof identifier === 'string' ? identifier : null;
}

function identifierFromMessage(record: Record<string, unknown>, directKey: string, nestedKey: string): string | null {
  const containers: Array<Record<string, unknown> | null> = [
    record,
    nestedRecord(record['params']),
    nestedRecord(record['result'])
  ];

  for (const container of containers) {
    if (container === null) {
      continue;
    }

    const identifier = identifierFrom(container, directKey, nestedKey);
    if (identifier !== null) {
      return identifier;
    }
  }

  return null;
}

export function parseAppServerMessage(line: string): AppServerMessage | null {
  let value: unknown;

  try {
    value = JSON.parse(line) as unknown;
  } catch {
    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  const error = nestedRecord(value['error']);
  const idValue = value['id'];

  return {
    id: typeof idValue === 'number' && Number.isInteger(idValue) ? idValue : null,
    method: typeof value['method'] === 'string' ? value['method'] : null,
    threadId: identifierFromMessage(value, 'threadId', 'thread'),
    turnId: identifierFromMessage(value, 'turnId', 'turn'),
    errorMessage: typeof error?.['message'] === 'string' ? error['message'] : null
  };
}

export function toJsonLine(request: AppServerRequest): string {
  const serialized = JSON.stringify(request);
  if (typeof serialized !== 'string') {
    throw new Error('Unable to serialize App Server request');
  }

  return serialized + '\n';
}
