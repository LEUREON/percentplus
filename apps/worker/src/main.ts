import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "./app.module.js";

async function bootstrap(): Promise<void> {
  const application = await NestFactory.createApplicationContext(AppModule);

  application.enableShutdownHooks();
  Logger.log("Worker application context started.", "Bootstrap");
}

void bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown bootstrap error";
  Logger.error(message, undefined, "Bootstrap");
  process.exitCode = 1;
});
