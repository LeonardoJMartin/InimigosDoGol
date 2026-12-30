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

## Conta administrativa

A gestão utiliza Better Auth com cadastro público desabilitado. Configure no ambiente da API um segredo aleatório estável com pelo menos 32 caracteres (`BETTER_AUTH_SECRET`) e informe o e-mail e a senha inicial da pessoa (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, no mínimo 8 caracteres). Execute o comando uma vez por conta, usando um e-mail distinto para cada pessoa.

```sh
pnpm --filter @idg/api admin:provision
```

O comando pede o nome da pessoa administradora e usa esse nome na saudação da gestão. Em execução sem terminal interativo, forneça o nome via `ADMIN_NAME`. Após criar a conta, retire as credenciais iniciais do ambiente e preserve o segredo da sessão. Entre pela área de gestão. Em produção, configure `ADMIN_ORIGIN` com a origem HTTPS da gestão. O proxy deverá preservar o cabeçalho Host. O domínio público não tem acesso às rotas administrativas.

O cadastro esportivo é independente da conta de acesso. Fotografias enviadas pela gestão são opcionais e persistidas no banco SQLite (até 350 KB por foto no formulário), incluindo-as no backup consistente do banco. Identificadores de jogadores e partidas são permanentes.

Se a conexão cair ao cadastrar um jogador, repita **Salvar jogador** no mesmo formulário, com os mesmos dados. A gestão reutiliza o identificador do pedido. Antes de iniciar **Novo cadastro** ou recarregar a aba, confira a lista para evitar cadastrar a mesma pessoa novamente. Homônimos podem ser cadastrados separadamente.

Na gestão, selecione os nomes da lista do WhatsApp e atribua equipes e modalidade do gol para aquela partida. Salve em preparação ou confirme a escalação. Na partida confirmada, use **Placar ao vivo** para registrar gols, assistências e gols contra. Em **Partidas → Registrar resultado**, o formulário importa o placar provisório. Revise a composição efetiva, a modalidade do gol de cada equipe e o placar antes de finalizar. Se houver lançamentos ao vivo após a abertura do formulário, use **Recarregar placar ao vivo** e reaplique os ajustes necessários.

A confirmação de escalação exige jogadores ativos, inclusive após salvar a preparação. A cada confirmação, a gestão publica a força atualizada e preserva a primeira divulgação. Ao cancelar uma partida salva, confira o placar antes de confirmar. Se houver novos lançamentos durante a confirmação, o sistema interrompe o cancelamento.

Durante a gravação, aguarde a liberação dos campos para continuar editando. Quando outra aba salvar ou finalizar a partida, use **Reabrir partida salva** para carregar a versão que está no servidor. Em Jogadores, use **Reabrir cadastro salvo** se outra pessoa tiver alterado o cadastro. Copie suas alterações locais antes de reabrir e reaplique-as após conferir a versão salva.

Antes de remover ou trocar de time alguém com lançamentos ao vivo, corrija os contadores no **Placar ao vivo**. Em preparação, abra **Corrigir placar em preparação** e diminua os lançamentos da escalação salva, inclusive de atletas inativos. Se necessário, retire primeiro as assistências. Cada confirmação grava a correção imediatamente e mantém o placar fora do site público. Se o resultado já estiver aberto, recarregue o placar e revise os ajustes.

Para remarcar, salve a nova data antes de finalizar. Confira o placar exibido antes de confirmar a limpeza. Um lançamento posterior à consulta exige nova conferência ao remarcar, cancelar ou finalizar, mesmo que alguém desfaça o lançamento e os totais voltem aos valores anteriores.

Resultados antigos registrados gol a gol têm um editor de eventos que preserva a assistência e o goleiro associado a cada gol. Nos resultados em preparação desse formato, **Conferir placar ao vivo** exibe os lançamentos recentes para comparação com os eventos. A finalização é permitida a partir da data da partida no horário de Brasília. Para remarcar um jogo com placar ou resultado em preparação, confirme a limpeza dos dados provisórios. Uma correção válida atualiza a evolução cronológica.

Ao recuperar uma partida com atuação parcial no gol, a gestão protege a quantidade de gols já atribuída ao goleiro na finalização. Você pode desfazer uma atribuição nova mesmo depois de salvar a preparação ou confirmar a escalação. Se a recuperação começou em uma versão antiga que não separava essas atribuições, a referência será o último resultado salvo antes da atualização. Confira uma cópia anterior se houver dúvida sobre a origem de um lançamento.

