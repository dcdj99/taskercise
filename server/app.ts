import express, { type Express } from "express";

export interface CreateAppOptions {
  databasePath: string;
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
