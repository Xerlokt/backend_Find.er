import '../helpers/setup'
import { buildApp } from '../../src/app'
import supertest from 'supertest'
import { prisma } from '../../src/infrastructure/database/prisma'
import { ICnpjLookupPort, CnpjInfo } from '../../src/application/ports/cnpj-lookup.port'

const CNPJ = '11222333000181'

const lookupReturning = (info: Partial<CnpjInfo> | null): ICnpjLookupPort => ({
  lookup: jest.fn().mockResolvedValue(
    info === null
      ? null
      : { cnpj: CNPJ, legalName: 'ACME LTDA', tradeName: 'Acme', status: 'ATIVA', city: 'SAO PAULO', state: 'SP', ...info },
  ),
})

const body = (over: Record<string, unknown> = {}) => ({
  email: 'rh@acme.com',
  password: 'password123',
  cnpj: '11.222.333/0001-81',
  ...over,
})

describe('POST /auth/register-company — Integration', () => {
  it('201 cria usuário RECRUITER + empresa com dados da Receita + vínculo', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()

    const res = await supertest(app.server).post('/auth/register-company').send(body())
    expect(res.status).toBe(201)
    expect(res.body).toHaveProperty('accessToken')
    expect(res.body.refreshToken).toHaveLength(64)

    const company = await prisma.company.findUnique({ where: { cnpj: CNPJ } })
    expect(company).toMatchObject({ name: 'Acme', legalName: 'ACME LTDA', city: 'SAO PAULO', state: 'SP', credits: 0 })
    await prisma.user.update({ where: { email: 'rh@acme.com' }, data: { emailVerifiedAt: new Date() } })
    const login = await supertest(app.server).post('/auth/login').send({ email: 'rh@acme.com', password: 'password123' })
    const me = await supertest(app.server).get('/recruiters/me').set('Authorization', `Bearer ${login.body.accessToken}`)
    expect(me.status).toBe(200)
    expect(me.body.companyId).toBe(company!.id)
    await app.close()
  })

  it.each(['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'ftp://exemplo.com/logo.png'])(
    '400 quando logoUrl usa protocolo não http(s): %s',
    async (logoUrl) => {
      const lookup = lookupReturning({})
      const app = await buildApp({ testing: true, cnpjLookup: lookup })
      await app.ready()
      const res = await supertest(app.server).post('/auth/register-company').send(body({ logoUrl }))
      expect(res.status).toBe(400)
      expect(lookup.lookup).not.toHaveBeenCalled()
      await app.close()
    },
  )

  it('201 aceita logoUrl https e grava na empresa', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    const res = await supertest(app.server).post('/auth/register-company').send(body({ logoUrl: 'https://cdn.exemplo.com/logo.png' }))
    expect(res.status).toBe(201)
    const company = await prisma.company.findUnique({ where: { cnpj: CNPJ } })
    expect(company?.logoUrl).toBe('https://cdn.exemplo.com/logo.png')
    await app.close()
  })

  it('422 INVALID_CNPJ para dígito verificador errado (sem consultar a Receita)', async () => {
    const lookup = lookupReturning({})
    const app = await buildApp({ testing: true, cnpjLookup: lookup })
    await app.ready()
    const res = await supertest(app.server).post('/auth/register-company').send(body({ cnpj: '11222333000182' }))
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('INVALID_CNPJ')
    expect(lookup.lookup).not.toHaveBeenCalled()
    await app.close()
  })

  it('422 CNPJ_NOT_FOUND quando a Receita não conhece o CNPJ', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning(null) })
    await app.ready()
    const res = await supertest(app.server).post('/auth/register-company').send(body())
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('CNPJ_NOT_FOUND')
    await app.close()
  })

  it('422 CNPJ_NOT_ACTIVE para empresa baixada', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({ status: 'BAIXADA' }) })
    await app.ready()
    const res = await supertest(app.server).post('/auth/register-company').send(body())
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('CNPJ_NOT_ACTIVE')
    await app.close()
  })

  it('409 quando o CNPJ já tem conta', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    await supertest(app.server).post('/auth/register-company').send(body())
    await prisma.user.update({ where: { email: 'rh@acme.com' }, data: { emailVerifiedAt: new Date() } })
    const res = await supertest(app.server).post('/auth/register-company').send(body({ email: 'outro@acme.com' }))
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('CNPJ_ALREADY_REGISTERED')
    await app.close()
  })

  it('CNPJ preso por cadastro nunca verificado é liberado para novo cadastro', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    await supertest(app.server).post('/auth/register-company').send(body({ email: 'errado@acme.com' }))
    // dentro da janela de segurança o CNPJ continua preso (ele é público, qualquer um o digitaria)
    const blocked = await supertest(app.server).post('/auth/register-company').send(body({ email: 'certo@acme.com' }))
    expect(blocked.status).toBe(409)
    expect(blocked.body.code).toBe('CNPJ_ALREADY_REGISTERED')
    await prisma.user.update({ where: { email: 'errado@acme.com' }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } })
    const res = await supertest(app.server).post('/auth/register-company').send(body({ email: 'certo@acme.com' }))
    expect(res.status).toBe(201)
    expect(await prisma.user.findUnique({ where: { email: 'errado@acme.com' } })).toBeNull()
    expect(await prisma.company.count({ where: { cnpj: CNPJ } })).toBe(1)
    expect(await prisma.user.findUnique({ where: { email: 'certo@acme.com' } })).not.toBeNull()
    await app.close()
  })

  it('mesmo email nunca verificado: 409 dentro da janela de segurança, recadastra a empresa depois dela', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    await supertest(app.server).post('/auth/register-company').send(body())
    const blocked = await supertest(app.server).post('/auth/register-company').send(body({ password: 'novasenha123' }))
    expect(blocked.status).toBe(409)
    await prisma.user.update({ where: { email: 'rh@acme.com' }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } })
    const res = await supertest(app.server).post('/auth/register-company').send(body({ password: 'novasenha123' }))
    expect(res.status).toBe(201)
    expect(await prisma.user.count({ where: { email: 'rh@acme.com' } })).toBe(1)
    await app.close()
  })

  it('GET /auth/cnpj/:cnpj só marca alreadyRegistered quando a dona verificou o email', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    await supertest(app.server).post('/auth/register-company').send(body())
    const before = await supertest(app.server).get(`/auth/cnpj/${CNPJ}`)
    expect(before.body.alreadyRegistered).toBe(false)
    await prisma.user.update({ where: { email: 'rh@acme.com' }, data: { emailVerifiedAt: new Date() } })
    const after = await supertest(app.server).get(`/auth/cnpj/${CNPJ}`)
    expect(after.body.alreadyRegistered).toBe(true)
    await app.close()
  })

  it('409 quando o email já existe', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    await supertest(app.server).post('/auth/register').send({ email: 'rh@acme.com', password: 'password123', role: 'CANDIDATE' })
    await prisma.user.update({ where: { email: 'rh@acme.com' }, data: { emailVerifiedAt: new Date() } })
    const res = await supertest(app.server).post('/auth/register-company').send(body())
    expect(res.status).toBe(409)
    await app.close()
  })

  it('503 quando a consulta de CNPJ está indisponível', async () => {
    const { DomainError } = await import('../../src/application/errors/domain.error')
    const lookup: ICnpjLookupPort = {
      lookup: jest.fn().mockRejectedValue(new DomainError('indisponível', 'CNPJ_LOOKUP_UNAVAILABLE', 503)),
    }
    const app = await buildApp({ testing: true, cnpjLookup: lookup })
    await app.ready()
    const res = await supertest(app.server).post('/auth/register-company').send(body())
    expect(res.status).toBe(503)
    await app.close()
  })
})

describe('GET /auth/cnpj/:cnpj — Integration', () => {
  it('200 devolve dados da Receita e flags', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    const res = await supertest(app.server).get('/auth/cnpj/11.222.333%2F0001-81')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ legalName: 'ACME LTDA', active: true, alreadyRegistered: false })
    await app.close()
  })

  it('422 para CNPJ inválido', async () => {
    const app = await buildApp({ testing: true, cnpjLookup: lookupReturning({}) })
    await app.ready()
    const res = await supertest(app.server).get('/auth/cnpj/123')
    expect(res.status).toBe(422)
    await app.close()
  })
})
