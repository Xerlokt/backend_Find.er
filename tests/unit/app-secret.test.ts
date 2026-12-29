import { createHmac } from 'crypto'

const load = () => ({
  secret: require('../../src/application/config/app-secret') as typeof import('../../src/application/config/app-secret'),
  unlock: require('../../src/application/utils/unlock-token') as typeof import('../../src/application/utils/unlock-token'),
  email: require('../../src/application/use-cases/auth/email-code') as typeof import('../../src/application/use-cases/auth/email-code'),
})

describe('app secret (injetado pela composição)', () => {
  beforeEach(() => jest.resetModules())

  it('sem configuração: falha explicitamente em vez de usar segredo vazio', () => {
    const { unlock, email } = load()
    expect(() => unlock.encodeUnlockToken('cand', 'job')).toThrow('App secret not configured')
    expect(() => unlock.decodeUnlockToken('x'.repeat(60), 'job')).toThrow('App secret not configured')
    expect(() => email.hashCode('u1', '123456')).toThrow('App secret not configured')
  })

  it.each([undefined, ''])('configureAppSecret(%p) é rejeitado', (value) => {
    expect(() => load().secret.configureAppSecret(value)).toThrow('JWT_SECRET')
  })

  it('mantém o formato do hash do código de email', () => {
    const { secret, email } = load()
    secret.configureAppSecret('test-secret')
    expect(email.hashCode('u1', '123456')).toBe(createHmac('sha256', 'test-secret').update('u1:123456').digest('hex'))
  })
})
