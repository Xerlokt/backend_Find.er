/**
 * Lê TRUST_PROXY para o `trustProxy` do Fastify. Atrás de proxy/load balancer, sem isso `request.ip`
 * é o IP do proxy e o rate limit (por IP) bloqueia todos os usuários juntos.
 * Valores: vazio/false/0 = desligado | true = confia na cadeia toda | lista de IPs/CIDRs ou
 * loopback/linklocal/uniquelocal.
 * Número de hops não é aceito: o Fastify (>= 5.12) deixou de confiar por contagem porque ela não valida
 * quem está do outro lado da conexão e permite forjar X-Forwarded-For.
 */
export function resolveTrustProxy(raw: string | undefined): boolean | string[] {
  const value = raw?.trim()
  if (!value || value === 'false' || value === '0') return false
  if (value === 'true') return true
  if (/^\d+$/.test(value)) {
    throw new Error(
      `TRUST_PROXY=${value} (contagem de proxies) não é mais suportado. ` +
        'Informe os IPs/CIDRs do proxy (ex.: 10.0.0.0/8) ou uniquelocal.',
    )
  }
  return value.split(',').map((v) => v.trim()).filter(Boolean)
}
