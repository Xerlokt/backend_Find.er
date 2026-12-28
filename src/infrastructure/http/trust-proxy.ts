/**
 * Lê TRUST_PROXY para o `trustProxy` do Fastify. Atrás de proxy/load balancer, sem isso `request.ip`
 * é o IP do proxy e o rate limit (por IP) bloqueia todos os usuários juntos.
 * Valores: vazio/false = desligado | true = confia na cadeia toda | N = N hops | lista de IPs/CIDRs.
 */
export function resolveTrustProxy(raw: string | undefined): boolean | number | string[] {
  const value = raw?.trim()
  if (!value || value === 'false') return false
  if (value === 'true') return true
  if (/^\d+$/.test(value)) return Number(value)
  return value.split(',').map((v) => v.trim()).filter(Boolean)
}
