import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { WebSocket } from '@fastify/websocket'
import { authenticate, authenticateWebSocket } from '../plugins/authenticate.hook'
import { ConnectionRegistry } from '../chat-connections'
import { MessageRateLimiter } from '../message-rate-limiter'
import { requireRole } from '../plugins/require-role.hook'
import { DomainError } from '../../../application/errors/domain.error'
import type { IChatPort } from '../../../application/ports/chat.port'
import type { IChatRepository } from '../../../domain/interfaces/chat.repository.interface'
import { ChatController } from '../../../adapters/controllers/chat.controller'

// Conexões em memória por chat (D-10)
const registry = new ConnectionRegistry()

// Limite de mensagens por usuário, somando todas as conexões dele
const MAX_MESSAGES_PER_WINDOW = 20
const MESSAGE_WINDOW_MS = 10_000

// Zod schemas
const ChatIdParamsSchema = z.object({ chatId: z.string().uuid() })
const IncomingMessageSchema = z.object({
  content: z.string().min(1).max(5000),
})

// Extended service interface — beyond IChatPort (only needed in routes layer)
export interface IChatRouteService extends IChatPort {
  sendMessage(
    chatId: string,
    senderId: string,
    content: string,
  ): Promise<{ id: string; chatId: string; senderId: string; content: string; createdAt: Date; readAt: Date | null }>
  verifyParticipant(chatId: string, userId: string): Promise<boolean>
}

export async function chatRoutes(
  app: FastifyInstance,
  opts: { service: IChatRouteService; repo: IChatRepository; messageLimiter?: MessageRateLimiter },
): Promise<void> {
  const service = opts.service
  const limiter = opts.messageLimiter ?? new MessageRateLimiter(MAX_MESSAGES_PER_WINDOW, MESSAGE_WINDOW_MS)
  const ctrl = new ChatController(opts.repo)

  // GET /chats — list chats for authenticated user (D-12)
  app.get('/', {
    preHandler: [authenticate, requireRole('CANDIDATE', 'RECRUITER')],
  }, ctrl.listChats.bind(ctrl))

  // GET /chats/:chatId/messages — paginated message history (D-13, D-14)
  app.get('/:chatId/messages', {
    preHandler: [authenticate, requireRole('CANDIDATE', 'RECRUITER')],
  }, ctrl.getMessages.bind(ctrl))

  // GET /chats/:chatId/ws — WebSocket upgrade (D-08, D-09, D-10, D-11)
  app.get('/:chatId/ws', {
    websocket: true,
    preHandler: [authenticateWebSocket], // JWT verify BEFORE upgrade (header ou ?token=); participant check is in handler body (D-09)
  }, async (socket: WebSocket, request) => {
    const { chatId } = ChatIdParamsSchema.parse(request.params)

    // Limpeza registrada ANTES de qualquer await: se o socket fechar durante a verificação, nada vaza
    const cleanup = () => registry.remove(chatId, socket)
    socket.on('close', cleanup)
    socket.on('error', cleanup)

    // Buffer pending messages FIRST (synchronous) — prevents dropping messages
    // that arrive while async participant check is running (RESEARCH Pitfall 2)
    // O rate limit é aplicado na chegada, o que também limita o tamanho do buffer
    const accept = (): boolean => {
      if (limiter.allow(request.user.id)) return true
      socket.send(JSON.stringify({ error: 'RATE_LIMITED' }))
      return false
    }
    const pending: Buffer[] = []
    socket.on('message', (data) => {
      if (accept()) pending.push(data as Buffer)
    })

    // Async participant check (D-09)
    const isParticipant = await service.verifyParticipant(chatId, request.user.id)
    if (!isParticipant) {
      socket.close(1008, 'Forbidden')
      return
    }

    // fechou enquanto verificávamos: não registra um socket morto
    if (socket.readyState !== socket.OPEN) return
    registry.add(chatId, socket)

    // Real message handler: validate → persist → broadcast (D-11)
    const handleMessage = async (rawData: Buffer): Promise<void> => {
      let payload: { content: string }
      try {
        payload = IncomingMessageSchema.parse(JSON.parse(rawData.toString()))
      } catch {
        socket.send(JSON.stringify({ error: 'INVALID_PAYLOAD' }))
        return
      }
      try {
        const message = await service.sendMessage(chatId, request.user.id, payload.content)
        registry.broadcast(chatId, message) // Broadcast AFTER persist (D-11)
      } catch (err: unknown) {
        const code = err instanceof DomainError ? err.code : 'SEND_ERROR'
        socket.send(JSON.stringify({ error: code }))
      }
    }

    // Swap buffer listener to real handler, drain buffered messages
    socket.removeAllListeners('message')
    socket.on('message', async (data) => {
      if (accept()) await handleMessage(data as Buffer)
    })
    for (const data of pending) await handleMessage(data)
  })
}
