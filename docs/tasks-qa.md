# Tasks de QA (29/12/2026)

Origem: `pendencias-qa.md`, conferido contra o código no commit `4f8c8fd`.
Linha de base: `tsc` limpo, 275 testes unitários passando. Integração não rodada (Docker desligado).

## Achados da conferência (além do documento)

- `npm audit` aponta **44** vulnerabilidades (3 críticas, 21 altas), não 14.
- `seed-admin.cjs` e `seed-admin.mjs` já tinham saído do git em `4f8c8fd`; restavam só cópias locais ignoradas
  (apagadas na T12). A senha continua no histórico, como o documento diz.
- `scripts/seed-candidates.ts` também usa a mesma senha antiga, fixa (bcrypt com salt 10, abaixo da regra de 12).
- Código morto confirmado: `CompanyController.adjustCredits` e `ChatService.getMessages/listChats`.
  A rota admin de créditos usa o `AdminController` e **continua viva**.

## Onda 1 (em paralelo, arquivos separados)

| Agente | Tasks | Prioridade |
|---|---|---|
| A. Segurança | T1 compra simulada falha fechada; T2 limite de login por email; T3 remover `JWT_REFRESH_SECRET`; T4 `unlock-token`/`email-code` sem `process.env` | Alta |
| B. Chat | T5 desempate na paginação; T6 rate limit de mensagens no WebSocket; T7 checar `isActive`/`expiresAt`; T8 código morto do chat | Alta/Média |
| C. Empresa | T9 corrida no limite de 8 fotos; T10 arquivo órfão no upload; T11 código morto (`adjustCredits`, `placeholder.ts`) | Média |
| D. Seeds e docs | T12 apagar seeds com senha fixa; T13 senha do seed de candidatos via env; T14 atualizar `CLAUDE.md` | Alta |
| E. Testes | T15 concorrência no swipe; T16 Google com `email_verified` falso; T17 WebSocket real | Média |

## Onda 2 (sequencial, depois da onda 1)

| Agente | Tasks |
|---|---|
| F. Limpeza | T18 remover `try/catch` de `DomainError` repetido nos controllers; T19 comentários desatualizados |
| G. Dependências | T20 `npm audit`; T21 Jest/ts-jest e `--forceExit` |

Por último, QA final: `tsc`, unitários e integração completos.

## Precisa de você (nenhum agente faz)

- Aplicar as 3 migrations em dev e produção.
- Trocar a senha do admin nos bancos onde ela foi criada; decidir sobre reescrever o histórico do git.
- Configurar `TRUST_PROXY`, `SMTP_*`, `ALLOWED_ORIGINS`, `PUBLIC_URL`, `GOOGLE_CLIENT_ID` no deploy.
- Atualizar o seu `.env` e avisar o front do recrutador.
- Integrar gateway de pagamento.

## Precisa de decisão de produto ou infraestrutura

- Feed ordenado por fit-score.
- Push sem o conteúdo da mensagem.
- `409 Email already in use` (enumeração de emails).
- Redis pub/sub no chat; uploads no S3.
- Validar `professionId`/`skills` contra o grafo (pode rejeitar o que o front envia hoje).
- Backfill de `deactivationReason` em vagas antigas (pode marcar como expirada uma vaga fechada à mão).
- `rankings: []` em `GET /jobs/:id`: há teste e possivelmente front dependendo do campo.
- Email inexistente no login sem índice (só relevante se a base crescer).

## Resultado da onda 1 (29/12/2026)

T1 a T17 concluídas. `tsc` limpo, 309 unitários passando. Integração completa: 255/257; as 2 falhas eram um bug
real (T26), corrigido, e as suítes de swipe, chat, recrutador e créditos foram rodadas de novo (82/82).

| Task nova | Descrição | Estado |
|---|---|---|
| T22 | Access token do WebSocket (`?token=`) aparece nos logs | onda 2 (F) |
| T23 | LIKEs simultâneos em vagas diferentes perdem atualização dos pesos | onda 2 (F) |
| T24 | Sem `NODE_ENV` e sem SMTP, o código de email vai para o log | onda 2 (F) |
| T25 | WebSocket sem `maxPayload` (padrão de 100 MiB) | onda 2 (F) |
| T26 | LIKEs simultâneos iguais respondiam 409 (corrida na criação do chat) | corrigido |

Também na onda 2 (F): `SEED_CANDIDATE_PASSWORD` no `.env.example`; README (TypeScript 5 e `JWT_REFRESH_SECRET`).

Aguardando decisão: `GET /chats` não devolve `chatId`/`otherParticipantName` prometidos em `docs/fase-08-chat.md`.

## Resultado da onda 2 e QA final (29/12/2026)

T18 a T25, T27, T20 e T21 concluídas. QA final: `tsc` limpo, 323 unitários e 270 de integração passando.
`npm audit`: de 44 para 22 (0 críticas, 4 altas, 18 moderadas); em produção restam 4 altas, da CLI do Prisma.

### Atenção antes do deploy

- **Node 22 ou superior**: `content-disposition` 3 (via `@fastify/static` 11) declara `>=22`; `CLAUDE.md` e README
  ainda citam Node 20. Testado só no Node 24.
- **`TRUST_PROXY` numérico não é mais aceito** (a aplicação não sobe): usar IP/CIDR do proxy ou `uniquelocal`.
- **`NODE_ENV=development` no `.env` local**: sem ele a compra simulada responde 501 e, sem SMTP, o envio de email falha.
- O front precisa tratar `RATE_LIMITED`, `CHAT_INACTIVE` e `CHAT_EXPIRED` no WebSocket.
- `company.test.ts` falhou uma vez com `Connection is closed` (Redis) e não repetiu: tratar como intermitente.
