import '../helpers/setup'
import { FastifyInstance } from 'fastify'
import { buildApp } from '../../src/app'
import { LOGIN_EMAIL_MAX } from '../../src/infrastructure/http/plugins/login-email-rate-limit'

// Email inexistente de propósito: o limite não pode depender de a conta existir
describe('POST /auth/login: limite por email', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    app = await buildApp({ testing: true })
    await app.ready()
  })

  afterAll(async () => { await app.close() })

  it('429 após o teto, mesmo trocando de IP e variando maiúsculas/espaços', async () => {
    const login = (ip: number, email: string) =>
      app.inject({ method: 'POST', url: '/auth/login', remoteAddress: `10.1.0.${ip}`, payload: { email, password: 'errada' } })

    for (let i = 0; i < LOGIN_EMAIL_MAX; i++) {
      expect((await login(i, 'ninguem@example.com')).statusCode).toBe(401)
    }
    expect((await login(200, ' NINGUEM@example.com ')).statusCode).toBe(429)
  })
})
