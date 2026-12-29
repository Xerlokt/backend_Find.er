import { NodemailerAdapter } from '../../src/adapters/services/nodemailer.adapter'

describe('NodemailerAdapter sem SMTP_HOST', () => {
  const original = { NODE_ENV: process.env.NODE_ENV, SMTP_HOST: process.env.SMTP_HOST }
  let logSpy: jest.SpyInstance
  let errorSpy: jest.SpyInstance

  beforeEach(() => {
    delete process.env.SMTP_HOST
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>
    for (const [k, v] of Object.entries(original)) {
      if (v === undefined) delete env[k]
      else env[k] = v
    }
    logSpy.mockRestore()
    errorSpy.mockRestore()
  })

  const allOutput = () =>
    [...logSpy.mock.calls, ...errorSpy.mock.calls].map((c) => c.join(' ')).join('\n')

  it('em production lança erro e NÃO imprime o código', async () => {
    ;(process.env as Record<string, string>).NODE_ENV = 'production'
    await expect(new NodemailerAdapter().sendVerificationCode('a@x.com', '123456', 10)).rejects.toThrow(/SMTP/)
    expect(allOutput()).not.toContain('123456')
    expect(allOutput()).toMatch(/SMTP/)
  })

  it.each([undefined, '', 'staging', 'prod'])('NODE_ENV=%p falha fechado: lança e NÃO imprime o código', async (value) => {
    const env = process.env as Record<string, string | undefined>
    if (value === undefined) delete env.NODE_ENV
    else env.NODE_ENV = value
    await expect(new NodemailerAdapter().sendVerificationCode('a@x.com', '123456', 10)).rejects.toThrow(/SMTP/)
    expect(allOutput()).not.toContain('123456')
  })

  it('em development mantém o comportamento: imprime o código e não lança', async () => {
    ;(process.env as Record<string, string>).NODE_ENV = 'development'
    await expect(new NodemailerAdapter().sendVerificationCode('a@x.com', '123456', 10)).resolves.toBeUndefined()
    expect(allOutput()).toContain('123456')
  })

  it('em test mantém o comportamento: imprime o código e não lança', async () => {
    ;(process.env as Record<string, string>).NODE_ENV = 'test'
    await expect(new NodemailerAdapter().sendVerificationCode('a@x.com', '654321', 10)).resolves.toBeUndefined()
    expect(allOutput()).toContain('654321')
  })
})
