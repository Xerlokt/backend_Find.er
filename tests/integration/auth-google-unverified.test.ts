import '../helpers/setup'
import supertest from 'supertest'
import { OAuth2Client } from 'google-auth-library'
import { buildApp } from '../../src/app'
import { prisma } from '../../src/infrastructure/database/prisma'
import { createRefreshToken } from '../helpers/factories'

type App = Awaited<ReturnType<typeof buildApp>>

/**
 * Só a chamada externa ao Google é substituída (assinatura/audience do idToken).
 * Adapter, caso de uso, repositório e banco são os reais.
 */
function googleReturns(payload: Record<string, unknown>) {
  return jest
    .spyOn(OAuth2Client.prototype as any, 'verifyIdToken')
    .mockImplementation(async () => ({ getPayload: () => payload }))
}

function postGoogle(app: App) {
  return supertest(app.server).post('/auth/google').send({ idToken: 'fake-id-token', role: 'CANDIDATE' })
}

describe('POST /auth/google com email_verified', () => {
  let app: App

  beforeEach(async () => {
    app = await buildApp({ testing: true })
    await app.ready()
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await app.close()
  })

  it.each([
    ['false', { email_verified: false }],
    ['ausente', {}],
    ['a string "true"', { email_verified: 'true' }],
  ])('email_verified %s: 401, sem tokens e sem criar conta', async (_label, claim) => {
    const spy = googleReturns({ sub: 'g-new', email: 'novo@example.com', ...claim })

    const res = await postGoogle(app)

    expect(spy).toHaveBeenCalled()
    expect(res.status).toBe(401)
    expect(res.body.code).toBe('INVALID_CREDENTIALS')
    expect(res.body.accessToken).toBeUndefined()
    expect(res.body.refreshToken).toBeUndefined()
    expect(await prisma.user.count()).toBe(0)
    expect(await prisma.refreshToken.count()).toBe(0)
  })

  it.each([
    ['verificada', new Date()],
    ['não verificada', null],
  ])('email de conta %s já existente: 401 e a conta fica intacta', async (_label, emailVerifiedAt) => {
    const user = await prisma.user.create({
      data: { email: 'alvo@example.com', role: 'CANDIDATE', passwordHash: 'hash-original', emailVerifiedAt },
    })
    await createRefreshToken(user.id)
    googleReturns({ sub: 'g-attacker', email: 'alvo@example.com', email_verified: false })

    const res = await postGoogle(app)

    expect(res.status).toBe(401)
    const row = await prisma.user.findUnique({ where: { id: user.id } })
    expect(row!.googleId).toBeNull()
    expect(row!.passwordHash).toBe('hash-original')
    expect(row!.emailVerifiedAt).toEqual(emailVerifiedAt)
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(1)
  })

  it('conta já vinculada ao googleId: 401 também, sem sessão nova', async () => {
    const user = await prisma.user.create({
      data: { email: 'vinculado@example.com', role: 'CANDIDATE', googleId: 'g-linked', emailVerifiedAt: new Date() },
    })
    googleReturns({ sub: 'g-linked', email: 'vinculado@example.com', email_verified: false })

    const res = await postGoogle(app)

    expect(res.status).toBe(401)
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0)
  })

  it('controle: email_verified true cria a conta e emite tokens (201)', async () => {
    googleReturns({ sub: 'g-ok', email: 'ok@example.com', email_verified: true })

    const res = await postGoogle(app)

    expect(res.status).toBe(201)
    expect(typeof res.body.accessToken).toBe('string')
    expect(typeof res.body.refreshToken).toBe('string')
    const row = await prisma.user.findUnique({ where: { email: 'ok@example.com' } })
    expect(row!.googleId).toBe('g-ok')
    expect(row!.emailVerifiedAt).not.toBeNull()
  })
})
