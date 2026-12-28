import '../helpers/setup'
import { buildApp } from '../../src/app'
import supertest from 'supertest'
import { createUser, registerVerified } from '../helpers/factories'

describe('Candidate Routes — Integration', () => {
  // ── 401 unauthenticated access ─────────────────────────────────────────

  it('401 para requisição sem Authorization header', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()

    const response = await supertest(app.server)
      .get('/candidates/me')

    expect(response.status).toBe(401)
    await app.close()
  })

  // Helper: registra um candidato e retorna o accessToken
  async function loginAsCandidate(app: Awaited<ReturnType<typeof buildApp>>, email?: string): Promise<string> {
    const userEmail = email ?? `candidate-${Date.now()}@test.com`
    return registerVerified(app, { email: userEmail, role: 'CANDIDATE' })
  }

  // Helper: registra um recruiter e retorna o accessToken
  async function loginAsRecruiter(app: Awaited<ReturnType<typeof buildApp>>): Promise<string> {
    return registerVerified(app, { email: `recruiter-${Date.now()}@test.com`, role: 'RECRUITER' })
  }

  const validBody = {
    name: 'Test Candidate',
    professionId: 'backend-dev',
    skills: ['nodejs', 'typescript'],
    preferredModalities: ['REMOTE'],
  }

  // ── PUT /candidates/me ────────────────────────────────────────────────

  describe('PUT /candidates/me', () => {
    it('200 e perfil criado para CANDIDATE com body válido', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsCandidate(app)
      const response = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send(validBody)

      expect(response.status).toBe(200)
      expect(response.body).toHaveProperty('id')
      expect(response.body.name).toBe('Test Candidate')
      expect(response.body.professionId).toBe('backend-dev')

      await app.close()
    })

    it('upsert parcial: searchRadiusKm omitido NÃO sobrescreve o valor salvo; perfil novo usa o default 50 do banco', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()
      const token = await loginAsCandidate(app)
      const put = (body: object) =>
        supertest(app.server).put('/candidates/me').set('Authorization', `Bearer ${token}`).send(body)

      const created = await put(validBody)
      expect(created.status).toBe(200)
      expect(created.body.searchRadiusKm).toBe(50)

      expect((await put({ ...validBody, searchRadiusKm: 120 })).body.searchRadiusKm).toBe(120)
      const again = await put({ ...validBody, name: 'Outro nome' })
      expect(again.status).toBe(200)
      expect(again.body.name).toBe('Outro nome')
      expect(again.body.searchRadiusKm).toBe(120)
      await app.close()
    })

    it('upsert invalida o feed do próprio candidato e só os rankings das vagas afetadas', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()
      const { getRedisClient } = await import('../../src/infrastructure/database/redis')
      const { prisma } = await import('../../src/infrastructure/database/prisma')
      const { createCompany, createJob, createSwipe } = await import('../helpers/factories')
      const token = await loginAsCandidate(app)
      const created = await supertest(app.server).put('/candidates/me').set('Authorization', `Bearer ${token}`).send(validBody)
      const candidateId = created.body.id as string

      const company = await createCompany()
      const recruiterUser = await createUser({ role: 'RECRUITER', email: `rec-${Date.now()}@test.com` })
      const rec = await prisma.recruiterProfile.create({ data: { userId: recruiterUser.id, companyId: company.id } })
      const swiped = await createJob(company.id, rec.id, { professionId: 'designer' })
      const poolJob = await createJob(company.id, rec.id, { professionId: 'backend-dev' })
      const unrelated = await createJob(company.id, rec.id, { professionId: 'chef' })
      await createSwipe(candidateId, swiped.id)

      const redis = getRedisClient()
      await redis.set(`feed:${candidateId}`, '[]', 'EX', 60)
      for (const j of [swiped, poolJob, unrelated]) await redis.set(`ranking:${j.id}`, '[]', 'EX', 60)

      const res = await supertest(app.server).put('/candidates/me').set('Authorization', `Bearer ${token}`).send({ ...validBody, skills: ['nodejs', 'go'] })
      expect(res.status).toBe(200)
      expect(await redis.get(`feed:${candidateId}`)).toBeNull()
      expect(await redis.get(`ranking:${swiped.id}`)).toBeNull() // vaga que ele swipou
      expect(await redis.get(`ranking:${poolJob.id}`)).toBeNull() // vaga da profissão dele (pool sem swipe)
      expect(await redis.get(`ranking:${unrelated.id}`)).not.toBeNull() // não tem relação com ele
      await app.close()
    })

    it('200 e searchRadiusKm: 30 quando enviado no body', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsCandidate(app)
      const response = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validBody, searchRadiusKm: 30 })

      expect(response.status).toBe(200)
      expect(response.body.searchRadiusKm).toBe(30)

      await app.close()
    })

    it('200 e salaryExpectation: 8000 quando enviado no body', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsCandidate(app)
      const response = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validBody, salaryExpectation: 8000 })

      expect(response.status).toBe(200)
      expect(response.body.salaryExpectation).toBe(8000)

      await app.close()
    })

    it('403 para usuário com role RECRUITER', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsRecruiter(app)
      const response = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send(validBody)

      expect(response.status).toBe(403)

      await app.close()
    })

    it('400 quando name está ausente (Zod validation)', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsCandidate(app)
      const { name: _name, ...bodyWithoutName } = validBody
      const response = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send(bodyWithoutName)

      expect(response.status).toBe(400)

      await app.close()
    })

    it('200 em ambas as chamadas — upsert idempotente', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const email = `idempotent-${Date.now()}@test.com`
      const token = await loginAsCandidate(app, email)

      const first = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send(validBody)

      const second = await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validBody, name: 'Updated Name' })

      expect(first.status).toBe(200)
      expect(second.status).toBe(200)
      expect(second.body.name).toBe('Updated Name')

      await app.close()
    })
  })

  // ── GET /candidates/me ────────────────────────────────────────────────

  describe('GET /candidates/me', () => {
    it('200 e perfil para CANDIDATE que possui perfil', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsCandidate(app)

      // Primeiro cria o perfil via PUT
      await supertest(app.server)
        .put('/candidates/me')
        .set('Authorization', `Bearer ${token}`)
        .send(validBody)

      const response = await supertest(app.server)
        .get('/candidates/me')
        .set('Authorization', `Bearer ${token}`)

      expect(response.status).toBe(200)
      expect(response.body).toHaveProperty('id')
      expect(response.body.name).toBe('Test Candidate')

      await app.close()
    })

    it('404 quando CANDIDATE ainda não possui perfil', async () => {
      const app = await buildApp({ testing: true })
      await app.ready()

      const token = await loginAsCandidate(app)
      const response = await supertest(app.server)
        .get('/candidates/me')
        .set('Authorization', `Bearer ${token}`)

      expect(response.status).toBe(404)

      await app.close()
    })
  })
})
