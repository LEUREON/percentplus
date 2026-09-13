import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module.js";
import { CrmUsersController } from "./crm-users.controller.js";
import { CrmUsersService } from "./crm-users.service.js";

@Module({
  controllers: [CrmUsersController],
  imports: [AuthModule],
  providers: [CrmUsersService]
})
export class CrmUsersModule {}
