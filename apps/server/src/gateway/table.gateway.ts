import { seenBy, placesSeen } from '../rooms/visibility.ts';
import { WebSocketGateway, WebSocketServer, SubscribeMessage, MessageBody, ConnectedSocket } from '@nestjs/websockets';
import { Injectable, Inject } from '@nestjs/common';
import type { WebSocket, Server } from 'ws';
import { RoomsService } from '../rooms/rooms.service.ts';
import { AuthService } from '../auth/auth.service.ts';
import { api } from '@vtt/schema';
import type { ServerMessage } from '@vtt/schema';
import { say, speakIn, langOf } from '../common/words.ts';

interface Guest { socket: WebSocket; roomId: string; userId: string }

@Injectable()
@WebSocketGateway({ path: '/ws' })
export class TableGateway {
  @WebSocketServer() server!: Server;

  private readonly guests = new Set<Guest>();

  constructor(
    @Inject(RoomsService) private readonly roomsService: RoomsService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {
    this.roomsService.onDelta(delta => this.broadcast(delta.roomId, { type: 'room:delta', delta }));
    this.roomsService.onUpgrade(roomId => { this.refresh(roomId).catch(() => undefined); });
    this.roomsService.onClose(roomId => {
      this.broadcast(roomId, { type: 'room:closed', roomId });
      for (const guest of this.guests) if (guest.roomId === roomId) this.guests.delete(guest);
    });
  }

  @SubscribeMessage('room:join')
  async join(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const parsed = api.clientMessage.safeParse({ type: 'room:join', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'room:join') {
      return this.fail(socket, say`сообщение «войти в комнату» не проходит схему`);
    }

    const { roomId, token } = parsed.data;
    this.langs.set(socket, langOf(parsed.data.lang));
    speakIn(this.langs.get(socket));
    let userId: string;
    try {
      ({ userId } = await this.auth.whoIs(token));
      await this.roomsService.join(userId, roomId);
    } catch (err) {
      return this.fail(socket, (err as Error).message);
    }

    for (const guest of this.guests) {
      if (guest.socket === socket) this.guests.delete(guest);
    }
    socket.once('close', () => {
      for (const guest of this.guests) {
        if (guest.socket === socket) this.guests.delete(guest);
      }
      this.announceMembers(roomId);
    });

    await this.roomsService.enter(roomId, state => {
      this.guests.add({ socket, roomId, userId });
      this.send(socket, { type: 'room:state', state: seenBy(state, this.roomsService.sight(roomId, userId)) });
    });
    this.announceMembers(roomId);
  }

  @SubscribeMessage('room:act')
  async act(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.actIntent.safeParse((raw as { intent?: unknown })?.intent ?? raw);
    if (!parsed.success) return this.fail(socket, say`намерение не проходит схему`);

    try {
      await this.roomsService.act(guest.userId, parsed.data);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:turn')
  async turn(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.turnIntent.safeParse((raw as { intent?: unknown })?.intent ?? raw);
    if (!parsed.success) return this.fail(socket, say`команда хода не проходит схему`);

    try {
      await this.roomsService.turn(guest.userId, parsed.data);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:answer')
  async answer(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.answerIntent.safeParse((raw as { intent?: unknown })?.intent ?? raw);
    if (!parsed.success) return this.fail(socket, say`ответ не проходит схему`);

    try {
      await this.roomsService.answer(guest.userId, parsed.data);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:cancel')
  async cancel(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.cancelIntent.safeParse((raw as { intent?: unknown })?.intent ?? raw);
    if (!parsed.success) return this.fail(socket, say`отмена не проходит схему`);

    try {
      await this.roomsService.cancel(guest.userId, parsed.data);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:set')
  async setValue(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:set', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:set') {
      return this.fail(socket, say`правка значения не проходит схему`);
    }

    const { roomId, sheetId, tag, value } = parsed.data;
    try {
      await this.roomsService.setValue(guest.userId, roomId, sheetId, tag, value);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:shift')
  async shiftValue(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:shift', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:shift') {
      return this.fail(socket, say`правка значения не проходит схему`);
    }

    const { roomId, sheetId, tag, by } = parsed.data;
    try {
      await this.roomsService.shiftValue(guest.userId, roomId, sheetId, tag, by);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:create')
  async createSheet(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:create', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:create') {
      return this.fail(socket, say`создание листа не проходит схему`);
    }

    try {
      await this.roomsService.createSheet(
        guest.userId, parsed.data.roomId, parsed.data.name, parsed.data.of, parsed.data.as);
      await this.announceMembers(parsed.data.roomId);
      await this.refresh(parsed.data.roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:drop')
  async dropSheet(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:drop', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:drop') {
      return this.fail(socket, say`удаление листа не проходит схему`);
    }
    try {
      await this.roomsService.dropSheet(guest.userId, parsed.data.roomId, parsed.data.sheetId);
      await this.announceMembers(parsed.data.roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:claim')
  async claimSheet(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:claim', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:claim') {
      return this.fail(socket, say`выбор листа не проходит схему`);
    }
    const { roomId, sheetId } = parsed.data;
    try {
      await this.roomsService.claimSheet(guest.userId, roomId, sheetId);
      await this.announceMembers(roomId);
      await this.refresh(roomId, guest.userId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('member:items')
  async allowItems(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'member:items', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'member:items') {
      return this.fail(socket, say`разрешение не проходит схему`);
    }
    const { roomId, userId, on } = parsed.data;
    try {
      await this.roomsService.allowItems(guest.userId, roomId, userId, on);
      await this.announceMembers(roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:rules')
  async setRules(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'room:rules', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'room:rules') {
      return this.fail(socket, say`правила стола не проходят схему`);
    }
    const { roomId } = parsed.data;
    try {
      const rules = await this.roomsService.setRules(guest.userId, roomId, parsed.data.rules);
      this.broadcast(roomId, { type: 'room:rules', roomId, rules });
      await this.refresh(roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:scene')
  async setScene(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'room:scene', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'room:scene') {
      return this.fail(socket, say`состав сцены не проходит схему`);
    }
    const { roomId, scene } = parsed.data;
    try {
      await this.roomsService.setScene(guest.userId, roomId, scene);
      await this.refresh(roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:backdrop')
  async setBackdrop(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'room:backdrop', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'room:backdrop') {
      return this.fail(socket, say`фон стола не проходит схему`);
    }
    const { roomId, backdrop } = parsed.data;
    try {
      await this.roomsService.setBackdrop(guest.userId, roomId, backdrop);
      await this.refresh(roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('room:module')
  async useModule(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'room:module', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'room:module') {
      return this.fail(socket, say`модуль не проходит схему`);
    }
    const { roomId, type: _type, ...want } = parsed.data;
    try {
      await this.roomsService.useModule(guest.userId, roomId, want);
      await this.refresh(roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('piece:place')
  async placePiece(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'piece:place', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'piece:place') {
      return this.fail(socket, say`место фишки не проходит схему`);
    }
    const { roomId, sheetId, at } = parsed.data;
    try {
      const places = await this.roomsService.placePiece(guest.userId, roomId, sheetId, at);
      this.broadcast(roomId, { type: 'room:places', roomId, places });
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:roll')
  async rollField(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:roll', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:roll') {
      return this.fail(socket, say`бросок с листа не проходит схему`);
    }
    const { roomId, sheetId, tag, hidden, claims, second, versus } = parsed.data;
    try {
      await this.roomsService.rollField(guest.userId, roomId, sheetId, tag, Boolean(hidden), claims, second, versus);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:of')
  async setSheetKind(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:of', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:of') {
      return this.fail(socket, say`тип листа не проходит схему`);
    }

    const { roomId, sheetId, of } = parsed.data;
    try {
      await this.roomsService.setSheetKind(guest.userId, roomId, sheetId, of);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:look')
  async setSheetLooks(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:look', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:look') {
      return this.fail(socket, say`облики листа не проходят схему`);
    }

    const { roomId, sheetId, looks, look } = parsed.data;
    try {
      await this.roomsService.setSheetLooks(guest.userId, roomId, sheetId, looks, look);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:archive')
  async dropArchived(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:archive', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:archive') {
      return this.fail(socket, say`запись архива не проходит схему`);
    }

    const { roomId, sheetId, tag } = parsed.data;
    try {
      await this.roomsService.dropArchived(guest.userId, roomId, sheetId, tag);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:group')
  async setSheetGroup(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:group', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:group') {
      return this.fail(socket, say`группа листа не проходит схему`);
    }

    const { roomId, sheetId, group } = parsed.data;
    try {
      await this.roomsService.setSheetGroup(guest.userId, roomId, sheetId, group);
      await this.refresh(roomId);
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  @SubscribeMessage('sheet:belong')
  async setBelonging(@MessageBody() raw: unknown, @ConnectedSocket() socket: WebSocket) {
    const guest = this.guestOf(socket);
    if (!guest) return this.fail(socket, say`сначала войдите в комнату`);

    const parsed = api.clientMessage.safeParse({ type: 'sheet:belong', ...(raw as object) });
    if (!parsed.success || parsed.data.type !== 'sheet:belong') {
      return this.fail(socket, say`правка принадлежностей не проходит схему`);
    }

    const { roomId, sheetId, list, id, on, off, inst, add, in: host, lasts, pick } = parsed.data;
    try {
      await this.roomsService.setBelonging(guest.userId, roomId, sheetId, list, id, on, off, { inst, add, in: host, lasts, pick });
    } catch (err) {
      this.fail(socket, (err as Error).message);
    }
  }

  broadcast(roomId: string, message: ServerMessage): void {
    const sightOf = message.type === 'room:delta' || message.type === 'room:state' || message.type === 'room:places' ? this.roomsService.sights(roomId) : null;
    for (const guest of this.guests) {
      if (guest.roomId !== roomId) continue;
      this.send(guest.socket, message.type === 'room:delta' ? { ...message, delta: seenBy(message.delta, sightOf!(guest.userId)) }
        : message.type === 'room:state' ? { ...message, state: seenBy(message.state, sightOf!(guest.userId)) }
          : message.type === 'room:places' ? { ...message, places: placesSeen(message.places, sightOf!(guest.userId)) } : message);
    }
  }

  private refresh(roomId: string, onlyUserId?: string): Promise<void> {
    return this.roomsService.enter(roomId, state => {
      const sightOf = this.roomsService.sights(roomId);
      for (const guest of this.guests) {
        if (guest.roomId !== roomId || (onlyUserId && guest.userId !== onlyUserId)) continue;
        this.send(guest.socket, { type: 'room:state', state: seenBy(state, sightOf(guest.userId)) });
      }
    });
  }

  private async announceMembers(roomId: string) {
    const state = await this.roomsService.state(roomId).catch(() => null);
    if (state) this.broadcast(roomId, { type: 'room:members', members: state.members });
  }

  private readonly langs = new WeakMap<WebSocket, string>();

  private guestOf(socket: WebSocket): Guest | null {
    speakIn(this.langs.get(socket));
    for (const guest of this.guests) if (guest.socket === socket) return guest;
    return null;
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    socket.send(JSON.stringify({ event: message.type, data: message }));
  }

  private fail(socket: WebSocket, message: string): void {
    this.send(socket, { type: 'error', message });
  }
}
