import Fastify from 'fastify'
import { loggerOptions, redactLogLine } from '../../src/infrastructure/http/log-redaction'

const SECRET = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6InUxIn0.assinatura_-123'

describe('redactLogLine', () => {
  it.each([
    `/chats/1/ws?token=${SECRET}`,
    `/chats/1/ws?a=1&token=${SECRET}&b=2`,
    `/chats/1/ws?TOKEN=${SECRET}`,
    `/chats/1/ws?%74oken=${SECRET}`, // o parser de query decodifica a chave e autentica
  ])('redige %s', (url) => {
    const out = redactLogLine(JSON.stringify({ req: { url } }))
    expect(out).not.toContain(SECRET)
    expect(out).toContain('=[REDACTED]')
    expect(() => JSON.parse(out)).not.toThrow()
  })

  it('não mexe em outros parâmetros nem em chave malformada', () => {
    const line = JSON.stringify({ req: { url: '/jobs/feed?cursor=abc&limit=5&%E0%A4%A=1' } })
    expect(redactLogLine(line)).toBe(line)
  })
})

describe('loggerOptions no Fastify', () => {
  async function logsOf(url: string) {
    const lines: string[] = []
    const app = Fastify({ logger: { ...loggerOptions, stream: { write: (line: string) => void lines.push(line) } } })
    app.get('/ok', async () => ({}))
    await app.inject({ method: 'GET', url })
    await app.close()
    return lines.join('')
  }

  it.each(['/ok', '/nao-existe'])('o token não sai no log de %s (inclusive na mensagem do 404)', async (path) => {
    const output = await logsOf(`${path}?token=${SECRET}`)
    expect(output).toContain(`${path}?token=[REDACTED]`)
    expect(output).not.toContain(SECRET)
  })
})
