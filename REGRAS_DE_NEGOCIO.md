# Inimigos do Gol

## Regras de negócio

**Versão 1.1 — temporada de 2027, revisada por QA e PO**

Este documento consolida as regras acordadas para o gerenciamento do futebol society semanal do grupo. Os parâmetros técnicos de calibração que dependem dos dados coletados constam na seção final.

## 1. Objetivo e escopo

O sistema deverá registrar a composição das equipes, os resultados e o desempenho dos jogadores ao longo das temporadas. A partir desse histórico, deverá sugerir equipes equilibradas para cada partida e apresentar estatísticas individuais, coletivas e rankings de troféus simbólicos.

- O grupo joga futebol society, normalmente uma partida de uma hora às terças-feiras no formato 5 × 5. Em situações excepcionais, poderá jogar 4 × 4 ou deixar de realizar a partida da semana.
- Geralmente participam doze jogadores, com um reserva em cada equipe no formato 5 × 5. As partidas poderão ter de oito a quatorze participantes, incluindo goleiros, reservas e convidados.
- A lista de confirmação é organizada pelo WhatsApp e será transferida para o sistema pelo administrador.
- O sistema deverá permitir que a escalação efetiva seja decidida e ajustada pelo grupo.

## 2. Acesso e responsabilidades

| Perfil | Acesso | Permissões |
|---|---|---|
| Visitante | Site público, sem login | Consultar escalações divulgadas, jogadores, partidas, rankings e estatísticas. Consultar rankings de troféus quando sua divulgação estiver habilitada. |
| Administrador | Subdomínio de gestão, mediante login | Cadastrar e editar atletas, montar equipes, registrar e corrigir partidas, consultar os dados de gestão e controlar a visibilidade dos troféus simbólicos. |

- O endereço pretendido para o site público é `inimigosdogol.com.br` e, para a gestão, `gestao.inimigosdogol.com.br`, sujeitos à disponibilidade e configuração do domínio.
- Inicialmente haverá um administrador responsável pela alimentação dos dados.
- A consulta pública deverá refletir os dados atualizados pela área de gestão.
- Operações de criação, edição e exclusão de registros deverão exigir autenticação e autorização administrativa, inclusive quando realizadas por meio da API.
- Ambas as áreas deverão funcionar em computadores e celulares.

## 3. Cadastro de jogadores

Cada jogador do grupo, convidado ou goleiro de aluguel deverá possuir um cadastro individual reutilizável nas partidas futuras.

- O cadastro terá uma identificação interna única. O administrador poderá distinguir homônimos e consultar jogadores existentes antes de cadastrar convidados.
- Um jogador que deixar de frequentar o grupo poderá ser inativado e reativado quando retornar. A inativação conserva o histórico e o rating; registros vinculados a partidas deverão ser preservados.

| Informação | Regra |
|---|---|
| Nome | Obrigatório. |
| Apelido | Opcional. |
| Foto | Opcional. |
| Posições preferenciais | Zero, uma ou duas posições. |
| Goleiro de aluguel | Identificação do jogador quando essa condição for aplicável. |
| Rating | Calculado pelo sistema com base no histórico disponível. |
| Histórico | Vinculado às partidas e temporadas em que participou. |

As posições inicialmente disponíveis serão goleiro, fixo, ala e pivô. Elas poderão orientar a escalação, com prioridade secundária em relação ao equilíbrio das equipes. Um jogador poderá exercer qualquer posição durante uma partida.

A condição de goleiro de aluguel deve poder ser registrada na escalação de cada partida, uma vez que a função exercida por um participante pode variar. O cadastro de um goleiro de aluguel também fará parte dos rankings, das estatísticas e dos troféus simbólicos do sistema.

## 4. Temporadas e partidas