**Cancelar partida** preserva a última escalação e o último resultado salvos. O sistema registra o motivo, descarta as edições pendentes, encerra o contador e retira o jogo das estatísticas. Para recuperar o resultado, reabra a partida e confira os dados antes de finalizar novamente. O sistema preserva as funções da partida finalizada mesmo após uma mudança no cadastro de goleiro de aluguel. Remarcar com limpeza descarta o resultado e renova a referência de estreia para a nova data. A primeira escalação publicada continua disponível.

Se aparecer **Conferir histórico**, compare o registro com uma cópia anterior do banco antes de salvar. A versão antiga não permite confirmar a origem desse resultado. Até a conferência, vale o cadastro atual dos jogadores.

Se aparecer **Conferir amostras de estreia**, compare os IDs com o backup da data do jogo. O aviso também pode aparecer quando uma correção transfere a estreia para uma partida antiga sem lista de ativos. Nesse caso, o sistema usa provisoriamente os ativos atuais. Mantenha as amostras se estiverem corretas. Só substitua a lista quando tiver confirmado todos os atletas ativos na data daquela partida. O sistema recalcula os ratings posteriores ao substituir a lista.

No placar, cada ação recebe um identificador único. Uma nova tentativa automática após perda de conexão reutiliza esse identificador. Se aparecer um aviso de falha ou de alteração simultânea, confira os totais atualizados antes de lançar novamente. Depois de atualizar a versão do sistema, recarregue as abas da gestão para usar os novos campos do placar.

Em **Escolher reservas e titulares**, selecione quem começa no banco em cada equipe. Essa escolha está disponível na escalação planejada e na efetiva. O goleiro fixo permanece titular. A ordem efetiva alimenta o histórico de rodízio.

O motor vigente é o **1.2.1**. O sorteio inteligente depende de pelo menos dez partidas válidas anteriores à rodada e da aprovação da calibração da versão em uso. Na gestão, consulte o andamento em **Configurações → Analisar partidas**. O sistema reutiliza a análise até que o histórico mude. A aprovação de uma versão anterior não libera esta versão.

**Gerar escalação** inicia uma sequência. **Nova combinação** exclui as divisões já vistas na edição da rodada, inclusive com os lados invertidos ou os reservas em outra ordem. Alterar a data, a lista ou o formato muda o conjunto de opções. Salvar a preparação mantém a sequência, os bloqueios e o modo de distribuição na tela. Esses controles são locais à edição e não são persistidos no banco. Respostas descartadas após uma edição não entram na contagem.

O sorteio respeita bloqueios, goleiros e rodízio. Entre as alternativas até 0,25 ponto acima da menor diferença restante, prefere a melhor distribuição de posições, depois menos repetições de duplas, depois a menor diferença. Os últimos cinco jogos finalizados anteriores à rodada servem de referência para as duplas e o banco. Quem começou menos vezes na reserva tem prioridade para começar no banco, com sorteio no empate. Todos os jogadores de linha continuam com o mesmo peso.

### Rating 1.2.1

Antes da estreia, a estimativa de um jogador ativo acompanha a média da função do cadastro. O histórico anual usa a última estimativa registrada até o fim do ano quando ainda não houve participação. Sem registro histórico, a tela exibe “Indisponível”. A prévia considera a função e a data da escalação. A primeira finalização de cada jogo guarda os IDs dos atletas ativos, inclusive quando ninguém estreia. Assim, uma correção que mude a data da estreia usa a lista da partida correspondente.

O **goleiro fixo do grupo** e o **goleiro de aluguel** jogam a partida inteira em um único time. Basta escolher a modalidade e o goleiro na escalação efetiva. O sistema atribui os gols sofridos automaticamente. No revezamento, todos recebem a avaliação de linha e os gols sofridos contam somente para a equipe. É possível escalar até dois goleiros de aluguel, um por equipe. O cadastro de aluguel determina a modalidade quando o atleta é incluído em um time. Também é possível indicar a modalidade de aluguel na própria partida. O revezamento é exclusivo dos jogadores do grupo.

