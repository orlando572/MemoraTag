import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UpdateEventSchema, CardsRequestSchema, ChangeStatusSchema, CreateEventSchema, CreateObjectSchema, ObjectFiltersSchema, UpdateObjectSchema } from '@memoratag/contracts';
import type { UpdateEventInput, CardsRequest, ChangeStatusInput, CreateEventInput, CreateObjectInput, ObjectFilters, UpdateObjectInput } from '@memoratag/contracts';
import { AuthGuard, CurrentUser } from '../../../../identity/adapters/in/http/auth.guard';
import type { CurrentUser as User } from '../../../../identity/domain/current-user';
import { UuidParam, ZodPipe } from '../../../../../shared/http';
import { ObjectsService } from '../../../application/objects.service';

@Controller()
@UseGuards(AuthGuard)
export class ObjectsController {
  constructor(private readonly service: ObjectsService) {}

  @Get('organizations/:orgId/objects')
  list(@CurrentUser() user: User, @Param('orgId', UuidParam) orgId: string, @Query(new ZodPipe(ObjectFiltersSchema)) filters: ObjectFilters) {
    return this.service.list(user, orgId, filters);
  }

  @Post('organizations/:orgId/objects')
  create(@CurrentUser() user: User, @Param('orgId', UuidParam) orgId: string, @Body(new ZodPipe(CreateObjectSchema)) body: CreateObjectInput) {
    return this.service.create(user, orgId, body);
  }

  @Get('organizations/:orgId/objects.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="inventory.csv"')
  csv(@CurrentUser() user: User, @Param('orgId', UuidParam) orgId: string) {
    return this.service.exportCsv(user, orgId);
  }

  @Get('organizations/:orgId/summary')
  summary(@CurrentUser() user: User, @Param('orgId', UuidParam) orgId: string) {
    return this.service.summary(user, orgId);
  }

  /** Cards for the augmented view (ids and/or short codes, at most 20 in total). */
  @Post('objects/cards')
  @HttpCode(200)
  cards(@CurrentUser() user: User, @Body(new ZodPipe(CardsRequestSchema)) body: CardsRequest) {
    return this.service.cards(user, body);
  }

  /** Object by the short code of its QR or NFC tag (`mtg://<code>`). */
  @Get('objects/by-code/:code')
  byCode(@CurrentUser() user: User, @Param('code') code: string) {
    return this.service.getByCode(user, code);
  }

  @Get('objects/:id')
  get(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.get(user, id);
  }

  @Patch('objects/:id')
  update(@CurrentUser() user: User, @Param('id', UuidParam) id: string, @Body(new ZodPipe(UpdateObjectSchema)) body: UpdateObjectInput) {
    return this.service.update(user, id, body);
  }

  @Post('objects/:id/archive')
  @HttpCode(200)
  archive(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.archive(user, id);
  }

  @Delete('objects/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    await this.service.remove(user, id);
  }

  @Post('objects/:id/nfc')
  @HttpCode(200)
  nfc(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.markNfc(user, id);
  }

  @Post('objects/:id/restore')
  @HttpCode(200)
  restore(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.restore(user, id);
  }

  @Patch('objects/:id/status')
  status(@CurrentUser() user: User, @Param('id', UuidParam) id: string, @Body(new ZodPipe(ChangeStatusSchema)) body: ChangeStatusInput) {
    return this.service.changeStatus(user, id, body.status);
  }

  @Get('objects/:id/events')
  events(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.listEvents(user, id);
  }

  @Post('objects/:id/events')
  addEvent(@CurrentUser() user: User, @Param('id', UuidParam) id: string, @Body(new ZodPipe(CreateEventSchema)) body: CreateEventInput) {
    return this.service.addEvent(user, id, body);
  }

  /** Edits title, description or date (the author or an admin). */
  @Patch('events/:id')
  editEvent(@CurrentUser() user: User, @Param('id', UuidParam) id: string, @Body(new ZodPipe(UpdateEventSchema)) body: UpdateEventInput) {
    return this.service.editEvent(user, id, body);
  }

  /** Deletes an event (admins only, soft delete). */
  @Delete('events/:id')
  @HttpCode(204)
  async deleteEvent(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    await this.service.deleteEvent(user, id);
  }

  @Post('events/:id/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.resolveEvent(user, id);
  }

  @Post('events/:id/reopen')
  @HttpCode(200)
  reopen(@CurrentUser() user: User, @Param('id', UuidParam) id: string) {
    return this.service.reopenEvent(user, id);
  }
}
