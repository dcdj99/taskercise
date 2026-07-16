import { createApp } from "./app";

import { createTaskerciseApplication } from './app';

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
const phonePort = readPort(process.env.PHONE_PORT, 8788);
const phoneOrigin = process.env.TASKERCISE_PHONE_ORIGIN;
const application = createTaskerciseApplication({
  databasePath,
  ...(phoneOrigin === undefined ? {} : { phoneOrigin })
});
const app = application.desktop;
application.phoneGateway.listen(phonePort, '0.0.0.0', () => {
  process.stdout.write('Taskercise phone gateway listening on port ' + phonePort + '\n');
});
void createApp;

app.listen(port, "127.0.0.1", () => {
  process.stdout.write("Taskercise desktop app listening on http://127.0.0.1:" + port + "\n");
});
