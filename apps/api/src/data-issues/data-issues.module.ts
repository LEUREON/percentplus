import { Module } from "@nestjs/common";

import { DataIssuesController } from "./data-issues.controller.js";
import { DataIssuesService } from "./data-issues.service.js";

@Module({
  controllers: [DataIssuesController],
  providers: [DataIssuesService]
})
export class DataIssuesModule {}
