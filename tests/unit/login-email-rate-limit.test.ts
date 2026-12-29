import Fastify, { FastifyInstance } from 'fastify'
import rateLimitPlugin from '../../src/infrastructure/http/plugins/rate-limit.plugin'
import { loginEmailRateLimit, LOGIN_EMAIL_MAX } from '../../src/infrastructure/http/plugins/login-email-rate-limit'

describe('limite de login por email', () => {
  let app: FastifyInstance

  beforeEach(async () => {
    app = Fastify()
    await app.register(rateLimitPlugin)
    app.post('/login', {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      preHandler: [loginEmailRateLimit(app)],
    }, async () => ({ ok: true }))
  })

  afterEach(async () => { await app.close() })

  const login = (ip: number, payload?: object) =>
    app.inject({ method: 'POST', url: '/login', remoteAddress: `10.0.0.${ip}`, payload })

  // cada chamada vem de um IP diferente: só o limite por email pode barrar
  const exhaust = async (email: string) => {
    for (let i = 0; i < LOGIN_EMAIL_MAX; i++) expect((await login(i, { email })).statusCode).toBe(200)
  }

  it('bloqueia o mesmo email vindo de IPs diferentes', async () => {
    await exhaust('a@x.com')
    const res = await login(200, { email: 'a@x.com' })
    expect(res.statusCode).toBe(429)
    expect(res.json()).toEqual({ statusCode: 429, error: 'Too Many Requests', retryAfter: expect.any(Number) })
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
  })

  it('normaliza o email (trim + lowercase)', async () => {
    await exhaust('a@x.com')
    expect((await login(200, { email: '  A@X.com ' })).statusCode).toBe(429)
  })

  it('não afeta outro email', async () => {
    await exhaust('a@x.com')
    expect((await login(200, { email: 'b@x.com' })).statusCode).toBe(200)
  })

  it('mantém o limite por IP', async () => {
    for (let i = 0; i < 5; i++) await login(1, { email: `u${i}@x.com` })
    expect((await login(1, { email: 'u9@x.com' })).statusCode).toBe(429)
  })

  it('body sem email não conta nem quebra (a validação é do controller)', async () => {
    for (let i = 0; i <= LOGIN_EMAIL_MAX; i++) {
      expect((await login(i, { email: 123 })).statusCode).toBe(200)
      expect((await login(100 + i)).statusCode).toBe(200)
    }
  })
})
