import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import type { CodexLifecycle, CodexSessionLink, JsonRecord } from '../../shared/contracts';
import { mapAppServerMessage } from './event-mapper';
import { parseAppServerMessage, toJsonLine, type AppServerMessage, type AppServerRequest } from './protocol';

export interface CodexStartInput {
  prompt: string;
  cwd: string;
  threadId?: string;
}

export type CodexLinkListener = (link: CodexSessionLink) => void;

export interface CodexAdapter {
  start(input: CodexStartInput): Promise<CodexSessionLink>;
  lifecycle(): CodexLifecycle;
  subscribe(listener: CodexLinkListener): () => void;
  close(): Promise<void>;
}

export interface ScriptedCodexEvent {
  method: string;
  threadId: string | null;
  turnId: string | null;
}

export type AppServerSpawner = (command: string, args: string[], options: SpawnOptions) => ChildProcess;

export interface AppServerCodexAdapterOptions {
  command?: string;
  clientVersion?: string;
  now?: () => Date;
  spawnProcess?: AppServerSpawner;
}

interface PendingRequest {
  resolve: (message: AppServerMessage) => void;
  reject: (error: Error) => void;
}

function defaultSpawn(command: string, args: string[], options: SpawnOptions): ChildProcess {
  return spawn(command, args, options);
}

function initialLink(lifecycle: CodexLifecycle, now: () => Date): CodexSessionLink {
  return {
    threadId: null,
    turnId: null,
    lifecycle,
    eventGeneration: 0,
    updatedAt: now().toISOString()
  };
}

function matchesLink(message: AppServerMessage, link: CodexSessionLink): boolean {
  if (link.threadId === null || link.turnId === null) {
    return false;
  }

  const threadMatches = message.threadId === link.threadId;
  const turnMatches = message.turnId === link.turnId;

  if (!threadMatches && !turnMatches) {
    return false;
  }

  return (
    (message.threadId === null || threadMatches) &&
    (message.turnId === null || turnMatches)
  );
}

export class AppServerCodexAdapter implements CodexAdapter {
  private readonly command: string;
  private readonly clientVersion: string;
  private readonly now: () => Date;
  private readonly spawnProcess: AppServerSpawner;
  private readonly listeners = new Set<CodexLinkListener>();
  private readonly pending = new Map<number, PendingRequest>();
  private process: ChildProcess | null = null;
  private lineReader: Interface | null = null;
  private nextRequestId = 1;
  private link: CodexSessionLink;

  constructor(options: AppServerCodexAdapterOptions = {}) {
    this.command = options.command ?? 'codex';
    this.clientVersion = options.clientVersion ?? '0.1.0';
    this.now = options.now ?? (() => new Date());
    this.spawnProcess = options.spawnProcess ?? defaultSpawn;
    this.link = initialLink('disconnected', this.now);
  }

  async start(input: CodexStartInput): Promise<CodexSessionLink> {
    if (input.prompt.trim().length === 0) {
      throw new Error('A Codex task is required');
    }
    if (!isAbsolute(input.cwd)) {
      throw new Error('Codex working folder must be absolute');
    }

    await this.close();

    try {
      const process = this.spawnProcess(this.command, ['app-server', '--stdio'], {
        cwd: input.cwd,
        stdio: ['pipe', 'pipe', 'pipe']
      });
      this.process = process;
      this.attachProcess(process);

      await this.request('initialize', {
        clientInfo: {
          name: 'taskercise',
          title: 'Taskercise',
          version: this.clientVersion
        }
      });
      this.notify('initialized', {});

      const threadResponse = await this.request(
        input.threadId === undefined ? 'thread/start' : 'thread/resume',
        input.threadId === undefined ? {} : { threadId: input.threadId }
      );
      const threadId = threadResponse.threadId;
      if (threadId === null) {
        throw new Error('Codex did not return a managed thread identifier');
      }

      const turnResponse = await this.request('turn/start', {
        threadId,
        input: [{ type: 'text', text: input.prompt }],
        cwd: input.cwd
      });
      const turnId = turnResponse.turnId;
      if (turnId === null) {
        throw new Error('Codex did not return a managed turn identifier');
      }

      this.link = {
        threadId,
        turnId,
        lifecycle: 'working',
        eventGeneration: this.link.eventGeneration + 1,
        updatedAt: this.now().toISOString()
      };
      this.publish();
      return this.link;
    } catch {
      this.transition('disconnected');
      return this.link;
    }
  }

  lifecycle(): CodexLifecycle {
    return this.link.lifecycle;
  }