- A força do time continua em 75% da média da linha e 25% da força do goleiro. O rating individual mantém 60% de resultado, 20% de saldo e 20% de desempenho individual. Na linha, gols e assistências partem de 50 pontos cada e atingem 100 com três ações de cada tipo. Um estreante em empate entre iguais sem participação em gols fica em 50,00.
- No gol, a referência por equipe é a média dos jogos anteriores do mesmo formato, com cinco gols por equipe como estimativa inicial de peso equivalente a quatro partidas. Cada ponto de força da linha adversária acima ou abaixo de 50,00 aumenta ou reduz a expectativa em 1%. Somam-se os gols esperados pelo tempo em cada lado e os sofridos atribuíveis nos mesmos períodos.
- A nota no gol é limitada a 0–100 e calculada por `50 + 10 × (esperados − sofridos)`. A força específica se aproxima da nota à taxa `1 / min(10, 4 + jogos no gol incluindo o atual)`. O modelo mantém referências separadas para fixo do grupo (50,00) e aluguel (70,00). A força coletiva do revezamento permanece em 40,00.
- Antes de finalizar um rascunho ou uma partida confirmada, use **Remover atuação provisória** para descartar um registro antigo em branco. Confirme a remoção e salve a partida. O placar e os eventos são mantidos.
- Nas partidas finalizadas, as atuações parciais antigas preservam as atribuições e a ponderação histórica. Se o mesmo goleiro de aluguel já tinha períodos registrados nos dois times, a gestão exibe **Jogou nos dois** e permite corrigir ou recuperar o resultado mantendo esses períodos. Partidas novas continuam exigindo um único time por goleiro de aluguel.
- Ao migrar ou iniciar a API com resultados de outra versão, o sistema recalcula o histórico efetivo em ordem cronológica dentro de uma transação. Preserva os dados e parâmetros das escalações publicadas. Valide uma cópia do banco e a calibração antes da [liberação operacional](./deploy/README.md#7-aprovação-da-calibração).

## Verificação

Cada correção segue a [regra permanente de regressão](AGENTS.md). Registre por falha como o mesmo teste reproduziu o defeito na revisão anterior e passou na corrigida. Consulte os registros de [65f7279](docs/regressao-65f7279.md), [bb66937](docs/regressao-bb66937.md) e [3ae0487](docs/regressao-3ae0487.md).

```sh
pnpm exec playwright install chromium
pnpm check
```

`check` executa lint, verificação TypeScript, Vitest, build e Playwright. Os testes de navegador usam os builds locais e os servidores Vite de desenvolvimento nas portas 3100, 4173, 4174, 4183 e 4184. Cada execução provisiona uma conta em um banco SQLite exclusivo no diretório temporário do sistema. O processo remove seus arquivos de teste ao encerrar. Se alguma porta estiver ocupada, defina `IDG_E2E_PORT_OFFSET` para somar um deslocamento a todas elas. No PowerShell, por exemplo, use `$env:IDG_E2E_PORT_OFFSET = '12000'` antes de executar `pnpm check`. Os testes de backup precisam de permissão para criar hard links no diretório temporário.

Os builds são gerados em `apps/web/dist/public`, `apps/web/dist/admin` e `apps/api/dist`. A API compilada pode ser executada com `pnpm --filter @idg/api start`. O GitHub Actions gera um pacote Linux x86-64 da API com o código compilado, as migrações e as dependências de produção. Antes de compactá-lo, verifica se os links das dependências permanecem dentro do pacote e testa a migração diretamente nele. A configuração de implantação segue as etapas previstas no roadmap.

Para gerar uma migração após modificar o esquema Drizzle, execute `pnpm db:generate`, revise e versione os arquivos em `apps/api/drizzle`, então execute `pnpm db:migrate`.

## Identidade visual

O escudo IDG combina a sigla do grupo, listras esportivas e contorno em lima. A paleta parte de verde-floresta (`#132C25`), verde-quadra (`#24503D`), lima (`#CBE564`) e branco quente (`#F4F5EF`). Barlow Condensed é usada nos títulos e Inter no conteúdo. As fontes são servidas localmente pelo build. Ambas as interfaces compartilham escudo, navegação, botões, cartões e estilos responsivos.

A gestão disponibiliza login, jogadores, temporadas, escalação manual, registro e correção de partidas e histórico de avaliações. O site público permite consultar escalações divulgadas, resultados, rankings básicos e perfis sem login. As páginas de ranking, jogadores, partidas e escalação permitem selecionar uma temporada ou todo o histórico. A divulgação de troféus segue desabilitada.

## Implantação

O [procedimento de publicação](deploy/README.md) descreve a preparação da VPS compartilhada, configuração dos domínios, HTTPS, ativação e recuperação de versões, backup consistente, restauração em ambiente isolado e medições de recursos. Os arquivos do Caddy e systemd estão no diretório `deploy/`.

No Windows, os atalhos de publicação executam `deploy/publicar.ps1`. O atalho local do placar também funciona sem a demonstração opcional em `.artifacts/`, usando os servidores de desenvolvimento e a conta local configurada acima.

O administrador pode baixar uma cópia SQLite em **Configurações → Backup manual** e confirmar o armazenamento externo. A gestão alerta quando não há confirmação de uma cópia há mais de 30 dias. O procedimento de recuperação permite restaurar essa cópia em uma VPS nova.

Se a resposta da gravação da visibilidade dos troféus se perder, a gestão consulta o servidor novamente. Enquanto não conseguir confirmar o estado, mantém o controle desabilitado e permite repetir a consulta.
