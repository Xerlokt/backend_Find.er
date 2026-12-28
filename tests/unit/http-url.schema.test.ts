import { httpUrlSchema } from '../../src/adapters/controllers/http-url.schema'

describe('httpUrlSchema', () => {
  it.each(['https://cdn.exemplo.com/logo.png', 'http://localhost:3000/uploads/a.png'])('aceita %s', (u) => {
    expect(httpUrlSchema.safeParse(u).success).toBe(true)
  })

  it.each(['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'ftp://exemplo.com/logo.png', 'file:///etc/passwd', 'não é url'])(
    'rejeita %s',
    (u) => {
      expect(httpUrlSchema.safeParse(u).success).toBe(false)
    },
  )

  it('rejeita URL com mais de 2048 caracteres', () => {
    const longUrl = `https://exemplo.com/${'a'.repeat(2048)}`
    expect(httpUrlSchema.safeParse(longUrl).success).toBe(false)
  })
})
