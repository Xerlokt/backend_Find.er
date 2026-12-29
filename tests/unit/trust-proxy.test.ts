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
  it('número (hops) é recusado na inicialização: o Fastify 5.12 ignoraria em silêncio', () => {
    expect(() => resolveTrustProxy('1')).toThrow(/TRUST_PROXY/)
    expect(() => resolveTrustProxy('2')).toThrow(/TRUST_PROXY/)
  })
  it("'0' equivale a desligado", () => {
    expect(resolveTrustProxy('0')).toBe(false)
  })
  it('aceita os nomes pré-definidos de redes', () => {
    expect(resolveTrustProxy('uniquelocal')).toEqual(['uniquelocal'])
  })
  it('lista de IPs/CIDRs separada por vírgula', () => {
    expect(resolveTrustProxy('10.0.0.0/8, 172.16.0.0/12')).toEqual(['10.0.0.0/8', '172.16.0.0/12'])
  })
})
