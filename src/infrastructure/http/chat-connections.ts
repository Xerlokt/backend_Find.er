import type { WebSocket } from '@fastify/websocket'

/** Sockets abertos por chat (em memória: vale para uma única instância do servidor). */
export class ConnectionRegistry {
  private readonly rooms = new Map<string, Set<WebSocket>>()

  add(chatId: string, socket: WebSocket): void {
    if (!this.rooms.has(chatId)) this.rooms.set(chatId, new Set())
    this.rooms.get(chatId)!.add(socket)
  }

  /** Seguro para sockets que nunca foram adicionados (ex.: fecharam durante a verificação). */
  remove(chatId: string, socket: WebSocket): void {
    const room = this.rooms.get(chatId)
    if (!room) return
    room.delete(socket)
    if (room.size === 0) this.rooms.delete(chatId)
  }

  broadcast(chatId: string, message: object): void {
    const room = this.rooms.get(chatId)
    if (!room) return
    const json = JSON.stringify(message)
    for (const socket of room) {
      if (socket.readyState === socket.OPEN) socket.send(json)
    }
  }

  size(chatId: string): number {
    return this.rooms.get(chatId)?.size ?? 0
  }

  hasRoom(chatId: string): boolean {
    return this.rooms.has(chatId)
  }
}
