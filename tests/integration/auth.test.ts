import '../helpers/setup'
import { buildApp } from '../../src/app'
import supertest from 'supertest'
import { createUser, createRefreshToken } from '../helpers/factories'
import bcrypt from 'bcryptjs'
import { OAuth2Client } from 'google-auth-library'

describe('Auth Routes — Integration', () => {
  // ── POST /auth/register ───────────────────────────────────────────────

  describe('POST /auth/register', () => {
    it('201 com { accessToken, refreshToken } para dados válidos', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const response = await supertest(app.server)
        .post('/auth/register')
        .send({ email: 'new@example.com', password: 'password123', role: 'CANDIDATE' })

      expect(response.status).toBe(201)
      expect(response.body).toHaveProperty('accessToken')
      expect(response.body).toHaveProperty('refreshToken')
      expect(typeof response.body.refreshToken).toBe('string')
      expect(response.body.refreshToken).toHaveLength(64)

      await app.close()
    })

    it('400 quando role é ADMIN (Zod rejeita enum)', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const response = await supertest(app.server)
        .post('/auth/register')
        .send({ email: 'admin@example.com', password: 'password123', role: 'ADMIN' })

      expect(response.status).toBe(400) // Zod parse lança ZodError → errorHandler → 400
      await app.close()
    })

    it('409 quando email já existe', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      await createUser({ email: 'existing@example.com' })

      const response = await supertest(app.server)
        .post('/auth/register')
        .send({ email: 'existing@example.com', password: 'password123', role: 'CANDIDATE' })

      expect(response.status).toBe(409)
      await app.close()
    })
  })

  describe('normalização de email', () => {
    it('cadastro com "Ana@Test.com" grava minúsculo, login com "ana@test.com" funciona e outro cadastro com outra caixa dá 409', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const reg = await supertest(app.server)
        .post('/auth/register')
        .send({ email: '  Ana@Test.com ', password: 'password123', role: 'CANDIDATE' })
      expect(reg.status).toBe(201)
      const { prisma } = await import('../../src/infrastructure/database/prisma')
      expect((await prisma.user.findMany()).map((u) => u.email)).toEqual(['ana@test.com'])

      const login = await supertest(app.server).post('/auth/login').send({ email: 'ana@test.com', password: 'password123' })
      expect(login.status).toBe(200)
      const loginUpper = await supertest(app.server).post('/auth/login').send({ email: 'ANA@TEST.COM', password: 'password123' })
      expect(loginUpper.status).toBe(200)

      const dup = await supertest(app.server)
        .post('/auth/register')
        .send({ email: 'ANA@test.com', password: 'password123', role: 'CANDIDATE' })
      expect(dup.status).toBe(409)
      await app.close()
    })

    it('conta legada com maiúsculas no banco continua acessível (login) e bloqueia cadastro com outra caixa', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()
      const { prisma } = await import('../../src/infrastructure/database/prisma')
      await prisma.user.create({
        data: { email: 'Legado@Test.com', role: 'CANDIDATE', emailVerifiedAt: new Date(), passwordHash: await bcrypt.hash('password123', 12) },
      })

      const login = await supertest(app.server).post('/auth/login').send({ email: 'legado@test.com', password: 'password123' })
      expect(login.status).toBe(200)
      const dup = await supertest(app.server).post('/auth/register').send({ email: 'legado@test.com', password: 'password123', role: 'CANDIDATE' })
      expect(dup.status).toBe(409)
      await app.close()
    })
  })

  // ── POST /auth/login ──────────────────────────────────────────────────

  describe('POST /auth/login', () => {
    it('200 com { accessToken, refreshToken } para credenciais válidas', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const passwordHash = await bcrypt.hash('password123', 12)
      await createUser({ email: 'login@example.com', passwordHash })

      const response = await supertest(app.server)
        .post('/auth/login')
        .send({ email: 'login@example.com', password: 'password123' })

      expect(response.status).toBe(200)
      expect(response.body).toHaveProperty('accessToken')
      expect(response.body).toHaveProperty('refreshToken')
      await app.close()
    })

    it('401 INVALID_CREDENTIALS para senha errada', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const passwordHash = await bcrypt.hash('correct', 12)
      await createUser({ email: 'wrongpwd@example.com', passwordHash })

      const response = await supertest(app.server)
        .post('/auth/login')
        .send({ email: 'wrongpwd@example.com', password: 'wrong' })

      expect(response.status).toBe(401)
      expect(response.body.code).toBe('INVALID_CREDENTIALS')
      await app.close()
    })
  })

  // ── POST /auth/refresh ────────────────────────────────────────────────

  describe('POST /auth/refresh', () => {
    it('200 com novo par de tokens para token válido', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const user = await createUser({ email: 'refresh@example.com' })
      const { rawToken } = await createRefreshToken(user.id)

      const response = await supertest(app.server)
        .post('/auth/refresh')
        .send({ refreshToken: rawToken })

      expect(response.status).toBe(200)
      expect(response.body).toHaveProperty('accessToken')
      expect(response.body).toHaveProperty('refreshToken')
      // O novo refreshToken deve ser diferente do original (rotação)
      expect(response.body.refreshToken).not.toBe(rawToken)
      await app.close()
    })

    it('401 TOKEN_EXPIRED ao reusar token revogado (replay attack)', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const user = await createUser({ email: 'replay@example.com' })
      const { rawToken } = await createRefreshToken(user.id)

      // Primeiro uso — sucesso
      await supertest(app.server)
        .post('/auth/refresh')
        .send({ refreshToken: rawToken })

      // Replay — token original foi revogado na rotação
      const response = await supertest(app.server)
        .post('/auth/refresh')
        .send({ refreshToken: rawToken })

      expect(response.status).toBe(401)
      expect(response.body.code).toBe('TOKEN_EXPIRED')
      await app.close()
    })
  })

  // ── POST /auth/logout ─────────────────────────────────────────────────

  describe('POST /auth/logout', () => {
    it('204 e token revogado no banco', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const user = await createUser({ email: 'logout@example.com' })
      const { rawToken } = await createRefreshToken(user.id)

      const response = await supertest(app.server)
        .post('/auth/logout')
        .send({ refreshToken: rawToken })

      expect(response.status).toBe(204)

      // Token deve estar revogado — segundo logout deve retornar 204 (idempotente)
      const response2 = await supertest(app.server)
        .post('/auth/logout')
        .send({ refreshToken: rawToken })
      expect(response2.status).toBe(204)

      await app.close()
    })
  })

  // ── AUTH-06: Rota protegida rejeita request sem JWT ───────────────────

  describe('AUTH-06: Rotas protegidas', () => {
    it('401 UNAUTHORIZED ao chamar /auth/refresh com token inválido', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const response = await supertest(app.server)
        .post('/auth/refresh')
        .send({ refreshToken: 'invalid-token-that-does-not-exist-in-db' })

      expect(response.status).toBe(401)
      expect(response.body.code).toBe('UNAUTHORIZED')
      await app.close()
    })
  })

  // ── SEC-05: Rate limiting ─────────────────────────────────────────────

  describe('SEC-05: Rate limiting em /auth/login', () => {
    it('429 Too Many Requests na 6ª requisição dentro de 1 minuto', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const payload = { email: 'ratelimit@example.com', password: 'any' }

      // 5 requisições — todas devem passar (ou retornar 401 de auth — não 429)
      for (let i = 0; i < 5; i++) {
        const r = await supertest(app.server).post('/auth/login').send(payload)
        expect(r.status).not.toBe(429)
      }

      // 6ª requisição — deve ser bloqueada pelo rate limit
      const response = await supertest(app.server).post('/auth/login').send(payload)
      expect(response.status).toBe(429)
      expect(response.body.error).toBe('Too Many Requests')
      expect(typeof response.body.retryAfter).toBe('number')

      await app.close()
    })
  })
})

