import '../helpers/setup'
import supertest from 'supertest'
import bcrypt from 'bcryptjs'
import WebSocket from 'ws'
import type { AddressInfo } from 'net'
import { buildApp } from '../../src/app'
import { prisma } from '../../src/infrastructure/database/prisma'
import { ChatService } from '../../src/adapters/services/chat.service'
import { ConnectionRegistry } from '../../src/infrastructure/http/chat-connections'
import { createUser, createCandidate, createCompany, createJob, createChat } from '../helpers/factories'

// Servidor escutando em porta TCP e cliente `ws` de verdade (sem injectWS)

type App = Awaited<ReturnType<typeof buildApp>>

let app: App
let baseUrl: string
let clients: WebSocket[] = []

interface Client {
  ws: WebSocket
  opened: Promise<void>
  closed: Promise<number>
  nextMessage: () => Promise<any>
  received: any[]
}

function connect(path: string, headers: Record<string, string> = {}): Client {
  const ws = new WebSocket(`${baseUrl}${path}`, { headers })
  clients.push(ws)
  const received: any[] = []
  const waiters: Array<(m: any) => void> = []
  let consumed = 0
  // listeners registrados já na criação: nenhum evento se perde
  ws.on('message', (data) => {
    received.push(JSON.parse(data.toString()))
    if (waiters.length) waiters.shift()!(received[consumed++])
  })
  const opened = new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve())
    ws.once('error', reject)
  })
  opened.catch(() => undefined)
  const closed = new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)))
  const nextMessage = () =>
    consumed < received.length
      ? Promise.resolve(received[consumed++])
      : new Promise<any>((resolve) => waiters.push(resolve))
  return { ws, opened, closed, nextMessage, received }
}

/** Status HTTP de um upgrade recusado. */
function upgradeStatus(path: string): Promise<number> {
  const ws = new WebSocket(`${baseUrl}${path}`)
  clients.push(ws)
  return new Promise((resolve, reject) => {
    ws.on('unexpected-response', (req, res) => {
      resolve(res.statusCode!)
      req.destroy()
    })
    ws.on('open', () => reject(new Error('upgrade deveria ter sido recusado')))
    ws.on('error', () => undefined)
  })
}

async function waitFor(condition: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('condição não atingida a tempo')
    await new Promise((r) => setTimeout(r, 10))
  }
}

async function login(email: string): Promise<string> {
  const res = await supertest(app.server).post('/auth/login').send({ email, password: 'password123' })
  return res.body.accessToken as string
}

async function setupWorld() {
  const company = await createCompany()
  const recUser = await createUser({ role: 'RECRUITER', passwordHash: await bcrypt.hash('password123', 12) })
  const recruiter = await prisma.recruiterProfile.create({ data: { userId: recUser.id, companyId: company.id } })
  const job = await createJob(company.id, recruiter.id)
  const { user: candUser, profile } = await createCandidate()
  const chat = await createChat(profile.id, job.id, company.id)
  return {
    chat,
    recUser,
    candUser,
    recToken: await login(recUser.email),
    candToken: await login(candUser.email),
  }
}

/**
 * Segura a verificação de participante até `release()`. A verificação em si continua sendo a real
 * (com o banco); só o momento em que ela termina é controlado.
 */
function gateVerification() {
  const original = ChatService.prototype.verifyParticipant
  let release!: () => void
  let markEntered!: () => void
  let markFinished!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const entered = new Promise<void>((r) => (markEntered = r))
  const finished = new Promise<void>((r) => (markFinished = r))
  const spy = jest
    .spyOn(ChatService.prototype, 'verifyParticipant')
    .mockImplementationOnce(async function (this: ChatService, chatId: string, userId: string) {
      markEntered()
      await gate
      const result = await original.call(this, chatId, userId)
      markFinished()
      return result
    })
  return { spy, release, entered, finished }
}

