import '../helpers/setup'
import { buildApp } from '../../src/app'
import supertest from 'supertest'
import bcrypt from 'bcryptjs'
import { prisma } from '../../src/infrastructure/database/prisma'
import { createUser, createCompany, createJob, createCandidate, createUnlock } from '../helpers/factories'
import { encodeUnlockToken } from '../../src/application/utils/unlock-token'

async function login(app: Awaited<ReturnType<typeof buildApp>>, email: string): Promise<string> {
  const res = await supertest(app.server).post('/auth/login').send({ email, password: 'password123' })
  return res.body.accessToken as string
}

async function setupRecruiter(app: Awaited<ReturnType<typeof buildApp>>, credits: number) {
  const company = await createCompany({ credits })
  const passwordHash = await bcrypt.hash('password123', 12)
  const user = await createUser({ role: 'RECRUITER', email: `rec-${Date.now()}@test.com`, passwordHash })
  const rec = await prisma.recruiterProfile.create({ data: { userId: user.id, companyId: company.id } })
  const job = await createJob(company.id, rec.id)
  return { company, job, token: await login(app, user.email) }
}

describe('Recuperação de chat perdido após commit', () => {
  it('unlock: desbloqueio existe sem chat -> 201 com chatId, sem cobrar de novo; depois 409', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()
    const { company, job, token } = await setupRecruiter(app, 5)
    const { profile } = await createCandidate()
    // Estado deixado por uma chamada que debitou/gravou o Unlock mas falhou ao criar o chat
    await createUnlock(company.id, profile.id, job.id)
    expect(await prisma.chat.count({ where: { candidateId: profile.id, jobId: job.id } })).toBe(0)

    const retry = await supertest(app.server)
      .post(`/jobs/${job.id}/candidates/${encodeUnlockToken(profile.id, job.id)}/unlock`)
      .set('Authorization', `Bearer ${token}`)
    expect(retry.status).toBe(201)
    expect(typeof retry.body.chatId).toBe('string')
    expect((await prisma.company.findUnique({ where: { id: company.id } }))!.credits).toBe(5) // sem nova cobrança
    expect(await prisma.chat.count({ where: { candidateId: profile.id, jobId: job.id } })).toBe(1)

    const again = await supertest(app.server)
      .post(`/jobs/${job.id}/candidates/${encodeUnlockToken(profile.id, job.id)}/unlock`)
      .set('Authorization', `Bearer ${token}`)
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('ALREADY_UNLOCKED')
    await app.close()
  })

  it('swipe: LIKE gravado sem chat -> retry do mesmo LIKE devolve chatId (201); DISLIKE depois continua 409', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()
    const { job } = await setupRecruiter(app, 0)
    const passwordHash = await bcrypt.hash('password123', 12)
    const user = await createUser({ role: 'CANDIDATE', email: `cand-${Date.now()}@test.com`, passwordHash })
    const profile = await prisma.candidateProfile.create({
      data: { userId: user.id, name: 'Cand', professionId: 'backend-dev', skills: ['nodejs'], preferredModalities: ['REMOTE'], searchRadiusKm: 50 },
    })
    const token = await login(app, user.email)
    // Swipe gravado, chat perdido
    await prisma.swipe.create({ data: { candidateId: profile.id, jobId: job.id, direction: 'LIKE' } })

    const retry = await supertest(app.server).post('/swipes').set('Authorization', `Bearer ${token}`).send({ jobId: job.id, direction: 'LIKE' })
    expect(retry.status).toBe(201)
    expect(typeof retry.body.chatId).toBe('string')
    expect(await prisma.chat.count({ where: { candidateId: profile.id, jobId: job.id } })).toBe(1)
    // like duplicado não conta nos pesos EMA
    expect(await prisma.candidateWeights.count({ where: { candidateId: profile.id } })).toBe(0)

    const other = await supertest(app.server).post('/swipes').set('Authorization', `Bearer ${token}`).send({ jobId: job.id, direction: 'DISLIKE' })
    expect(other.status).toBe(409)
    expect(other.body.code).toBe('DUPLICATE_SWIPE')
    await app.close()
  })
})
