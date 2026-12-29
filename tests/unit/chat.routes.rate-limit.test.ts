import Fastify from 'fastify'
import fastifyJwt from '@fastify/jwt'
import fastifyWebsocket from '@fastify/websocket'
import type { WebSocket as WS } from 'ws'
import { chatRoutes, IChatRouteService } from '../../src/infrastructure/http/routes/chat.routes'
import { MessageRateLimiter } from '../../src/infrastructure/http/message-rate-limiter'
import type { IChatRepository } from '../../src/domain/interfaces/chat.repository.interface'

const CHAT_ID = '11111111-1111-4111-8111-111111111111'

async function setup() {
  const sendMessage = jest.fn(async (chatId: string, senderId: string, content: string) => ({
    id: 'm', chatId, senderId, content, createdAt: new Date(), readAt: null,
  }))
  const service = { sendMessage, verifyParticipant: jest.fn().mockResolvedValue(true) } as unknown as IChatRouteService
  const app = Fastify()
  await app.register(fastifyJwt, { secret: 'test-secret' })
  await app.register(fastifyWebsocket)
  await app.register(chatRoutes, {
    prefix: '/chats',
    service,
    repo: {} as IChatRepository,
    messageLimiter: new MessageRateLimiter(2, 60_000),
  })
  await app.ready()

  const connect = async (userId: string) => {
    const token = app.jwt.sign({ id: userId, role: 'RECRUITER', emailVerified: true })
    const ws = (await app.injectWS(`/chats/${CHAT_ID}/ws`, {
      headers: { authorization: `Bearer ${token}` },
    })) as unknown as WS
    const received: any[] = []
    ws.on('message', (data) => received.push(JSON.parse(data.toString())))
    return { ws, received }
  }
  return { app, connect, sendMessage }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 100))

describe('WebSocket do chat: rate limit de mensagens', () => {
  it('excedente responde RATE_LIMITED, não persiste e mantém a conexão aberta', async () => {
    const { app, connect, sendMessage } = await setup()
    const { ws, received } = await connect('u1')

    for (const content of ['a', 'b', 'c']) ws.send(JSON.stringify({ content }))
    await settle()

    expect(sendMessage).toHaveBeenCalledTimes(2)
    expect(received).toContainEqual({ error: 'RATE_LIMITED' })
    expect(ws.readyState).toBe(ws.OPEN)
    ws.terminate()
    await app.close()
  })

  it('o limite soma todas as conexões do mesmo usuário e não afeta outros', async () => {
    const { app, connect, sendMessage } = await setup()
    const first = await connect('u1')
    const second = await connect('u1')
    const other = await connect('u2')

    first.ws.send(JSON.stringify({ content: 'a' }))
    first.ws.send(JSON.stringify({ content: 'b' }))
    await settle()
    second.ws.send(JSON.stringify({ content: 'c' }))
    other.ws.send(JSON.stringify({ content: 'd' }))
    await settle()

    expect(sendMessage.mock.calls.map((call) => call[2])).toEqual(['a', 'b', 'd'])
    expect(second.received).toContainEqual({ error: 'RATE_LIMITED' })
    expect(other.received).not.toContainEqual({ error: 'RATE_LIMITED' })
    for (const c of [first, second, other]) c.ws.terminate()
    await app.close()
  })

  it('payload inválido também consome o limite', async () => {
    const { app, connect, sendMessage } = await setup()
    const { ws, received } = await connect('u1')

    ws.send('lixo')
    ws.send('lixo')
    ws.send(JSON.stringify({ content: 'a' }))
    await settle()

    expect(sendMessage).not.toHaveBeenCalled()
    expect(received).toContainEqual({ error: 'RATE_LIMITED' })
    ws.terminate()
    await app.close()
  })
})
