# Roteiro de vídeo — Find.er (LinkedIn / portfólio)

**Duração alvo:** ~2 min (LinkedIn performa bem entre 60 e 120 s)
**Formato:** tela dividida (celular à esquerda, site do recrutador à direita) + voz em off sua. Legendas embutidas obrigatórias (a maioria assiste sem som).
**Tom:** direto, técnico sem jargão no começo, jargão só na parte de arquitetura.

> Antes de gravar: suba o backend (`docker compose up -d` + `npm run dev`), rode `npm run seed:candidates` (exige `SEED_CANDIDATE_PASSWORD` com 12+ caracteres) para o ranking ter gente, e abra o app (`npm run candidate`) e o site (`npm run recruiter`).

---

## Cena 1 — Gancho (0:00–0:10)

**Imagem:** close no celular, dedo arrastando cards de vaga para a direita/esquerda. Corte rápido para o ranking de candidatos no site.

**Narração:**
> "E se procurar emprego fosse tão simples quanto um swipe, e contratar fosse ver quem realmente combina com a vaga? Eu construí isso do zero: o Find.er."

**Texto na tela:** `Find.er — vagas no estilo swipe, com match por grafo`

---

## Cena 2 — O problema e a ideia (0:10–0:25)

**Imagem:** logo + os dois produtos lado a lado (app do candidato / site do recrutador).

**Narração:**
> "O Find.er tem dois produtos que falam com o mesmo backend: um app mobile para o candidato e um site para a empresa. O candidato desliza pelas vagas. A empresa vê um ranking de quem tem mais fit com cada vaga."

**Texto na tela:** `📱 App do candidato (React Native + Expo)` · `💼 Site da empresa (React + Vite)`

---

## Cena 3 — Lado do candidato (0:25–0:50)

**Imagem (gravação de tela do app):**
1. Cadastro + código de 6 dígitos por email
2. Onboarding: profissão, skills, salário, raio de busca
3. Teste DISC (4 perguntas)
4. Feed de cards com **% de afinidade**, distância e skills
5. Swipe direita (curtir) e esquerda (descartar)

**Narração:**
> "O candidato monta o perfil, faz um teste de personalidade DISC e já cai num feed de vagas. Cada card mostra a afinidade com o perfil dele, calculada em tempo real. Curtiu? É silencioso: a empresa é quem decide chamar."

**Texto na tela:** `Afinidade calculada por perfil × vaga`

---

## Cena 4 — Lado da empresa (0:50–1:20)

**Imagem (gravação do site):**
1. Cadastro da empresa digitando o CNPJ → aparecem razão social e situação (consulta na Receita)
2. Criar vaga
3. Ranking de candidatos com % de fit, `matchingSkills` e motivos
4. Candidatos que curtiram: perfil completo. Candidatos que não curtiram: **censurados** (🔒)
5. Clicar em "desbloquear" → saldo de créditos cai na navbar → abre o chat
6. Aba estatísticas: viram / likes / taxa de like por vaga

**Narração:**
> "A empresa se cadastra com CNPJ, validado direto na Receita. Ao criar a vaga, já vê o ranking de candidatos por fit, com os motivos do match. Quem curtiu a vaga aparece completo. Quem ainda não curtiu aparece censurado: dá para ver as skills que batem, mas não a identidade. Para falar com essa pessoa, a empresa desbloqueia com créditos, e o chat abre em tempo real."

**Texto na tela:** `Ranking de fit · Perfis censurados · Desbloqueio por créditos`

---

## Cena 5 — O coração: o fit score (1:20–1:40)

**Imagem:** diagrama simples do grafo Neo4j (`SQL → PostgreSQL`, `React → JavaScript`) e a tabela de pesos aparecendo.

**Narração:**
> "O diferencial está no motor de recomendação. Eu modelei profissões e skills como um grafo no Neo4j. Se a vaga pede PostgreSQL e o candidato sabe SQL, o sistema reconhece a adjacência, com um desconto por distância. O score final de 0 a 100 combina skills, profissão, localização, modalidade e salário, com um bônus opcional do perfil DISC que nunca penaliza ninguém."

**Texto na tela:** `Skills 35% · Profissão 30% · Local 20% · Modalidade 10% · Salário 5% · DISC +bônus`

---

## Cena 6 — Engenharia por baixo (1:40–1:55)

**Imagem:** estrutura de pastas (`domain / application / adapters / infrastructure`), terminal rodando `npm test` e `npm run check:deps` verdes.

**Narração:**
> "Por baixo: Node, TypeScript, Fastify, PostgreSQL com Prisma, Neo4j, Redis e WebSocket. Clean Architecture em quatro camadas, com a regra de dependência verificada automaticamente. Desenvolvido com TDD, testes de integração contra banco real, créditos e swipes em transações atômicas, rate limiting, JWT com refresh rotativo e verificação de email."

**Texto na tela:** `Node · TypeScript · Fastify · Prisma · PostgreSQL · Neo4j · Redis · Docker`

---

## Cena 7 — Fechamento / CTA (1:55–2:05)

**Imagem:** você falando para a câmera (ou logo + links).

**Narração:**
> "O código dos dois projetos está no meu GitHub, link nos comentários. Se você trabalha com produto, backend ou recomendação, vamos conversar. Valeu!"

**Texto na tela:** `GitHub: [seu link] · LinkedIn: [seu perfil]`

---

## Legenda sugerida para o post

> Construí o Find.er: uma plataforma de vagas no estilo swipe, com app mobile para candidatos e site para empresas.
>
> O que mais me orgulha é o motor de recomendação: skills e profissões modeladas como grafo no Neo4j, com fit score combinando skills adjacentes, localização, modalidade, salário e perfil DISC.
>
> Stack: Node.js, TypeScript, Fastify, PostgreSQL, Neo4j, Redis, React Native (Expo), React + Vite.
> Clean Architecture, TDD e transações atômicas para créditos e swipes.
>
> Repositórios nos comentários 👇
>
> #backend #nodejs #typescript #neo4j #reactnative #cleanarchitecture #portfolio

---

## Dicas de gravação

- **Grave em blocos** (uma cena por vez) e junte na edição; use cortes rápidos de 3–5 s para manter ritmo.
- **Zoom** nos elementos-chave: o % de afinidade, o card censurado, o contador de créditos.
- **Legendas** em fonte grande, 1–2 linhas por vez (CapCut/Descript geram automático).
- Se passar de 2 min, corte a Cena 6 para uma frase só; a Cena 5 é mais importante para quem recruta.

## Pontos a conferir antes de publicar

- **Número de testes:** o README do backend diz 94, o `PROJECT.md` diz 172. Rode `npm test` e cite o número real, se for citar.
- **Chat no site:** o README do recrutador diz que o WebSocket ainda não autentica pelo navegador (chat somente leitura no site). Se isso continuar valendo, grave o "chat em tempo real" pelo app do candidato, não pelo site.
- **Compra de créditos** é simulada (sem gateway). Se mostrar, não diga que há pagamento real.
- **Redis, learning por candidato e admin dashboard** estão no milestone v3.0; confirme no código o que já está pronto antes de citar na narração.