- Cada partida pertence a uma temporada anual, determinada pelo ano da data local em que será realizada.
- Cada temporada se encerra em 31 de dezembro.
- A temporada inicial será 2027. O histórico de temporadas anteriores deverá continuar disponível quando uma nova começar.
- Os rankings e as estatísticas anuais serão reiniciados a cada temporada. O rating individual continuará a evoluir a partir do valor com que o atleta encerrou a temporada anterior, permitindo utilizar o sorteio inteligente desde a primeira partida do novo ano, após a calibração inicial do sistema.
- Cada encontro realizado corresponde, em princípio, a uma partida de aproximadamente 60 minutos, com duas equipes. A realização de partidas semanais dependerá da disponibilidade do grupo e do local.
- O administrador deverá poder cadastrar partidas em outras datas caso o grupo excepcionalmente altere o dia do futebol.
- Cada partida deverá conter data, formato de jogo (5 × 5 ou 4 × 4), participantes, equipes, reservas, configuração dos goleiros, placar e registros individuais.
- Uma partida poderá estar em preparação, com escalação confirmada, finalizada ou cancelada. A preparação permite registrar dados incompletos. A confirmação exige atletas ativos, inclusive após salvar a preparação. A confirmação divulga a escalação planejada e a finalização registra os dados efetivamente realizados e validados. Somente partidas efetivamente realizadas e finalizadas alimentarão os rankings e ratings de desempenho.
- A finalização será permitida a partir da data da partida, no horário de Brasília. A escalação de jogos futuros poderá ser preparada e confirmada normalmente.
- Semanas em que o futebol não ocorrer poderão ser deixadas sem partida ou registradas como canceladas, com motivo opcional (feriado, falta de jogadores, indisponibilidade da quadra ou outro). Uma partida agendada também poderá ser remarcada para outra data.
- Cancelamentos e semanas sem futebol ficam fora das contagens de participações, resultados, gols, assistências, sequências, ratings, elegibilidade dos troféus e amostra de calibração. Uma remarcação preservará o registro original, passará a pertencer à temporada da nova data e contará somente uma vez, após a realização e finalização da partida.
- A remarcação de uma partida com placar ao vivo ou resultado em preparação exige confirmação para limpar esses dados antes de usar a nova data.
- Uma partida remarcada precisa ter a nova data salva antes da finalização. A correção da data de uma partida já finalizada continua disponível.
- O cancelamento de um registro existente aplica-se à data salva. Uma nova data precisa ser salva antes de cancelar.
- O site público deverá refletir eventuais cancelamentos ou alterações de datas de partidas cuja escalação já tenha sido divulgada.
- A escalação confirmada deverá representar a composição planejada. Ao finalizar uma partida, o administrador registrará a composição e o formato efetivos, distinguindo-os da escalação divulgada. Ausências e participantes que ficaram fora de quadra durante toda a partida ficam sem participação esportiva. Se o formato escolhido inicialmente mudar (por exemplo, de 5 × 5 para 4 × 4), o histórico do resultado deverá utilizar o formato efetivo.
- Será possível lançar retroativamente uma partida realizada, mesmo quando a escalação não tiver sido preparada previamente no sistema.

## 5. Lista semanal e escalação

O administrador selecionará no cadastro os nomes confirmados pelo WhatsApp. Será possível cadastrar convidados que apareçam no dia e adicioná-los à lista.

### 5.1. Composição das equipes

- A formação padrão é 5 × 5, com cinco jogadores simultaneamente por equipe, incluindo o goleiro. O administrador poderá selecionar o formato 4 × 4, que possui quatro jogadores simultaneamente por equipe, incluindo o goleiro.
- A composição planejada da partida deverá admitir de oito a quatorze jogadores no total, com até dois reservas por equipe para o rodízio. Os goleiros estão incluídos na quantidade de jogadores.
- O total de vagas simultâneas, a quantidade de jogadores em rodízio e a apresentação da quadra deverão acompanhar o formato selecionado.
- Uma escalação poderá ser salva incompleta em preparação. Para confirmar uma formação, cada equipe deverá ter pelo menos a quantidade de jogadores do formato escolhido, até dois reservas e a configuração do goleiro definida. O formato 4 × 4 admite de oito a doze jogadores e o formato 5 × 5 admite de dez a quatorze. O 5 × 5 é o formato preferencial quando houver pelo menos dez jogadores.
- Com nove, onze ou treze participantes, uma das equipes terá um jogador a mais no rodízio em uma distribuição equilibrada. Com doze participantes no 5 × 5, cada equipe terá um reserva. Com quatorze, cada equipe terá dois reservas.
- Os jogadores selecionados devem ser identificados sem duplicidade e atribuídos a uma única equipe na composição planejada. Quando os participantes forem insuficientes, o administrador poderá alterar o formato, complementar a lista, remarcar ou cancelar a partida.
- A escalação deverá ser apresentada visualmente na quadra, com nomes, posições quando informadas, jogadores em rodízio e ratings das equipes.
- Na escalação planejada, cada participante selecionado aparece em um card. O administrador pode arrastar o card entre a área **Sem time** e os dois times ou abrir as opções por clique, toque ou teclado. Devolver alguém à área **Sem time** mantém sua presença na lista de confirmados.
- Trocas de equipe ocorridas durante a partida poderão ser registradas posteriormente na composição efetiva.
- Será possível montar equipes manualmente desde a primeira partida da temporada.

### 5.2. Calibração inicial

O sorteio inteligente deverá ser disponibilizado após o registro de pelo menos dez partidas efetivamente realizadas e finalizadas no histórico inicial do sistema. Os formatos 4 × 4 e 5 × 5 contribuirão para a amostra. Como algumas semanas podem ficar sem futebol, o período de coleta poderá ultrapassar dez semanas.

As primeiras partidas deverão ser registradas normalmente para que seus resultados componham o histórico utilizado no futuro. Uma versão inicial do motor de rating deverá estar disponível antes da primeira partida lançada, permitindo calcular a força das equipes manuais e atualizar os ratings desde o início da coleta. O sistema indicará o período de calibração até a liberação da sugestão automática.

Jogadores novos receberão um rating provisório durante as primeiras cinco partidas disputadas, deixando essa condição após a finalização da quinta participação. O sistema deverá atualizar a avaliação a cada partida válida. O rating individual geral começará em 50,00 na coleta inicial. Após a coleta inicial, novos jogadores receberão a média dos ratings gerais dos atletas ativos com avaliação consolidada na função em que irão atuar (linha ou gol), utilizando 50,00 quando ainda não houver referência suficiente. A força específica do goleiro terá as referências da seção 6. Jogadores que retornarem ao grupo manterão seu histórico e rating anteriores.

