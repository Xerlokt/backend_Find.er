import '../helpers/setup'
import { buildApp } from '../../src/app'
import supertest from 'supertest'
import { prisma } from '../../src/infrastructure/database/prisma'
import type { IMailerPort } from '../../src/application/ports/mailer.port'

function fakeMailer() {
  const sent: { to: string; code: string }[] = []
  const mailer: IMailerPort = {
    sendVerificationCode: async (to, code) => {
      sent.push({ to, code })
    },
  }
  return { mailer, sent }
}

describe('Email verification — Integration', () => {
  it('cadastro envia código; rota protegida dá 403 até verificar; código certo libera', async () => {
    const { mailer, sent } = fakeMailer()
    const app = await buildApp({ testing: true, mailer })
    await app.ready()

    const reg = await supertest(app.server)
      .post('/auth/register')
      .send({ email: 'novo@example.com', password: 'password123', role: 'CANDIDATE' })
    expect(reg.status).toBe(201)
    expect(sent).toHaveLength(1)
    expect(sent[0].to).toBe('novo@example.com')

    const blocked = await supertest(app.server)
      .get('/candidates/me')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
    expect(blocked.status).toBe(403)
    expect(blocked.body.code).toBe('EMAIL_NOT_VERIFIED')

    const wrong = await supertest(app.server)
      .post('/auth/email/verify')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ code: sent[0].code === '000000' ? '111111' : '000000' })
    expect(wrong.status).toBe(400)
    expect(wrong.body.code).toBe('INVALID_CODE')

    const ok = await supertest(app.server)
      .post('/auth/email/verify')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ code: sent[0].code })
    expect(ok.status).toBe(200)

    const user = await prisma.user.findUnique({ where: { email: 'novo@example.com' } })
    expect(user?.emailVerifiedAt).not.toBeNull()

    const allowed = await supertest(app.server)
      .get('/candidates/me')
      .set('Authorization', `Bearer ${ok.body.accessToken}`)
    expect(allowed.status).not.toBe(403)

    await app.close()
  })

  it('código expirado dá 410; reenvio em <60s dá 429', async () => {
    const { mailer, sent } = fakeMailer()
    const app = await buildApp({ testing: true, mailer })
    await app.ready()

    const reg = await supertest(app.server)
      .post('/auth/register')
      .send({ email: 'exp@example.com', password: 'password123', role: 'RECRUITER' })

    const resend = await supertest(app.server)
      .post('/auth/email/send')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
    expect(resend.status).toBe(429)
    expect(resend.body.code).toBe('RESEND_TOO_SOON')

    await prisma.emailVerification.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } })
    const expired = await supertest(app.server)
      .post('/auth/email/verify')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ code: sent[0].code })
    expect(expired.status).toBe(410)
    expect(expired.body.code).toBe('CODE_EXPIRED')

    await app.close()
  })

  it('após 5 códigos errados bloqueia até pedir outro', async () => {
    const { mailer, sent } = fakeMailer()
    const app = await buildApp({ testing: true, mailer })
    await app.ready()

    const reg = await supertest(app.server)
      .post('/auth/register')
      .send({ email: 'brute@example.com', password: 'password123', role: 'CANDIDATE' })
    const bad = sent[0].code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) {
      await supertest(app.server).post('/auth/email/verify').set('Authorization', `Bearer ${reg.body.accessToken}`).send({ code: bad })
    }
    const locked = await supertest(app.server)
      .post('/auth/email/verify')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ code: sent[0].code })
    expect(locked.status).toBe(429)
    expect(locked.body.code).toBe('TOO_MANY_ATTEMPTS')

    await app.close()
  })

  it('trocar email: código vai para o endereço novo e a verificação conclui com o email corrigido', async () => {
    const { mailer, sent } = fakeMailer()
    const app = await buildApp({ testing: true, mailer })
    await app.ready()

    const reg = await supertest(app.server)
      .post('/auth/register')
      .send({ email: 'errado@example.com', password: 'password123', role: 'CANDIDATE' })

    const changed = await supertest(app.server)
      .post('/auth/email/change')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ email: 'Certo@Example.com' })
    expect(changed.status).toBe(200)
    expect(sent[1].to).toBe('certo@example.com')
    expect(JSON.parse(Buffer.from(changed.body.accessToken.split('.')[1], 'base64url').toString()).email).toBe('certo@example.com')

    const oldCode = await supertest(app.server)
      .post('/auth/email/verify')
      .set('Authorization', `Bearer ${changed.body.accessToken}`)
      .send({ code: sent[0].code === sent[1].code ? '000000' : sent[0].code })
    expect(oldCode.status).toBe(400)

    const ok = await supertest(app.server)
      .post('/auth/email/verify')
      .set('Authorization', `Bearer ${changed.body.accessToken}`)
      .send({ code: sent[1].code })
    expect(ok.status).toBe(200)
    expect(await prisma.user.findUnique({ where: { email: 'errado@example.com' } })).toBeNull()

    await app.close()
  })

  it('trocar email: 409 se o endereço novo é de conta verificada', async () => {
    const { mailer } = fakeMailer()
    const app = await buildApp({ testing: true, mailer })
    await app.ready()
    await prisma.user.create({ data: { email: 'dono@example.com', role: 'CANDIDATE', emailVerifiedAt: new Date() } })

    const reg = await supertest(app.server)
      .post('/auth/register')
      .send({ email: 'novo2@example.com', password: 'password123', role: 'CANDIDATE' })
    const res = await supertest(app.server)
      .post('/auth/email/change')
      .set('Authorization', `Bearer ${reg.body.accessToken}`)
      .send({ email: 'dono@example.com' })
    expect(res.status).toBe(409)

    await app.close()
  })

  it('recadastro com email nunca verificado: 409 dentro da janela de segurança, substitui depois dela', async () => {
    const { mailer } = fakeMailer()
    const app = await buildApp({ testing: true, mailer })
    await app.ready()
    await supertest(app.server).post('/auth/register').send({ email: 'dup@example.com', password: 'password123', role: 'CANDIDATE' })

    // dentro da janela (conta criada agora): quem tenta o mesmo email NÃO derruba a conta original
    const blocked = await supertest(app.server).post('/auth/register').send({ email: 'dup@example.com', password: 'outrasenha123', role: 'CANDIDATE' })
    expect(blocked.status).toBe(409)
    const original = await prisma.user.findUniqueOrThrow({ where: { email: 'dup@example.com' } })

    // passada a janela, a conta abandonada é substituída
    await prisma.user.update({ where: { id: original.id }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } })
    const again = await supertest(app.server).post('/auth/register').send({ email: 'dup@example.com', password: 'outrasenha123', role: 'CANDIDATE' })
    expect(again.status).toBe(201)
    expect(await prisma.user.count({ where: { email: 'dup@example.com' } })).toBe(1)
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'dup@example.com' } })).id).not.toBe(original.id)
    await app.close()
  })
})

describe('EmailVerificationRepository.consumeAttempt — atomicidade', () => {
  it('20 tentativas paralelas: exatamente 5 são aceitas (limite não é furado)', async () => {
    const { prisma } = await import('../../src/infrastructure/database/prisma')
    const { EmailVerificationRepository } = await import('../../src/adapters/repositories/email-verification.repository')
    const { createUser } = await import('../helpers/factories')
    const user = await createUser({ email: `atomic-${Date.now()}@test.com`, role: 'CANDIDATE' })
    const repo = new EmailVerificationRepository()
    await repo.upsert({ userId: user.id, codeHash: 'x', expiresAt: new Date(Date.now() + 60_000) })

    const results = await Promise.all(Array.from({ length: 20 }, () => repo.consumeAttempt(user.id, 5)))

    expect(results.filter(Boolean)).toHaveLength(5)
    expect((await prisma.emailVerification.findUnique({ where: { userId: user.id } }))!.attempts).toBe(5)
  })
})
