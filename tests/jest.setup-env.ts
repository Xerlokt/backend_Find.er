import 'dotenv/config'

// Redirect to test DB before any module (including Prisma singleton) is loaded
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST!

// Set Redis test URL — overridden in setup.ts to use redis_test (port 6380)
// Fallback ensures tests that don't import setup.ts don't fail on missing env var
if (!process.env.REDIS_URL_TEST) {
  process.env.REDIS_URL_TEST = 'redis://localhost:6380'
}

// Neo4j de TESTE (docker compose: neo4j_test, porta 7688). Os testes de recomendação apagam o grafo inteiro,
// então nunca podem usar o Neo4j de dev (7687).
process.env.NEO4J_URI_TEST = process.env.NEO4J_URI_TEST ?? 'bolt://localhost:7688'
process.env.NEO4J_URI = process.env.NEO4J_URI_TEST
process.env.NEO4J_USER = process.env.NEO4J_USER_TEST ?? 'neo4j'
process.env.NEO4J_PASSWORD = process.env.NEO4J_PASSWORD_TEST ?? 'jobtinder_test'
