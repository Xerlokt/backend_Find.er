import { MessageRateLimiter } from '../../src/infrastructure/http/message-rate-limiter'

describe('MessageRateLimiter', () => {
  let now = 0
  const make = () => new MessageRateLimiter(2, 1000, () => now)
  beforeEach(() => { now = 10_000 })

  it('permite até o máximo por janela e recusa o excedente', () => {
    const limiter = make()
    expect([limiter.allow('u1'), limiter.allow('u1'), limiter.allow('u1')]).toEqual([true, true, false])
  })

  it('o limite é por usuário', () => {
    const limiter = make()
    limiter.allow('u1'); limiter.allow('u1')
    expect(limiter.allow('u2')).toBe(true)
  })

  it('janela deslizante: libera quando os envios antigos saem da janela; recusas não contam', () => {
    const limiter = make()
    limiter.allow('u1')
    now += 600
    limiter.allow('u1')
    expect(limiter.allow('u1')).toBe(false)
    now += 400 // o primeiro envio saiu da janela
    expect(limiter.allow('u1')).toBe(true)
    expect(limiter.allow('u1')).toBe(false)
  })

  it('descarta usuários ociosos para não crescer sem limite', () => {
    const limiter = make()
    limiter.allow('u1'); limiter.allow('u2')
    now += 2000
    limiter.allow('u3')
    expect(limiter.trackedUsers()).toBe(1)
  })
})
