import '../helpers/setup'
import { mkdirSync, rmSync, writeFileSync } from 'fs'
import path from 'path'
import supertest from 'supertest'
import { FastifyInstance } from 'fastify'
import { buildApp } from '../../src/app'
import { UPLOADS_DIR } from '../../src/adapters/services/local-file-storage.adapter'

const stamp = `static-test-${process.pid}`
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const file = path.join(UPLOADS_DIR, `${stamp}.png`)
const dotfile = path.join(UPLOADS_DIR, `.${stamp}`)

describe('GET /uploads — arquivos estáticos', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    app = await buildApp({ testing: true })
    await app.ready()
    mkdirSync(UPLOADS_DIR, { recursive: true })
    writeFileSync(file, PNG)
    writeFileSync(dotfile, 'x')
  })

  afterAll(async () => {
    rmSync(file, { force: true })
    rmSync(dotfile, { force: true })
    await app.close()
  })

  it('serve a imagem com o content-type e libera o uso por outra origem', async () => {
    const res = await supertest(app.server).get(`/uploads/${stamp}.png`)
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('image/png')
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin')
    expect(Buffer.compare(res.body, PNG)).toBe(0)
  })

  it.each([
    '/uploads/nao-existe.png',
    '/uploads/',
    '/uploads/../package.json',
    '/uploads/..%2fpackage.json',
    '/uploads/%2e%2e%2fpackage.json',
    '/uploads/..%5cpackage.json',
  ])('não entrega nada fora dos uploads nem lista o diretório: %s', async (url) => {
    const res = await supertest(app.server).get(url)
    expect([400, 403, 404]).toContain(res.status)
  })

  it('não serve dotfiles', async () => {
    const res = await supertest(app.server).get(`/uploads/.${stamp}`)
    expect(res.status).toBe(404)
  })
})
