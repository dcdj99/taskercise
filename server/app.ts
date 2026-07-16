import express, { type Express } from "express";

import type { CodexAdapter } from './codex/adapter';
import { createDesktopRouter, createPhoneRouter, validatePhoneOrigin } from './routes';
import { createSessionService, type SessionService } from './session-service';

export interface CreateAppOptions {
  databasePath: string;
}

export interface TaskerciseApplicationOptions {
  databasePath: string;
  phoneOrigin?: string;
  now?: () => Date;
  createCodexAdapter?: () => CodexAdapter;
}

export interface TaskerciseApplication {
  desktop: Express;
  phoneGateway: Express;
  service: SessionService;
}

export function createTaskerciseApplication(options: TaskerciseApplicationOptions): TaskerciseApplication {
  const service = createSessionService(
    options.databasePath,
    options.now === undefined ? {} : { now: options.now }
  );
  const phoneOrigin = options.phoneOrigin === undefined ? null : validatePhoneOrigin(options.phoneOrigin);
  const desktop = express();
  desktop.use(express.json({ limit: '64kb' }));
  desktop.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });
  desktop.use(
    '/api',
    createDesktopRouter({
      service,
      phoneOrigin,
      ...(options.createCodexAdapter === undefined ? {} : { createCodexAdapter: options.createCodexAdapter })
    })
  );

  const phoneGateway = express();
  phoneGateway.use(express.json({ limit: '16kb' }));
  phoneGateway.use(createPhoneRouter(service));

  return { desktop, phoneGateway, service };
}

export function createApp(options: CreateAppOptions): Express {
  void options.databasePath;

  const app = express();
  app.use(express.json());

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  return app;
}
