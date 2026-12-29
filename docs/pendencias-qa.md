# Pendências pós-revisão de QA (28/12/2026)

Estado: revisão completa feita; itens críticos (1–6), altos (7–13) e médios (14–20) corrigidos e commitados
(`4f8c8fd`, já no `origin/main`). Testes: 270 unitários + 235 de integração passando.
Este documento lista o que ficou para fazer.

## 1. Fazer antes de qualquer deploy

- [ ] **Aplicar as 3 migrations** no banco de dev e no de produção (`npx prisma migrate deploy`):
  - `20261228000000_add_scale_indexes` (4 índices do schema que nunca tiveram migration)
  - `20261228010000_lowercase_user_emails`
  - `20261228020000_job_deactivation_reason`
- [ ] **Trocar a senha do admin antigo**: ela continua no histórico do git (arquivos `seed-admin.*`).
  Se o repositório for público ou compartilhado, só reescrever o histórico a remove de fato.
  Para criar admin novo: `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed:admin` (senha com 12+ caracteres).
- [ ] **Compra simulada de créditos falha aberta**: `POST /credits/purchase` só é barrada se `NODE_ENV === 'production'`.
  Se o deploy esquecer essa variável, qualquer recrutador gera créditos de graça. Trocar para liberar só quando
  `NODE_ENV` for `development`/`test` ou `ALLOW_SIMULATED_PURCHASE=true`
  (`src/application/use-cases/credits/purchase-credits.use-case.ts`). Idealmente, integrar o gateway de pagamento real.
- [ ] **Configurar variáveis no deploy**:
  - `TRUST_PROXY` (IPs/CIDRs do proxy ou `uniquelocal`; número como `1` não é mais aceito desde o Fastify 5.12) — sem isso o rate limit enxerga o IP do proxy e bloqueia todos juntos.
  - `SMTP_HOST` e demais — em produção sem SMTP o cadastro responde 502 (o código não é mais impresso no log).
  - `ALLOWED_ORIGINS`, `PUBLIC_URL`, `GOOGLE_CLIENT_ID`.
- [ ] **Avisar o front do recrutador**: o desbloqueio agora só aceita o `unlockToken` do ranking (candidateId cru dá 404);
  o WebSocket do chat aceita `?token=<accessToken>`.
- [ ] **Copiar para o seu `.env`** as variáveis novas do `.env.example`: `NEO4J_URI_TEST`, `NEO4J_USER_TEST`,
  `NEO4J_PASSWORD_TEST`, `TRUST_PROXY`, `ALLOW_SIMULATED_PURCHASE`.

## 2. Falhas conhecidas, ainda não corrigidas

- [ ] **Login com rate limit só por IP**: não protege contra brute force distribuído contra uma conta, e usuários atrás
  do mesmo NAT se bloqueiam. Considerar limite por email (exige rodar o limite após o parse do body).
- [ ] **Chat em memória**: o `ConnectionRegistry` só vale para uma instância. Para escalar, usar Redis pub/sub.
  Também não há rate limit de mensagens no WebSocket nem checagem de `isActive`/`expiresAt` do chat.
- [ ] **Paginação de mensagens do chat** ordena só por `createdAt` (mesmo problema de desempate que o feed tinha;
  adicionar `id` na ordenação em `chat.repository.ts`).
- [ ] **Feed não é ordenado por fit-score**: ordena por `createdAt` e só anota o score. Decisão de produto: ordenar
  exige buscar e pontuar um conjunto maior no Neo4j (e candidato não é filtrado por raio/modalidade).
- [ ] **Push com o conteúdo da mensagem em claro** para o Expo (avaliar enviar só "nova mensagem").
- [ ] **Upload local em disco** (`/uploads`): não escala e some em redeploy sem volume; trocar por S3. Arquivo órfão se o
  insert no banco falhar; limite de 8 fotos tem corrida (contagem e inserção separadas).
- [ ] **Vagas antigas expiradas** (antes da migration de `deactivationReason`) ficam sem motivo e não reativam pela data.
- [ ] **Cadastro**: a resposta `409 Email already in use` permite enumerar emails; recadastrar o mesmo email dentro de
  10 min agora dá 409 (usar o fluxo de trocar email).
- [ ] **Login com email inexistente** faz busca sem índice (fallback case-insensitive). Se a base crescer, normalizar
  tudo e remover o fallback (ou índice em `lower(email)` com query raw).

## 3. Qualidade e manutenção

- [ ] `npm audit` aponta 14 vulnerabilidades (2 críticas, 7 altas; ex.: `zod`, `ws`). Rodar `npm audit fix` e retestar.
- [ ] **Jest**: `ts-jest` 29 com Jest 30 (combinação não suportada) e warning ao carregar `jest.config.ts`.
  Adicionar `--forceExit` ao script `test:integration` (a suíte pode travar sem ele; leva ~6 min por causa do bcrypt).
- [ ] **CLAUDE.md desatualizado**: cita Fastify 4 / Jest 29; o `package.json` tem Fastify 5, Jest 30, Prisma 7, zod 4.
- [ ] `JWT_REFRESH_SECRET` é exigida no boot mas nenhum código a usa.
- [ ] **Código morto/duplicado**: `ChatService.getMessages`/`listChats`, `AdjustCompanyCreditsUseCase` e
  `CompanyController.adjustCredits`, `src/placeholder.ts`, `rankings: []` em `GET /jobs/:id`. O `try/catch` de
  `DomainError` repetido em todo controller (o `errorHandler` já faz isso).
- [ ] **Comentários desatualizados** (ex.: "RED stub: throws until 16-02" em `get-ranking.use-case.ts`).
- [ ] `unlock-token.ts` e `email-code.ts` (camada `application`) leem `process.env` direto; mover para configuração injetada.
- [ ] Taxonomia: `professionId` e `skills` de vagas/candidatos não são validados contra o grafo.
- [ ] Faltam testes: WebSocket real (conexão, fechar durante a verificação), concorrência no swipe, fluxo Google
  ponta a ponta com `email_verified` falso.

## 4. Como rodar os testes (lembrete)

- Subir containers: `docker compose up -d postgres_test redis_test neo4j_test` (testes não usam os de dev).
- Unitários: `npx jest tests/unit --runInBand`
- Integração: `npx jest tests/integration --runInBand --forceExit --testTimeout=30000 > log.txt 2>&1`
  (não filtrar com pipe/grep: esconde o progresso). Postgres de teste 5433, Redis 6380, Neo4j de teste 7688.