  subscribe(listener: CodexLinkListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async close(): Promise<void> {
    this.lineReader?.close();
    this.lineReader = null;

    if (this.process !== null && !this.process.killed) {
      this.process.kill();
    }
    this.process = null;
    this.rejectPending(new Error('Codex App Server connection closed'));

    if (this.link.lifecycle !== 'manual' && this.link.lifecycle !== 'complete') {
      this.transition('disconnected');
    }
  }

  private attachProcess(process: ChildProcess): void {
    if (process.stdout === null) {
      throw new Error('Codex App Server stdout is unavailable');
    }

    this.lineReader = createInterface({ input: process.stdout });
    this.lineReader.on('line', (line) => this.handleLine(line));
    process.once('error', () => {
      this.rejectPending(new Error('Codex App Server is unavailable'));
      this.transition('disconnected');
    });
    process.once('exit', () => {
      this.rejectPending(new Error('Codex App Server disconnected'));
      if (this.link.lifecycle !== 'complete') {
        this.transition('disconnected');
      }
    });
  }

  private request(method: string, params: JsonRecord): Promise<AppServerMessage> {
    const id = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise<AppServerMessage>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });

      try {
        this.write({ id, method, params });
      } catch (error: unknown) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error('Codex App Server request failed'));
      }
    });
  }

  private notify(method: string, params: JsonRecord): void {
    this.write({ method, params });
  }

  private write(request: AppServerRequest): void {
    if (this.process?.stdin === null || this.process?.stdin === undefined || !this.process.stdin.writable) {
      throw new Error('Codex App Server stdin is unavailable');
    }

    this.process.stdin.write(toJsonLine(request));
  }

  private handleLine(line: string): void {
    const message = parseAppServerMessage(line);
    if (message === null) {
      return;
    }

    if (message.id !== null) {
      const pending = this.pending.get(message.id);
      if (pending !== undefined) {
        this.pending.delete(message.id);
        if (message.errorMessage === null) {
          pending.resolve(message);
        } else {
          pending.reject(new Error('Codex App Server request failed'));
        }
      }
    }

    const lifecycle = mapAppServerMessage(message);
    if (lifecycle !== null && matchesLink(message, this.link)) {
      this.transition(lifecycle);
    }
  }

  private rejectPending(error: Error): void {
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }

  private transition(lifecycle: CodexLifecycle): void {
    if (this.link.lifecycle === lifecycle) {
      return;
    }

    this.link = {
      ...this.link,
      lifecycle,
      eventGeneration: this.link.eventGeneration + 1,
      updatedAt: this.now().toISOString()
    };
    this.publish();
  }

  private publish(): void {
    for (const listener of this.listeners) {
      listener(this.link);
    }
  }
}

export class ManualCodexAdapter implements CodexAdapter {
  private readonly now: () => Date;
  private readonly listeners = new Set<CodexLinkListener>();
  private link: CodexSessionLink;

  constructor(now: () => Date = () => new Date()) {
    this.now = now;
    this.link = initialLink('manual', this.now);
  }

  async start(_input: CodexStartInput): Promise<CodexSessionLink> {
    void _input;
    return this.link;
  }

  lifecycle(): CodexLifecycle {
    return this.link.lifecycle;
  }

  subscribe(listener: CodexLinkListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async close(): Promise<void> {
    this.listeners.clear();
  }
}

export class FakeCodexAdapter implements CodexAdapter {
  private readonly now: () => Date;
  private readonly listeners = new Set<CodexLinkListener>();
  private link: CodexSessionLink;

  constructor(now: () => Date = () => new Date()) {
    this.now = now;
    this.link = initialLink('disconnected', this.now);
  }

  async start(input: CodexStartInput): Promise<CodexSessionLink> {
    if (input.prompt.trim().length === 0 || !isAbsolute(input.cwd)) {
      this.transition('disconnected');
      return this.link;
    }

    this.link = {
      threadId: input.threadId ?? 'fake-thread',
      turnId: 'fake-turn',
      lifecycle: 'working',
      eventGeneration: this.link.eventGeneration + 1,
      updatedAt: this.now().toISOString()
    };
    this.publish();
    return this.link;
  }

  emit(event: ScriptedCodexEvent): void {
    const message: AppServerMessage = {
      id: null,
      method: event.method,
      threadId: event.threadId,
      turnId: event.turnId,
      errorMessage: null
    };
    const lifecycle = mapAppServerMessage(message);

    if (lifecycle !== null && matchesLink(message, this.link)) {
      this.transition(lifecycle);
    }
  }

  lifecycle(): CodexLifecycle {
    return this.link.lifecycle;
  }

  subscribe(listener: CodexLinkListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async close(): Promise<void> {
    if (this.link.lifecycle !== 'complete') {
      this.transition('disconnected');
    }
    this.listeners.clear();
  }

  private transition(lifecycle: CodexLifecycle): void {
    if (this.link.lifecycle === lifecycle) {
      return;
    }

    this.link = {
      ...this.link,
      lifecycle,
      eventGeneration: this.link.eventGeneration + 1,
      updatedAt: this.now().toISOString()
    };
    this.publish();
  }

  private publish(): void {
    for (const listener of this.listeners) {
      listener(this.link);
    }
  }
}
