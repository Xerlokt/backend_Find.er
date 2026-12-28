import '../helpers/setup' // registers beforeAll/afterAll/afterEach hooks
import { buildApp } from '../../src/app'
import supertest from 'supertest'

describe('GET /health', () => {
  it('returns 200 with status ok', async () => {
    const app = await buildApp({ testing: true })
    await app.ready()

    const response = await supertest(app.server).get('/health')

    expect(response.status).toBe(200)
    expect(response.body.status).toBe('ok')
    expect(response.headers['content-type']).toMatch(/application\/json/)

    await app.close()
  })
})

describe('Encerramento do app', () => {
  it('app.close() fecha Neo4j/Prisma/Redis e um novo app no mesmo processo continua funcionando', async () => {
    const { closeNeo4j } = await import('../../src/infrastructure/database/neo4j')
    const { prisma } = await import('../../src/infrastructure/database/prisma')

    const first = await buildApp({ testing: true })
    await first.ready()
    await first.close()
    // close é idempotente: chamar de novo (ou fechar o driver na mão) não pode lançar
    await expect(closeNeo4j()).resolves.toBeUndefined()

    const second = await buildApp({ testing: true })
    await second.ready()
    expect((await supertest(second.server).get('/health')).status).toBe(200)
    // o Prisma reconecta sozinho depois do $disconnect do onClose
    await expect(prisma.user.count()).resolves.toBeGreaterThanOrEqual(0)
    await second.close()
    await expect(prisma.user.count()).resolves.toBeGreaterThanOrEqual(0)
  })
})