Se uma correção reduzir a contagem para menos de dez partidas válidas, as novas sugestões automáticas ficarão indisponíveis até que a condição seja restabelecida. A montagem e edição manual continuarão disponíveis.

#### Indicadores de calibração

Em **Gestão → Configurações**, o painel considera todas as partidas válidas até a data corrente, inclusive de temporadas anteriores. Usa as equipes efetivas e as forças anteriores a cada jogo. A classificação considera os valores sem arredondamento.

| Indicador | Meta | Reprovação |
|---|---:|---:|
| Aproveitamento dos favoritos, com vitória valendo 100%, empate 50% e derrota 0% | ≥ 60% | < 50% |
| Saldo absoluto de até 2 gols entre os jogos previstos como equilibrados | ≥ 70% | < 50% |
| Saldo absoluto de 5 gols ou mais entre os jogos previstos como equilibrados | ≤ 15% | > 30% |
| Média da variação absoluta de rating por atuação a partir da sexta participação individual | ≤ 5 pontos | > 8 pontos |
| Redução do erro quadrático médio frente à expectativa constante de 50 | ≥ 5% | < 0% |
| Simulações que respeitam todas as regras verificadas | 100% | < 100% |

Até 3 pontos de diferença de força, a partida é considerada equilibrada. Acima disso, o time mais forte é favorito. O favoritismo é leve até 5 pontos, moderado acima de 5 até 10 e forte acima de 10. O erro de previsão compara a expectativa do time A ao resultado na escala 0, 50 e 100. Quando há somente empates, o erro neutro é zero e não há comparação percentual. Os cenários de peso dos goleiros de 15% a 35% variam somente a força coletiva, mantendo as avaliações individuais pré-jogo.

Cada indicador estatístico exige cinco observações na respectiva amostra. Resultados entre a meta e a reprovação indicam atenção. A verificação técnica vale desde a primeira simulação. Como os bloqueios da edição são temporários, cada simulação fixa um jogador de linha no time A, mantém os goleiros e verifica a lista efetiva, o formato, o rodízio e a tolerância de 0,25 ponto sobre a menor diferença possível nessas condições.

Se um registro histórico anterior à simplificação tiver o mesmo goleiro fixo nos dois times, a composição não pode ser reproduzida no sorteio. O painel sinaliza o motivo e exclui a partida apenas do indicador de simulações. Sem nenhuma simulação aplicável, esse indicador fica com amostra insuficiente.

Após dez jogos, uma reprovação indica revisão. Para recomendar a aprovação, o painel exige amostras suficientes, redução do erro de pelo menos 5%, 100% das simulações aplicáveis válidas e nenhum indicador reprovado. Indicadores em atenção nos demais critérios geram uma recomendação favorável com ressalvas. Nos demais casos o painel recomenda observação.

