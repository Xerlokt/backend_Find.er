import '../helpers/setup'
import supertest from 'supertest'
import bcrypt from 'bcryptjs'
import { buildApp } from '../../src/app'
import { prisma } from '../../src/infrastructure/database/prisma'
import { createUser, createCandidate, createCompany, createJob } from '../helpers/factories'

type App = Awaited<ReturnType<typeof buildApp>>

// Abaixo do rate limit de /swipes (30/min por IP)
const PARALLEL = 8

async function setup(app: App) {
  const company = await createCompany()
  const recUser = await createUser({ role: 'RECRUITER', passwordHash: await bcrypt.hash('password123', 12) })
  const recruiter = await prisma.recruiterProfile.create({ data: { userId: recUser.id, companyId: company.id } })
  const job = await createJob(company.id, recruiter.id)
  const { user, profile } = await createCandidate()
  const login = await supertest(app.server).post('/auth/login').send({ email: user.email, password: 'password123' })
  return { job, profile, token: login.body.accessToken as string }
}

function swipe(app: App, token: string, jobId: string, direction: 'LIKE' | 'DISLIKE') {
  return supertest(app.server)
    .post('/swipes')
    .set('Authorization', `Bearer ${token}`)
    .send({ jobId, direction })
}

describe('Concorrência no swipe', () => {
  let app: App

  beforeEach(async () => {
    app = await buildApp({ testing: true })
    // escuta antes: requisições paralelas não podem disputar o listen(0) do supertest
    await app.listen({ port: 0, host: '127.0.0.1' })
  })

  afterEach(async () => {
    await app.close()
  })

  it('LIKEs simultâneos iguais: todos 201 com o mesmo chatId, 1 swipe, 1 chat, peso contado 1 vez', async () => {
    const { job, profile, token } = await setup(app)

    const responses = await Promise.all(
      Array.from({ length: PARALLEL }, () => swipe(app, token, job.id, 'LIKE')),
    )

    // o LIKE repetido é idempotente (mesmo contrato do retry em chat-recovery.test.ts)
    expect(responses.map((r) => r.status)).toEqual(Array(PARALLEL).fill(201))
    const chats = await prisma.chat.findMany({ where: { candidateId: profile.id, jobId: job.id } })
    expect(chats).toHaveLength(1)
    expect(new Set(responses.map((r) => r.body.chatId))).toEqual(new Set([chats[0].id]))
    expect(await prisma.swipe.count({ where: { candidateId: profile.id, jobId: job.id } })).toBe(1)
    const weights = await prisma.candidateWeights.findUnique({ where: { candidateId: profile.id } })
    expect(weights!.likeCount).toBe(1)
  })

  it('DISLIKEs simultâneos iguais: um 201, o resto 409 DUPLICATE_SWIPE, sem chat', async () => {
    const { job, profile, token } = await setup(app)

    const responses = await Promise.all(
      Array.from({ length: PARALLEL }, () => swipe(app, token, job.id, 'DISLIKE')),
    )

    expect(responses.map((r) => r.status).sort()).toEqual([201, ...Array(PARALLEL - 1).fill(409)])
    for (const r of responses.filter((x) => x.status === 409)) {
      expect(r.body.code).toBe('DUPLICATE_SWIPE')
    }
    expect(await prisma.swipe.count({ where: { candidateId: profile.id, jobId: job.id } })).toBe(1)
    expect(await prisma.chat.count({ where: { candidateId: profile.id, jobId: job.id } })).toBe(0)
  })

  it.each([
    ['sem registro de pesos', 0],
    ['com registro de pesos', 3],
  ])('LIKEs simultâneos em vagas diferentes (%s): nenhuma atualização de peso se perde', async (_label, previousLikes) => {
    const { job, profile, token } = await setup(app)
    const others = await Promise.all(
      Array.from({ length: PARALLEL - 1 }, () => createJob(job.companyId, job.recruiterId)),
    )
    if (previousLikes > 0) {
      await prisma.candidateWeights.create({ data: { candidateId: profile.id, likeCount: previousLikes } })
    }

    const responses = await Promise.all([job, ...others].map((j) => swipe(app, token, j.id, 'LIKE')))

    expect(responses.map((r) => r.status)).toEqual(Array(PARALLEL).fill(201))
    const weights = await prisma.candidateWeights.findUnique({ where: { candidateId: profile.id } })
    expect(weights!.likeCount).toBe(previousLikes + PARALLEL)
    const sum = weights!.professionWeight + weights!.skillsWeight + weights!.locationWeight +
      weights!.modalityWeight + weights!.salaryWeight
    expect(sum).toBeCloseTo(1.0, 8)
  })

  it('LIKE e DISLIKE simultâneos: vale uma direção só, e só existe chat se ela for LIKE', async () => {
    const { job, profile, token } = await setup(app)
    const directions = Array.from({ length: PARALLEL }, (_, i) => (i % 2 === 0 ? 'LIKE' : 'DISLIKE') as 'LIKE' | 'DISLIKE')

    const responses = await Promise.all(directions.map((d) => swipe(app, token, job.id, d)))

    const swipes = await prisma.swipe.findMany({ where: { candidateId: profile.id, jobId: job.id } })
    expect(swipes).toHaveLength(1)
    const winner = swipes[0].direction
    responses.forEach((r, i) => {
      if (directions[i] !== winner) {
        expect(r.status).toBe(409)
      } else if (winner === 'LIKE') {
        expect(r.status).toBe(201)
      } else {
        expect([201, 409]).toContain(r.status)
      }
    })
    expect(await prisma.chat.count({ where: { candidateId: profile.id, jobId: job.id } }))
      .toBe(winner === 'LIKE' ? 1 : 0)
  })
})
