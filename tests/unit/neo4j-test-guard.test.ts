import { assertTestNeo4j } from '../helpers/neo4j-setup'

describe('assertTestNeo4j — impede apagar o Neo4j de dev', () => {
  it('recusa quando NEO4J_URI_TEST não está definido', () => {
    expect(() => assertTestNeo4j({ NEO4J_URI: 'bolt://localhost:7687' })).toThrow(/NEO4J_URI_TEST/)
  })
  it('recusa quando o URI em uso não é o de teste (aponta para o de dev)', () => {
    expect(() => assertTestNeo4j({ NEO4J_URI: 'bolt://localhost:7687', NEO4J_URI_TEST: 'bolt://localhost:7688' })).toThrow(/dev/i)
  })
  it('aceita quando o URI em uso é o de teste', () => {
    expect(() => assertTestNeo4j({ NEO4J_URI: 'bolt://localhost:7688', NEO4J_URI_TEST: 'bolt://localhost:7688' })).not.toThrow()
  })
})
