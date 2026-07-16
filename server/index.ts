import { createApp } from "./app";

function readPort(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  return port;
}

const port = readPort(process.env.PORT, 8787);
const databasePath = process.env.TASKERCISE_DATABASE_PATH ?? "taskercise.sqlite";
const app = createApp({ databasePath });

app.listen(port, "127.0.0.1", () => {
  process.stdout.write("Taskercise desktop app listening on http://127.0.0.1:" + port + "\n");
});
