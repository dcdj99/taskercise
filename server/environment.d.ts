declare namespace NodeJS {
  interface ProcessEnv {
    PORT?: string;
    PHONE_PORT?: string;
    TASKERCISE_DATABASE_PATH?: string;
    TASKERCISE_PHONE_ORIGIN?: string;
  }
}