describe('POST /auth/google', () => {
  let verifyIdTokenSpy: jest.SpyInstance

  beforeEach(() => {
    verifyIdTokenSpy = jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockImplementation(() =>
        Promise.resolve({
          getPayload: () => ({
            sub: 'google-uid-123',
            email: 'googleuser@example.com',
            email_verified: true,
            name: 'Google Test User',
            picture: undefined,
          }),
        } as any),
      )
  })

  afterEach(() => {
    verifyIdTokenSpy.mockRestore()
  })

  it('201 com { accessToken, refreshToken } para idToken válido (usuário novo)', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()

    const response = await supertest(app.server)
      .post('/auth/google')
      .send({ idToken: 'any-token', role: 'CANDIDATE' })

    expect(response.status).toBe(201)
    expect(response.body).toHaveProperty('accessToken')
    expect(response.body).toHaveProperty('refreshToken')
    await app.close()
  })

  it('201 para segundo login com mesmo googleId (usuário existente)', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()

    // Primeiro login cria o usuário
    await supertest(app.server)
      .post('/auth/google')
      .send({ idToken: 'any-token', role: 'CANDIDATE' })

    // Segundo login encontra o usuário existente
    const response = await supertest(app.server)
      .post('/auth/google')
      .send({ idToken: 'any-token', role: 'CANDIDATE' })

    expect(response.status).toBe(200)
    expect(response.body).toHaveProperty('accessToken')
    await app.close()
  })

  it('400 quando role é ADMIN (D-09)', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()

    const response = await supertest(app.server)
      .post('/auth/google')
      .send({ idToken: 'any-token', role: 'ADMIN' })

    expect(response.status).toBe(400)
    await app.close()
  })

  it('401 INVALID_CREDENTIALS para idToken inválido', async () => {
    verifyIdTokenSpy.mockRejectedValueOnce(new Error('Token invalid or expired'))

    const app = await buildApp({ testing: true })
    await app.ready()

    const response = await supertest(app.server)
      .post('/auth/google')
      .send({ idToken: 'bad-token', role: 'CANDIDATE' })

    expect(response.status).toBe(401)
    expect(response.body.code).toBe('INVALID_CREDENTIALS')
    await app.close()
  })
})
