// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createApp } from "./app";

let server: Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    if (server === undefined) {
      resolve();
      return;
    }

    server.close((error) => {
      if (error === undefined) {
        resolve();
      } else {
        reject(error);
      }
    });
  });
  server = undefined;
});

describe("createApp", () => {
  it("returns an ok health response", async () => {
    const app = createApp({ databasePath: ":memory:" });
    server = app.listen(0);
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address();

    if (address === null || typeof address === "string") {
      throw new Error("Expected a TCP server address");
    }

    const response = await fetch("http://127.0.0.1:" + address.port + "/api/health");

    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });
});
