import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { CustomerFavoritesResponse } from "@bank-scanner/contracts/favorites";

import { CustomerAuthGuard } from "../customer-auth/customer-auth.guard.js";
import type { CustomerAuthenticatedRequest } from "../customer-auth/customer-auth.types.js";
import { CustomerCsrfGuard } from "../customer-auth/customer-csrf.guard.js";
import {
  parseFavoriteKind,
  parseFavoritePublicId,
  parseMergeFavorites
} from "./favorites.input.js";
import { FavoritesService } from "./favorites.service.js";

@Controller("favorites")
@UseGuards(CustomerAuthGuard)
export class FavoritesController {
  constructor(@Inject(FavoritesService) private readonly favoritesService: FavoritesService) {}

  @Get()
  list(@Req() request: CustomerAuthenticatedRequest): Promise<CustomerFavoritesResponse> {
    return this.favoritesService.list(request.customerAuth!.user.id);
  }

  @Post("merge")
  @UseGuards(CustomerCsrfGuard)
  merge(
    @Body() body: unknown,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerFavoritesResponse> {
    return this.favoritesService.merge(
      request.customerAuth!.user.id,
      parseMergeFavorites(body).favorites
    );
  }

  @Post(":kind/:publicId")
  @UseGuards(CustomerCsrfGuard)
  add(
    @Param("kind") kind: string,
    @Param("publicId") publicId: string,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerFavoritesResponse> {
    return this.favoritesService.add(
      request.customerAuth!.user.id,
      parseFavoriteKind(kind),
      parseFavoritePublicId(publicId)
    );
  }

  @Delete(":kind/:publicId")
  @UseGuards(CustomerCsrfGuard)
  remove(
    @Param("kind") kind: string,
    @Param("publicId") publicId: string,
    @Req() request: CustomerAuthenticatedRequest
  ): Promise<CustomerFavoritesResponse> {
    return this.favoritesService.remove(
      request.customerAuth!.user.id,
      parseFavoriteKind(kind),
      parseFavoritePublicId(publicId)
    );
  }
}
