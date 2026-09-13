import { Module } from "@nestjs/common";

import { CustomerAuthModule } from "../customer-auth/customer-auth.module.js";
import { FavoritesController } from "./favorites.controller.js";
import { FavoritesService } from "./favorites.service.js";

@Module({
  controllers: [FavoritesController],
  imports: [CustomerAuthModule],
  providers: [FavoritesService]
})
export class FavoritesModule {}