As revisões sugeridas ocorrem com 10, 15, 20, 30, 50 jogos e a cada 25 jogos seguintes. A recomendação é consultiva. A [aprovação administrativa da versão](./deploy/README.md#7-aprovação-da-calibração) permanece independente, sem liberação ou revogação automática pelo painel.

### 5.3. Sorteio inteligente

O sistema deverá gerar uma composição entre os participantes selecionados buscando o menor desequilíbrio possível. O cálculo deverá considerar os seguintes fatores.

- Rating individual dos jogadores.
- Força dos goleiros e configuração da equipe no gol.
- Distribuição das posições preferenciais disponíveis.
- Quantidade total de jogadores por equipe, buscando distribuir equilibradamente os participantes do rodízio.
- Formato de jogo selecionado, respeitando quatro ou cinco vagas simultâneas por equipe, conforme a partida.

Será possível solicitar uma nova combinação equilibrada e bloquear jogadores em determinada equipe antes de gerar outra sugestão. A seleção de participantes e os bloqueios deverão ser respeitados pelo sorteio.

O algoritmo procurará a menor diferença possível na quantidade de participantes, respeitando o formato, os goleiros e os bloqueios. Se a lista ou os bloqueios impedirem qualquer composição válida, o sistema informará a causa e permitirá ajustes. Quando não existir outra sugestão válida, deverá informar essa situação.

### 5.4. Edição da sugestão

O administrador poderá alterar livremente o resultado do sorteio, inclusive após gerar uma nova sugestão.

- Mover jogadores e reservas entre as equipes.
- Incluir ou remover participantes.
- Alterar a posição indicada ou a configuração dos goleiros.
- Recalcular e exibir imediatamente o rating de cada equipe e a diferença entre elas após cada alteração.
- Durante uma edição incompleta, exibir a força estimada quando houver pelo menos um jogador de linha e a configuração completa do gol, sinalizando a composição incompleta. Quando faltarem esses dados, exibir o rating como indisponível até que sejam informados.
- Confirmar a composição final mesmo quando as equipes apresentarem uma diferença de força elevada.

O algoritmo utilizado para recalcular uma escalação editada deverá ser o mesmo empregado na geração automática. A composição confirmada pelo administrador será a referência para a partida, sujeita a ajustes de acordo com o que efetivamente ocorrer em quadra.

O site público exibirá a escalação após sua confirmação pelo administrador e refletirá as correções posteriores.

## 6. Goleiros e revezamentos

Cada equipe poderá utilizar uma das configurações abaixo.

| Configuração | Descrição |
|---|---|
| Goleiro de aluguel | Goleiro contratado que atua integralmente no gol de um único time, sem jogar na linha, ficar na reserva ou participar de revezamento. |
| Goleiro fixo do grupo | Participante do grupo que joga a partida inteira no gol de uma única equipe. |
| Revezamento | Jogadores de linha se alternam na função durante a partida. |

- Os goleiros de aluguel serão cadastrados individualmente e terão histórico de desempenho. Cada time poderá ter no máximo um goleiro de aluguel. O sorteio e a escalação manual deverão mantê-lo como titular fixo na modalidade de aluguel.
- Cada equipe terá um único goleiro simultaneamente. Nas modalidades de goleiro fixo, o administrador identificará o jogador responsável, incluído no total de participantes da própria equipe. No revezamento, a função será distribuída pelos participantes de linha e a equipe utilizará uma estimativa de força do gol correspondente à modalidade.
- O cálculo da força da equipe deverá considerar a contribuição específica do goleiro, incluindo a vantagem esperada de um goleiro de aluguel frente ao revezamento de jogadores de linha.
- Quando apenas um goleiro de aluguel estiver disponível, o sorteio deverá tentar compensar a vantagem atribuindo maior força coletiva aos jogadores de linha da equipe adversária.
- A compensação deverá usar os dados disponíveis de cada goleiro e a modalidade do gol, sem depender exclusivamente de uma classificação fixa.
- Uma alteração manual na configuração de goleiro deverá atualizar imediatamente o rating da respectiva equipe.
- As estatísticas de goleiro deverão considerar o período de atuação nessa função e os gols sofridos atribuíveis a ele, conforme os dados registrados.
- Os ratings iniciais de referência para o gol serão 70,00 para goleiro de aluguel, 50,00 para goleiro fixo do grupo e 40,00 para revezamento. Essas referências poderão ser calibradas com o histórico.
- As referências acima correspondem à força específica da função de goleiro para compor as equipes. O sistema terá um único rating geral público por jogador, e poderá utilizar a força específica da função no gol internamente para o equilíbrio, conforme os dados disponíveis.
- O goleiro fixo não integrará a média dos jogadores de linha da equipe. No revezamento no gol, a média de linha incluirá todos os jogadores que se alternam entre linha e gol e o componente de goleiro utilizará a força estimada do revezamento.
- No revezamento, o lançamento por contador não identifica o responsável individual pelo gol sofrido. O gol sofrido será contabilizado para a equipe; registros históricos detalhados permanecem válidos.
- Na escalação efetiva, o administrador escolhe a modalidade de cada lado e identifica o goleiro fixo ou de aluguel. O sistema registra a partida inteira automaticamente. Não se informa duração ou função predominante.

## 7. Rodízio e trocas durante a partida

- Quando uma equipe tiver mais participantes que as vagas simultâneas definidas pelo formato (cinco no 5 × 5 ou quatro no 4 × 4), os jogadores de linha se revezarão em quadra, normalmente a cada cinco ou dez minutos, conforme a dinâmica da partida.
- A indicação de um jogador inicialmente fora da quadra é operacional. Todos os jogadores de linha integrantes do rodízio terão o mesmo peso no cálculo da força da equipe, independentemente de quem iniciou a partida.
- O sistema deverá utilizar a média dos ratings de todos os jogadores de linha previstos no rodízio. A distribuição da quantidade de participantes entre as equipes também deverá orientar o sorteio.
- O registro individual de entradas, saídas e tempo de jogo é dispensável. A participação na partida deverá ser contabilizada normalmente para todos os atletas que efetivamente jogaram, inclusive no rodízio.
- O sistema deverá permitir a troca de equipe durante a partida em situações excepcionais.
- Gols e assistências de um jogador que trocou de equipe deverão ser vinculados à equipe pela qual ele realizou cada evento.
- Um jogador que participe pelos dois lados deverá contar uma única vez como participante da partida em suas estatísticas individuais. O administrador indicará a equipe pela qual ele atuou predominantemente para atribuição de vitória, empate, derrota e desempenho coletivo. Em caso de atuação equivalente, o administrador definirá a equipe de referência para esse resultado.

## 8. Registro de resultados e eventos

### 8.1. Resultado da partida

O administrador deverá registrar o placar final de cada equipe, contendo números inteiros não negativos. A partir dele, o sistema determinará vitória, empate ou derrota e calculará os gols marcados, os gols sofridos e o saldo de gols.

### 8.2. Gols e assistências

- Um gol normal deverá ser creditado ao respectivo autor, que deverá ser um participante efetivo da equipe em que atuava naquele momento.
- Cada gol poderá ter uma assistência individual ou nenhuma assistência.
- Nos novos lançamentos por contador, gols e assistências serão registrados como totais por jogador e equipe, sem identificar a associação entre um gol e uma assistência. O total de assistências não pode ultrapassar os gols normais da equipe, e cada jogador não pode receber assistência por um gol próprio. Eventos detalhados anteriores permanecem válidos.
- O sistema deverá permitir o registro de gol contra, atribuindo o gol ao placar da equipe beneficiada e identificando o autor como participante efetivo da equipe adversária no evento. O gol contra ficará fora das estatísticas individuais de gols e assistências.
- O administrador poderá salvar resultados ou eventos incompletos em preparação. Para finalizar uma partida, inclusive no lançamento retroativo, a composição efetiva deverá possuir a quantidade mínima de atletas, jogadores identificados, configuração do goleiro e vínculos de participação compatíveis com o formato em que foi realizada. Atletas que atuaram pelos dois lados poderão ter vínculo com ambas as equipes e serão contabilizados uma única vez nas estatísticas pessoais. O placar de cada equipe deverá corresponder à soma de seus eventos de gol, incluindo os gols contra que a beneficiaram. Dados inconsistentes deverão ser identificados para correção antes da finalização.
- Gols de goleiros e reservas serão contabilizados normalmente quando ocorrerem.

### 8.3. Placar ao vivo

- A seção Placar ao vivo é exibida somente para partidas com escalação confirmada, tanto no site público quanto na gestão. O público consulta os totais, e exclusivamente a gestão autenticada pode incrementá-los ou decrementá-los.
- Se uma partida confirmada voltar à preparação, a gestão poderá diminuir lançamentos da escalação salva, inclusive de jogadores inativados. Cada correção exige confirmação e preserva os demais lançamentos. A partida continua fora do placar público.
- Os contadores de gols, assistências e gols contra são persistidos por partida e jogador da escalação, com atualização automática da consulta pública. O placar provisório resulta dos gols registrados, incluindo gols contra.
- O registro de resultado carrega os contadores e o placar provisório. A composição efetiva pode ser corrigida e os contadores são limitados pelo placar final. A finalização exige a distribuição completa dos gols; assistências são opcionais.
- Se os contadores mudarem após a abertura do resultado, a gestão deverá recarregar os totais e revisar o lançamento antes de finalizar. O placar provisório permanece disponível durante a revisão.
- O sistema detecta toda alteração posterior à consulta, mesmo quando um lançamento é desfeito e os totais voltam a coincidir. Finalizar, cancelar ou remarcar exige uma leitura atualizada.
- Uma tela aberta antes de uma remarcação ou finalização deverá carregar o estado atualizado da partida antes de gravar. O placar de uma data e o resultado já finalizado ficam protegidos contra envios desatualizados.
- Goleiros fixos integrais recebem os gols sofridos da equipe automaticamente. Não há campo de goleiro que sofreu cada gol nos novos lançamentos.
- A finalização válida limpa o contador provisório e oculta a seção quando não houver outra escalação confirmada. O cancelamento exige confirmação da partida salva e encerra o contador. Um novo lançamento após a consulta exige nova confirmação. Os dados finais continuam no histórico e nas estatísticas.

### 8.4. Correções posteriores

O administrador poderá corrigir escalações, resultados e eventos de partidas já registradas. Após a alteração, o sistema deverá recalcular as estatísticas, as classificações gerais e dos troféus e os ratings afetados, mantendo os dados consistentes com os registros corrigidos.

Partidas registradas gol a gol continuam editáveis por evento. A correção preserva a autoria, a assistência e o goleiro que sofreu cada gol até que o administrador altere o próprio evento.

Ao recuperar na mesma data uma partida finalizada e depois cancelada, valem as funções registradas naquele jogo, mesmo que um participante tenha passado a ser goleiro de aluguel no cadastro. Ao remarcar com limpeza do resultado, a escalação volta a usar o cadastro vigente e o sistema determina novamente a amostra de estreia na finalização.

O retorno automático à preparação preserva as funções e a amostra da estreia. Ao reabrir um resultado histórico, os períodos parciais no gol e os gols já atribuídos a esses goleiros continuam protegidos até salvar uma remarcação com limpeza. Se a versão antiga não permitir confirmar a origem do resultado, a gestão sinaliza a partida para conferência em uma cópia anterior e aplica o cadastro atual.

As correções de partidas finalizadas terão as mesmas validações de uma finalização e só produzirão efeito após serem concluídas com dados consistentes. Será possível corrigir também a data, a situação da partida e o histórico de temporadas encerradas quando a informação original estiver incorreta. O recálculo deverá atualizar as temporadas afetadas e os ratings posteriores, preservando a contagem única de cada partida e os valores válidos durante uma correção pendente.

## 9. Rating e equilíbrio das equipes

Toda exibição ou citação de rating individual, força de equipe e respectivas variações ou diferenças deve usar exatamente duas casas decimais e vírgula decimal, inclusive em gráficos, históricos e relatórios (por exemplo, 50,00 e 51,90). O arredondamento ocorre apenas na apresentação. O armazenamento, os cálculos, a ordenação e os desempates mantêm a precisão original.

O rating representa uma estimativa da contribuição esportiva do atleta em uma escala de 0 a 100 para fins de montagem das equipes. Deverá evoluir conforme o histórico das partidas e considerar o nível de amostragem disponível.

O cálculo deverá considerar os fatores acordados abaixo.

- Aproveitamento de vitórias, empates e derrotas.
- Desempenho coletivo e saldo de gols.
- Gols e assistências por partida.
- Desempenho recente, com atenção às últimas cinco partidas.
- Quantidade de partidas disputadas e confiabilidade da amostra.
- Desempenho específico na função de goleiro, quando aplicável.

O rating utilizará a seguinte distribuição de pesos como configuração inicial.

| Componente | Peso |
|---|---:|
| Resultado da partida, considerando a força do adversário | 60% |
| Saldo de gols da equipe | 20% |
| Desempenho individual | 20% |

Para os jogadores de linha, o componente individual será dividido igualmente entre gols e assistências, representando 10% do rating para cada indicador. Para os goleiros, os 20% deverão utilizar indicadores específicos da atuação no gol quando os dados forem suficientes. O desempenho coletivo continuará tendo influência predominante, representando também a contribuição dos atletas de perfil defensivo. As posições preferenciais auxiliarão na composição das equipes.

A escalação efetiva determina a avaliação individual. Goleiros fixos do grupo e de aluguel utilizam os indicadores do gol. Em revezamento, todos utilizam os indicadores de linha e a partida não altera a força individual no gol.

O rating de uma equipe será calculado utilizando os ratings de seus integrantes e a configuração do gol. Todos os jogadores de linha integrantes do rodízio terão o mesmo peso. O mesmo cálculo deverá ser aplicado às equipes propostas automaticamente e às equipes editadas pelo administrador.

**Rating da equipe = 0,75 × média dos ratings dos jogadores de linha + 0,25 × força do goleiro.**

A fórmula será aplicada aos dois formatos de jogo, com a média de todos os jogadores de linha da equipe, inclusive os integrantes do rodízio. O formato permanecerá registrado no histórico para permitir avaliar eventuais diferenças de desempenho durante a calibração do rating.

A fórmula inicial de atualização dos ratings individuais, incluindo a normalização dos indicadores e a influência do desempenho recente, deverá ser definida e testada antes da primeira partida finalizada. As estatísticas apuradas nas primeiras dez partidas servirão para calibrar os parâmetros e validar a distribuição inicial de pesos e o equilíbrio do modelo antes da ativação do sorteio.

Cada partida utilizará as avaliações anteriores ao seu início para calcular as forças e atualizar os ratings individuais. O histórico armazenará os valores de força das escalações divulgada e efetiva com os parâmetros utilizados à época, além dos ratings individuais antes e depois da partida. Quando uma correção histórica afetar as avaliações, será necessário recalcular a evolução em ordem cronológica e identificar o recálculo, mantendo a referência original da escalação divulgada para consulta histórica.

### 9.1. Transparência do rating e da escalação

- A classificação geral e os perfis individuais deverão oferecer uma ação de informação identificada como **Como o rating é calculado?**, com a fórmula efetivamente aplicada, os pesos dos componentes e a forma de atualização do rating.
- A tela de escalação pública e a tela de gestão deverão oferecer uma ação **Como os times são calculados?**, com a fórmula vigente, a contribuição da média dos jogadores de linha e a força do goleiro de cada equipe, a distribuição do rodízio e a diferença de rating entre as duas equipes.
- As explicações deverão refletir os parâmetros realmente utilizados pelo sistema, inclusive após eventuais ajustes de calibração. O jogador deverá conseguir entender de onde vem a avaliação apresentada.
- As informações poderão ser apresentadas em um painel ou janela de informação acessível pelo botão, adequado para celular e desktop.

## 10. Rankings e estatísticas

As estatísticas deverão permitir consulta por temporada e, quando aplicável, ao longo de todo o histórico. Todos os indicadores deverão ser calculados a partir das partidas finalizadas.

| Estatística | Definição |
|---|---|
| Partidas disputadas | Quantidade de partidas em que o atleta efetivamente participou. |
| Vitórias, empates e derrotas | Resultado atribuído ao atleta conforme a equipe pela qual jogou. |
| Gols | Soma dos gols válidos creditados ao atleta. |
| Assistências | Soma das assistências válidas creditadas ao atleta. |
| Gols sofridos e saldo de gols | Indicadores coletivos das equipes em que atuou, conforme o critério de atribuição. |
| Média de gols | Gols divididos pelas partidas disputadas. |
| Média de assistências | Assistências divididas pelas partidas disputadas. |
| Participações em gols | Soma dos gols e das assistências, com exibição de média por partida. |
| Aproveitamento | Percentual de pontos obtidos em relação aos pontos possíveis, calculado por 100 × (3 × vitórias + empates) ÷ (3 × partidas disputadas). |
| Rating | Avaliação atual do atleta calculada pelo sistema. |
| Forma recente | Desempenho nas últimas cinco partidas de que o atleta participou, ou nas disponíveis quando forem menos de cinco. |
| Sequência de vitórias | Melhor sequência de vitórias em partidas consecutivas disputadas pelo atleta. |
| Evolução | Histórico e variação do rating do atleta. |
| Duplas | Aproveitamento e histórico de partidas disputadas no mesmo time por dois jogadores, considerando a equipe de referência de cada atleta. |
| Confrontos diretos | Histórico de partidas em equipes opostas e desempenho entre jogadores, considerando a equipe de referência de cada atleta. |

O perfil de cada jogador deverá disponibilizar suas estatísticas consolidadas, evolução de rating e histórico de partidas.

Indicadores de média e aproveitamento serão exibidos como indisponíveis quando não houver participações válidas. Sequências serão calculadas sobre as partidas efetivamente disputadas pelo atleta, dentro do período consultado. Ausências e semanas canceladas não interromperão as sequências. Em caso de troca de equipe, cada dupla de jogadores será contabilizada uma única vez na partida, como integrantes da mesma equipe de referência ou como adversários.

Ao consultar uma temporada passada, a avaliação histórica deverá corresponder ao rating do atleta no encerramento daquele período. O perfil também poderá mostrar separadamente seu rating atual, contínuo entre temporadas.

### 10.1. Ranking de goleiros

Os jogadores que atuarem no gol deverão possuir indicadores específicos.

- Partidas na posição de goleiro.
- Gols sofridos atribuíveis ao atleta enquanto esteve no gol.
- Média de gols sofridos.
- Aproveitamento das partidas na posição.
- Partidas inteiras no gol concluídas sem sofrer gols.
- Evolução do desempenho como goleiro.

O goleiro fixo do grupo ou de aluguel recebe todos os gols sofridos pela equipe. No revezamento não há estatísticas individuais de goleiro. Registros parciais antigos conservam as atribuições conhecidas e a ponderação original. Quando todos os gols sofridos estão atribuídos, o histórico exibe zero para quem não sofreu nenhum, mesmo sem duração registrada. Sem duração, a atuação fica fora da média por 60 minutos e da avaliação de desempenho no gol. As médias de troféus consideram somente partidas completas no gol de uma equipe.

## 11. Troféus simbólicos e conquistas da temporada

Os troféus serão reconhecimentos simbólicos baseados nas classificações estatísticas de cada temporada. O sistema deverá calcular os rankings dos troféus ao longo do ano e permitir a identificação dos primeiros colocados e dos líderes ao encerramento da temporada.

O administrador deverá controlar a divulgação desses rankings por meio de um único ajuste no menu de gestão. A divulgação pública começará desabilitada.

- Enquanto a divulgação estiver desabilitada, os rankings de troféus e seus líderes estarão disponíveis apenas na gestão. A página, o menu, os destaques e as informações correspondentes nas demais áreas públicas deverão ficar ocultos, inclusive em consultas diretas aos dados destinados à aplicação pública.
- Ao habilitar a divulgação, o site público deverá apresentar os rankings atualizados de cada troféu.
- O administrador poderá desabilitar novamente a divulgação a qualquer momento. O cálculo e o armazenamento do histórico continuarão normalmente.

| Troféu simbólico | Critério |
|---|---|
| Goleador do Ano | Maior quantidade de gols. |
| Garçom do Ano | Maior quantidade de assistências. |
| Craque do Ano | Maior rating geral, utilizando o rating atual durante a temporada e o rating de encerramento após seu término. |
| Vencedor do Ano | Maior quantidade de vitórias. |
| Matador | Maior média de gols por partida. |
| Muralha | Menor média de gols sofridos nas partidas completas no gol. |
| Melhor Dupla | Melhor aproveitamento de jogadores atuando juntos. |
| Presença Garantida | Maior quantidade de participações. |
| Revelação do Ano | Maior evolução de rating durante a temporada. |
| Inimigo do Gol | Menor média de gols marcados nas partidas em que o atleta atuou na linha. |
| O Importante É Participar | Maior quantidade de derrotas acumuladas na temporada. |
| Pé Frio | Menor aproveitamento na temporada. |
| Garçom de Férias | Menor média de assistências nas partidas em que o atleta atuou na linha. |
| Mão de Alface | Maior média de gols sofridos nas partidas completas no gol. |
| Dupla da Zica | Menor aproveitamento entre as duplas de jogadores que atuaram juntos. |
| Jejum Eterno | Maior sequência de partidas em que o atleta atuou na linha sem marcar gol. |
| Artilheiro do Prejuízo | Maior quantidade de gols individuais creditados ao atleta pela equipe que perdeu a partida, conforme a equipe de cada evento. |
| Rei do Empate | Maior quantidade de empates acumulados na temporada. |

Os rankings de troféus deverão aplicar os seguintes critérios de elegibilidade.

| Categorias | Participação mínima na temporada |
|---|---|
| Goleador do Ano, Garçom do Ano, Vencedor do Ano, Presença Garantida, O Importante É Participar, Artilheiro do Prejuízo e Rei do Empate | Livre, desde que exista participação elegível. |
| Craque do Ano, Matador, Revelação do Ano e Pé Frio | 15 partidas disputadas. |
| Inimigo do Gol, Garçom de Férias e Jejum Eterno | 15 partidas em que o atleta atuou na linha, incluindo rodízio. |
| Muralha e Mão de Alface | 10 partidas completas no gol. |
| Melhor Dupla e Dupla da Zica | 10 partidas disputadas juntos. |

Os troféus individuais de rating, aproveitamento, médias e sequências utilizarão o período da temporada. O Troféu Craque utilizará o rating geral do atleta no período. No Troféu Revelação, será considerada a diferença entre o rating de abertura e o rating atual ou de encerramento da temporada. Para atletas ainda provisórios no início do período ou cadastrados durante a temporada, será utilizado como referência inicial o rating ao fim das cinco primeiras participações; para os demais, será utilizada a avaliação de abertura da temporada.

As médias e sequências específicas de jogadores de linha considerarão as partidas em que efetivamente atuaram nessa função, incluindo o rodízio no gol. Partidas atuadas integralmente como goleiro ficarão fora desses critérios. A posição preferencial do cadastro serve para a escalação e não define essa elegibilidade. O indicador dos troféus de goleiro utilizará o total de gols sofridos nas partidas completas no gol dividido pelo número dessas partidas.

Em caso de empate no critério de um troféu, a primeira colocação será compartilhada. A comparação considerará o valor calculado antes do arredondamento apenas visual. Se não houver candidatos com a participação mínima, o ranking exibirá a situação de amostra insuficiente.

Cada ranking de troféu deverá exibir seu critério, os requisitos de participação, a unidade do indicador e a regra de empate. A explicação estará disponível ao administrador e, quando a divulgação estiver habilitada, aos visitantes do site por uma ação de informação próxima ao título do troféu.

Os goleiros de aluguel poderão participar dos rankings dos troféus para os quais estejam elegíveis, incluindo o Troféu Muralha.

O perfil do jogador exibirá as lideranças nos troféus da temporada selecionada quando a divulgação pública estiver habilitada. Empates na primeira colocação aparecerão no perfil de cada jogador elegível.

## 12. Estrutura do site

| Área pública | Conteúdo |
|---|---|
| Início | Visão geral, próxima partida e destaques. |
| Escalação | Composição confirmada das equipes e respectivas forças na quadra. |
| Ranking | Classificação geral, classificação de goleiros e indicadores. |
| Jogadores | Perfis, estatísticas individuais, histórico e conquistas da temporada quando a divulgação estiver habilitada. |
| Partidas | Resultados, equipes e eventos das partidas anteriores. |
| Troféus | Rankings e líderes da temporada, visíveis somente quando habilitados pelo administrador. |

A área de gestão terá o cadastro de jogadores, seleção semanal de participantes, montagem de equipes, registro de partidas, manutenção dos dados e controle de visibilidade dos rankings de troféus simbólicos.

O grupo ainda não possui escudo ou cores definidos. A identidade visual será definida na etapa de design do site.

## 13. Infraestrutura prevista e sugestões técnicas

A hospedagem será realizada na VPS da Oracle informada pelo responsável pelo grupo.

A arquitetura técnica e a stack aprovadas estão registradas em [ARQUITETURA.md](./ARQUITETURA.md).

A proposta inicial é disponibilizar o site público e a área de gestão em dois endereços, utilizando os mesmos dados e regras do negócio. Ambos podem ser executados na mesma VPS.

- `inimigosdogol.com.br` — consulta pública.
- `gestao.inimigosdogol.com.br` — interface administrativa autenticada.

Sugere-se configurar HTTPS em ambos os endereços, manter a autorização administrativa nas operações de servidor e realizar backups periódicos dos dados das partidas. O eventual compartilhamento da escalação ou de rankings pelo WhatsApp poderá ser implementado como uma ação simples de compartilhamento em uma etapa posterior.

## 14. Calibração durante o desenvolvimento

As regras funcionais estão acordadas. Antes do lançamento inicial, o desenvolvimento deverá implementar e testar um modelo inicial de rating individual, incluindo a fórmula de atualização, a normalização do saldo de gols, a contribuição de cada indicador individual, o tratamento de dados incompletos e a influência dos últimos cinco jogos. O histórico das primeiras dez partidas será utilizado para calibrar os parâmetros e reproduzir o histórico se necessário antes da liberação do sorteio inteligente. Ajustes de calibração deverão ser refletidos nas explicações públicas dos cálculos e versionados para manter a referência histórica.

## 15. Cenário operacional de referência

1. Antes de terça-feira, os jogadores confirmam presença pelo WhatsApp.
2. O administrador seleciona os atletas confirmados, define o formato 5 × 5 ou 4 × 4, goleiros e rodízio, e monta ou gera as equipes. Se a partida da semana ficar inviável, poderá marcar o cancelamento ou remarcar o encontro.
3. Se houver inclusão de um jogador de última hora ou uma troca manual, os ratings das equipes são atualizados imediatamente.
4. O administrador confirma a escalação.
5. Após a partida, registra as equipes efetivas, o placar, os gols, as assistências e as ocorrências relevantes.
6. A partida é finalizada e o sistema atualiza automaticamente as estatísticas e avaliações.
7. Os jogadores consultam os resultados, rankings e perfis pelo site público, sem login.

