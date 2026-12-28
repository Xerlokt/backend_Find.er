import { resolveTrustProxy } from '../../src/infrastructure/http/trust-proxy'

describe('resolveTrustProxy (TRUST_PROXY)', () => {
  it('sem valor ou vazio: não confia em proxy (usa o IP da conexão)', () => {
    expect(resolveTrustProxy(undefined)).toBe(false)
    expect(resolveTrustProxy('')).toBe(false)
    expect(resolveTrustProxy('false')).toBe(false)
  })
  it("'true' confia em qualquer proxy da cadeia", () => {
    expect(resolveTrustProxy('true')).toBe(true)
  })
  it('número = quantidade de proxies confiáveis (hops)', () => {
    expect(resolveTrustProxy('1')).toBe(1)
    expect(resolveTrustProxy('2')).toBe(2)
  })
  it('lista de IPs/CIDRs separada por vírgula', () => {
    expect(resolveTrustProxy('10.0.0.0/8, 172.16.0.0/12')).toEqual(['10.0.0.0/8', '172.16.0.0/12'])
  })
})