describe('Chat WebSocket real', () => {
  beforeEach(async () => {
    app = await buildApp({ testing: true })
    await app.listen({ port: 0, host: '127.0.0.1' })
    baseUrl = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  })

  afterEach(async () => {
    for (const ws of clients) ws.terminate()
    clients = []
    jest.restoreAllMocks()
    await app.close()
  })

  describe('conexão autenticada', () => {
    it('?token= e header Authorization: a mensagem de um chega aos dois e é persistida', async () => {
      const { chat, recUser, recToken, candToken } = await setupWorld()
      const addSpy = jest.spyOn(ConnectionRegistry.prototype, 'add')
      const recruiter = connect(`/chats/${chat.id}/ws?token=${recToken}`)
      const candidate = connect(`/chats/${chat.id}/ws`, { authorization: `Bearer ${candToken}` })
      await Promise.all([recruiter.opened, candidate.opened])
      await waitFor(() => addSpy.mock.calls.length === 2)

      recruiter.ws.send(JSON.stringify({ content: 'Olá' }))
      const [echo, delivered] = await Promise.all([recruiter.nextMessage(), candidate.nextMessage()])

      expect(echo).toMatchObject({ content: 'Olá', senderId: recUser.id, chatId: chat.id })
      expect(delivered.id).toBe(echo.id)
      expect(await prisma.message.count({ where: { chatId: chat.id } })).toBe(1)
    })

    it('mensagem enviada antes do fim da verificação não se perde', async () => {
      const { chat, recToken } = await setupWorld()
      const gate = gateVerification()
      const recruiter = connect(`/chats/${chat.id}/ws?token=${recToken}`)
      await Promise.all([recruiter.opened, gate.entered])

      recruiter.ws.send(JSON.stringify({ content: 'cedo' }))
      // ping/pong garante que o servidor já leu o frame anterior antes de liberar a verificação
      await new Promise<void>((resolve) => {
        recruiter.ws.once('pong', () => resolve())
        recruiter.ws.ping()
      })
      gate.release()

      expect(await recruiter.nextMessage()).toMatchObject({ content: 'cedo' })
    })

    it('sem token ou com token inválido: upgrade recusado com 401', async () => {
      const { chat } = await setupWorld()

      expect(await upgradeStatus(`/chats/${chat.id}/ws`)).toBe(401)
      expect(await upgradeStatus(`/chats/${chat.id}/ws?token=nao-e-um-jwt`)).toBe(401)
    })
  })

  describe('tamanho do frame', () => {
    it('frame acima de 64 KiB fecha com 1009 e nada é persistido', async () => {
      const { chat, recToken } = await setupWorld()
      const client = connect(`/chats/${chat.id}/ws?token=${recToken}`)
      await client.opened

      client.ws.send(JSON.stringify({ content: 'a'.repeat(70 * 1024) }))

      expect(await client.closed).toBe(1009)
      expect(await prisma.message.count({ where: { chatId: chat.id } })).toBe(0)
    })

    it('a maior mensagem válida, toda escapada no JSON, ainda passa', async () => {
      const { chat, recToken } = await setupWorld()
      const client = connect(`/chats/${chat.id}/ws?token=${recToken}`)
      await client.opened
      const content = '\u0001'.repeat(5000) // 6 bytes por caractere no JSON

      client.ws.send(JSON.stringify({ content }))

      expect((await client.nextMessage()).content).toHaveLength(5000)
    })
  })

  describe('log', () => {
    it('o access token de ?token= não aparece no log do servidor', async () => {
      const { chat, recToken } = await setupWorld()
      const lines: string[] = []
      const logged = await buildApp({ testing: true, logStream: { write: (line) => void lines.push(line) } })
      await logged.listen({ port: 0, host: '127.0.0.1' })
      baseUrl = `ws://127.0.0.1:${(logged.server.address() as AddressInfo).port}`
      try {
        const client = connect(`/chats/${chat.id}/ws?token=${recToken}`)
        await client.opened
        expect(await upgradeStatus(`/rota-que-nao-existe?token=${recToken}`)).toBe(404)
        client.ws.terminate()
      } finally {
        await logged.close()
      }

      const output = lines.join('')
      expect(output).toContain(`/chats/${chat.id}/ws?token=[REDACTED]`)
      expect(output).not.toContain(recToken)
    })
  })

  describe('não participante', () => {
    it('candidato de fora: close 1008, nada persistido, nunca entra no registry', async () => {
      const { chat } = await setupWorld()
      const { user: stranger } = await createCandidate()
      const strangerToken = await login(stranger.email)
      const addSpy = jest.spyOn(ConnectionRegistry.prototype, 'add')

      const client = connect(`/chats/${chat.id}/ws?token=${strangerToken}`)
      await client.opened
      client.ws.send(JSON.stringify({ content: 'intruso' }))

      expect(await client.closed).toBe(1008)
      expect(client.received).toEqual([])
      expect(addSpy).not.toHaveBeenCalled()
      expect(await prisma.message.count({ where: { chatId: chat.id } })).toBe(0)
    })

    it('recrutador de outra empresa: close 1008', async () => {
      const { chat } = await setupWorld()
      const other = await createCompany({ name: 'Outra' })
      const user = await createUser({ role: 'RECRUITER', passwordHash: await bcrypt.hash('password123', 12) })
      await prisma.recruiterProfile.create({ data: { userId: user.id, companyId: other.id } })

      const client = connect(`/chats/${chat.id}/ws?token=${await login(user.email)}`)

      expect(await client.closed).toBe(1008)
    })
  })

  describe('socket fechado durante a verificação', () => {
    it.each([
      ['close() do cliente', (ws: WebSocket) => ws.close()],
      ['queda abrupta (terminate)', (ws: WebSocket) => ws.terminate()],
    ])('%s: não entra no registry e não deixa sala órfã', async (_label, drop) => {
      const { chat, recToken, candToken } = await setupWorld()
      const addSpy = jest.spyOn(ConnectionRegistry.prototype, 'add')

      // socket saudável: dá acesso à instância do registry e serve de linha de base
      const healthy = connect(`/chats/${chat.id}/ws?token=${recToken}`)
      await healthy.opened
      await waitFor(() => addSpy.mock.calls.length === 1)
      const registry = addSpy.mock.contexts[0] as ConnectionRegistry
      expect(registry.size(chat.id)).toBe(1)

      const gate = gateVerification()
      const dying = connect(`/chats/${chat.id}/ws?token=${candToken}`)
      await Promise.all([dying.opened, gate.entered])
      drop(dying.ws)
      // espera o SERVIDOR perceber o fechamento antes de liberar a verificação
      await waitFor(() => app.websocketServer.clients.size === 1)

      gate.release()
      await gate.finished
      await new Promise((r) => setTimeout(r, 50))

      expect(addSpy).toHaveBeenCalledTimes(1)
      expect(registry.size(chat.id)).toBe(1)

      healthy.ws.close()
      await waitFor(() => !registry.hasRoom(chat.id))
    })
  })
})
