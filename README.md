# Inimigos do Gol

Sistema de gestão e consulta do futebol society do grupo, organizado conforme a [arquitetura](ARQUITETURA.md), as [regras de negócio](REGRAS_DE_NEGOCIO.md) e o [roadmap](ROADMAP.md).

## Desenvolvimento local

Requisitos: Node.js 24 LTS e pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

| Serviço | Endereço local |
|---|---|
| Site público | http://127.0.0.1:5173 |
| Gestão | http://127.0.0.1:5174 |
| API (health check) | http://127.0.0.1:3000/api/health |

Os dois frontends encaminham `/api` à mesma API durante o desenvolvimento. O banco é criado em `data/inimigos-do-gol.sqlite`, com migrações automáticas na inicialização da API. Para alterar as configurações, copie `apps/api/.env.example` para `apps/api/.env`. Caso altere a porta da API, ajuste também a variável de ambiente `API_PROXY_TARGET` ao iniciar o frontend.

## Verificação

```sh
pnpm exec playwright install chromium
pnpm check
```

`check` executa lint, verificação TypeScript, Vitest, build e Playwright. Os testes de navegador usam os builds locais e os servidores Vite de desenvolvimento em portas reservadas (3100, 4173, 4174, 4183 e 4184), com banco separado em `data/e2e.sqlite`.

Os builds são gerados em `apps/web/dist/public`, `apps/web/dist/admin` e `apps/api/dist`. A API compilada pode ser executada com `pnpm --filter @idg/api start`. O GitHub Actions gera um pacote Linux x86-64 da API com o código compilado, as migrações e as dependências de produção. Antes de compactá-lo, verifica se os links das dependências permanecem dentro do pacote e testa a migração diretamente nele. A configuração de implantação e autenticação segue as etapas previstas no roadmap.

Para gerar uma migração após modificar o esquema Drizzle, execute `pnpm db:generate`, revise e versione os arquivos em `apps/api/drizzle`, então execute `pnpm db:migrate`.

## Identidade visual

O escudo IDG combina a sigla do grupo, listras esportivas e contorno em lima. A paleta parte de verde-floresta (`#132C25`), verde-quadra (`#24503D`), lima (`#CBE564`) e branco quente (`#F4F5EF`). Barlow Condensed é usada nos títulos e Inter no conteúdo. As fontes são servidas localmente pelo build. Ambas as interfaces compartilham escudo, navegação, botões, cartões e estilos responsivos.

As interfaces da fundação contêm a estrutura de navegação. O banco inicial contém a configuração de divulgação de troféus, desabilitada por padrão. As funcionalidades esportivas e o login administrativo serão implementados na etapa 2 e nas entregas subsequentes.
