# Inimigos do Gol

## Regras de negócio

**Versão 1.0 — temporada de 2027**

Este documento consolida as regras acordadas para o gerenciamento do futebol society semanal do grupo. Os parâmetros técnicos de calibração que dependem dos dados coletados constam na seção final.

## 1. Objetivo e escopo

O sistema deverá registrar a composição das equipes, os resultados e o desempenho dos jogadores ao longo das temporadas. A partir desse histórico, deverá sugerir equipes equilibradas para cada partida e apresentar estatísticas individuais, coletivas e rankings de troféus simbólicos.

- O grupo joga futebol society 5 × 5, normalmente uma partida de uma hora às terças-feiras.
- Geralmente participam dez jogadores. Eventualmente há reservas ou convidados.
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

- Cada partida pertence a uma temporada anual, determinada pelo ano de sua data.
- Cada temporada se encerra em 31 de dezembro.
- A temporada inicial será 2027. O histórico de temporadas anteriores deverá continuar disponível quando uma nova começar.
- Os rankings e as estatísticas anuais serão reiniciados a cada temporada. O rating individual continuará a evoluir a partir do valor com que o atleta encerrou a temporada anterior, permitindo utilizar o sorteio inteligente desde a primeira partida do novo ano, após a calibração inicial do sistema.
- Cada encontro semanal corresponde, em princípio, a uma partida de aproximadamente 60 minutos, com duas equipes.
- O administrador deverá poder cadastrar partidas em outras datas caso o grupo excepcionalmente altere o dia do futebol.
- Cada partida deverá conter data, participantes, equipes, reservas, configuração dos goleiros, placar e registros individuais.
- Uma partida poderá estar em preparação, com escalação confirmada, ou finalizada. Somente partidas finalizadas alimentarão os rankings e ratings de desempenho.
- A escalação confirmada deverá refletir os atletas que efetivamente jogaram. Ausências e participantes que ficaram na reserva durante toda a partida deverão ser tratados conforme a participação real.

## 5. Lista semanal e escalação

O administrador selecionará no cadastro os nomes confirmados pelo WhatsApp. Será possível cadastrar convidados que apareçam no dia e adicioná-los à lista.

### 5.1. Composição das equipes

- A formação padrão é de cinco jogadores simultaneamente em cada equipe, incluindo o goleiro.
- A composição da partida poderá incluir jogadores adicionais vinculados a uma das duas equipes, os quais participarão do rodízio durante a partida.
- A escalação deverá ser apresentada visualmente na quadra, com nomes, posições quando informadas, jogadores em rodízio e ratings das equipes.
- Por padrão, um jogador ocupará uma única vaga na escalação. Trocas de equipe ocorridas durante a partida poderão ser registradas posteriormente.
- Será possível montar equipes manualmente desde a primeira partida da temporada.

### 5.2. Calibração inicial

O sorteio inteligente deverá ser disponibilizado após o registro de pelo menos dez partidas finalizadas no histórico inicial do sistema. Como há normalmente uma partida por semana, isso equivale a aproximadamente dez semanas de coleta.

As primeiras partidas deverão ser registradas normalmente para que seus resultados componham o histórico utilizado no futuro. Os atletas terão diferentes níveis de amostragem conforme sua frequência.

Jogadores novos receberão um rating provisório durante as primeiras cinco partidas disputadas. O sistema deverá identificar essa condição e atualizar a avaliação conforme novas partidas forem registradas. Os jogadores de linha começarão a coleta inicial com rating 50. Após a coleta inicial, os novos jogadores receberão inicialmente a média de rating dos jogadores de linha do grupo.

### 5.3. Sorteio inteligente

O sistema deverá gerar uma composição entre os participantes selecionados buscando o menor desequilíbrio possível. O cálculo deverá considerar os seguintes fatores.

- Rating individual dos jogadores.
- Força dos goleiros e configuração da equipe no gol.
- Distribuição das posições preferenciais disponíveis.
- Quantidade total de jogadores por equipe, buscando distribuir equilibradamente os participantes do rodízio.

Será possível solicitar uma nova combinação equilibrada e bloquear jogadores em determinada equipe antes de gerar outra sugestão. A seleção de participantes e os bloqueios deverão ser respeitados pelo sorteio.

### 5.4. Edição da sugestão

O administrador poderá alterar livremente o resultado do sorteio, inclusive após gerar uma nova sugestão.

- Mover jogadores e reservas entre as equipes.
- Incluir ou remover participantes.
- Alterar a posição indicada ou a configuração dos goleiros.
- Recalcular e exibir imediatamente o rating de cada equipe e a diferença entre elas após cada alteração.
- Confirmar a composição final mesmo quando as equipes apresentarem uma diferença de força elevada.

O algoritmo utilizado para recalcular uma escalação editada deverá ser o mesmo empregado na geração automática. A composição confirmada pelo administrador será a referência para a partida, sujeita a ajustes de acordo com o que efetivamente ocorrer em quadra.

O site público exibirá a escalação após sua confirmação pelo administrador e refletirá as correções posteriores.

## 6. Goleiros e revezamentos

Cada equipe poderá utilizar uma das configurações abaixo.

| Configuração | Descrição |
|---|---|
| Goleiro de aluguel | Goleiro contratado que normalmente permanece na posição durante toda a partida. |
| Goleiro fixo do grupo | Participante habitual que atuará como goleiro. |
| Revezamento | Jogadores de linha se alternam na função durante a partida. |

- Os goleiros de aluguel serão cadastrados individualmente e terão histórico de desempenho.
- O cálculo da força da equipe deverá considerar a contribuição específica do goleiro, incluindo a vantagem esperada de um goleiro de aluguel frente ao revezamento de jogadores de linha.
- Quando apenas um goleiro de aluguel estiver disponível, o sorteio deverá tentar compensar a vantagem atribuindo maior força coletiva aos jogadores de linha da equipe adversária.
- A compensação deverá usar os dados disponíveis de cada goleiro e a modalidade do gol, sem depender exclusivamente de uma classificação fixa.
- Uma alteração manual na configuração de goleiro deverá atualizar imediatamente o rating da respectiva equipe.
- As estatísticas de goleiro deverão considerar o período de atuação nessa função e os gols sofridos atribuíveis a ele, conforme os dados registrados.
- Os ratings iniciais de referência para o gol serão 70 para goleiro de aluguel, 50 para goleiro fixo do grupo e 40 para revezamento. Essas referências poderão ser calibradas com o histórico.
- No revezamento, a identificação do responsável pelo gol sofrido será opcional. Sem essa informação, o gol sofrido será contabilizado para a equipe.

## 7. Rodízio e trocas durante a partida

- Quando uma equipe tiver mais de cinco participantes, os jogadores de linha se revezarão em quadra, normalmente a cada cinco ou dez minutos, conforme a dinâmica da partida.
- A indicação de um jogador inicialmente fora da quadra é operacional. Todos os jogadores de linha integrantes do rodízio terão o mesmo peso no cálculo da força da equipe, independentemente de quem iniciou a partida.
- O sistema deverá utilizar a média dos ratings de todos os jogadores de linha previstos no rodízio. A distribuição da quantidade de participantes entre as equipes também deverá orientar o sorteio.
- O registro individual de entradas, saídas e tempo de jogo é dispensável. A participação na partida deverá ser contabilizada normalmente para todos os atletas que efetivamente jogaram, inclusive no rodízio.
- O sistema deverá permitir a troca de equipe durante a partida em situações excepcionais.
- Gols e assistências de um jogador que trocou de equipe deverão ser vinculados à equipe pela qual ele realizou cada evento.
- Um jogador que participe pelos dois lados deverá contar uma única vez como participante da partida em suas estatísticas individuais. O administrador indicará a equipe pela qual ele atuou predominantemente para atribuição de vitória, empate, derrota e desempenho coletivo.

## 8. Registro de resultados e eventos

### 8.1. Resultado da partida

O administrador deverá registrar o placar final de cada equipe. A partir dele, o sistema determinará vitória, empate ou derrota e calculará os gols marcados, os gols sofridos e o saldo de gols.

### 8.2. Gols e assistências

- Um gol normal deverá ser creditado ao respectivo autor, na equipe em que ele atuava naquele momento.
- Cada gol poderá ter uma assistência individual ou nenhuma assistência.
- Quando informada, a assistência deverá estar vinculada ao gol correspondente e a um jogador da mesma equipe que realizou o gol.
- O sistema deverá permitir o registro de gol contra, atribuindo o gol ao placar da equipe beneficiada e identificando-o separadamente das estatísticas de artilharia e assistência.
- A área de gestão deverá facilitar a conferência da consistência entre o placar final e os gols registrados por equipe.
- Gols de goleiros e reservas serão contabilizados normalmente quando ocorrerem.

### 8.3. Correções posteriores

O administrador poderá corrigir escalações, resultados e eventos de partidas já registradas. Após a alteração, o sistema deverá recalcular as estatísticas, as classificações gerais e dos troféus e os ratings afetados, mantendo os dados consistentes com os registros corrigidos.

## 9. Rating e equilíbrio das equipes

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

O rating de uma equipe será calculado utilizando os ratings de seus integrantes e a configuração do gol. Todos os jogadores de linha integrantes do rodízio terão o mesmo peso. O mesmo cálculo deverá ser aplicado às equipes propostas automaticamente e às equipes editadas pelo administrador.

**Rating da equipe = 0,75 × média dos ratings dos jogadores de linha + 0,25 × força do goleiro.**

A forma exata de atualização dos ratings individuais, incluindo a normalização dos indicadores e a influência do desempenho recente, será definida e testada antes da ativação do sorteio. As estatísticas apuradas nas primeiras dez partidas também servirão para validar a distribuição inicial de pesos e o equilíbrio do modelo.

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
| Forma recente | Desempenho nas últimas cinco partidas de que o atleta participou. |
| Sequência de vitórias | Melhor sequência de vitórias em partidas consecutivas disputadas pelo atleta. |
| Evolução | Histórico e variação do rating do atleta. |
| Duplas | Aproveitamento e histórico de partidas disputadas no mesmo time por dois jogadores. |
| Confrontos diretos | Histórico de partidas em equipes opostas e desempenho entre jogadores. |

O perfil de cada jogador deverá disponibilizar suas estatísticas consolidadas, evolução de rating e histórico de partidas.

### 10.1. Ranking de goleiros

Os jogadores que atuarem no gol deverão possuir indicadores específicos.

- Partidas na posição de goleiro.
- Gols sofridos atribuíveis ao atleta enquanto esteve no gol.
- Média de gols sofridos.
- Aproveitamento das partidas na posição.
- Partidas inteiras no gol concluídas sem sofrer gols.
- Evolução do desempenho como goleiro.

O cálculo dos indicadores relacionados diretamente ao tempo no gol dependerá de informação suficiente sobre a atuação do goleiro. O revezamento deverá ser identificado para evitar atribuições individuais indevidas.

## 11. Troféus simbólicos e retrospectiva anual

Os troféus serão reconhecimentos simbólicos baseados nas classificações estatísticas de cada temporada. O sistema deverá calcular os rankings dos troféus ao longo do ano e permitir a identificação dos primeiros colocados e dos líderes ao encerramento da temporada.

O administrador deverá controlar a divulgação desses rankings por meio de um único ajuste no menu de gestão. A divulgação pública começará desabilitada.

- Enquanto a divulgação estiver desabilitada, os rankings de troféus e seus líderes estarão disponíveis apenas na gestão. A página, o menu, os destaques e as informações correspondentes nas demais áreas públicas deverão ficar ocultos, inclusive em consultas diretas aos dados destinados à aplicação pública.
- Ao habilitar a divulgação, o site público deverá apresentar os rankings atualizados de cada troféu.
- O administrador poderá desabilitar novamente a divulgação a qualquer momento. O cálculo e o armazenamento do histórico continuarão normalmente.

| Troféu simbólico | Critério |
|---|---|
| Goleador do Ano | Maior quantidade de gols. |
| Garçom do Ano | Maior quantidade de assistências. |
| Craque do Ano | Maior rating no encerramento da temporada. |
| Vencedor do Ano | Maior quantidade de vitórias. |
| Matador | Maior média de gols por partida. |
| Muralha | Melhor média de gols sofridos como goleiro. |
| Melhor Dupla | Melhor aproveitamento de jogadores atuando juntos. |
| Presença Garantida | Maior quantidade de participações. |
| Revelação do Ano | Maior evolução de rating durante a temporada. |
| Inimigo do Gol | Menor média de gols marcados por partida entre os jogadores de linha elegíveis. |
| O Importante É Participar | Maior quantidade de derrotas acumuladas na temporada. |
| Pé Frio | Menor aproveitamento na temporada. |
| Garçom de Férias | Menor média de assistências por partida entre os jogadores de linha elegíveis. |
| Mão de Alface | Maior média de gols sofridos como goleiro. |
| Dupla da Zica | Menor aproveitamento entre as duplas de jogadores que atuaram juntos. |
| Jejum Eterno | Maior sequência de partidas disputadas sem marcar gol entre os jogadores de linha elegíveis. |
| Artilheiro do Prejuízo | Maior quantidade de gols marcados por equipes que perderam a respectiva partida. |
| Rei do Empate | Maior quantidade de empates acumulados na temporada. |

Os rankings de troféus deverão aplicar os seguintes critérios de elegibilidade.

| Categorias | Participação mínima na temporada |
|---|---|
| Goleador do Ano, Garçom do Ano, Vencedor do Ano, Presença Garantida, O Importante É Participar, Artilheiro do Prejuízo e Rei do Empate | Livre, desde que exista participação elegível. |
| Craque do Ano, Matador, Revelação do Ano, Inimigo do Gol, Pé Frio, Garçom de Férias e Jejum Eterno | 15 partidas disputadas. |
| Muralha e Mão de Alface | 10 partidas completas no gol. |
| Melhor Dupla e Dupla da Zica | 10 partidas disputadas juntos. |

Os troféus individuais de rating, aproveitamento, médias e sequências utilizarão o período da temporada. No Troféu Revelação, será considerada a diferença entre o rating inicial e final da temporada, tomando o fim do período provisório como referência inicial para novos atletas.

Em caso de empate no critério de um troféu, a primeira colocação será compartilhada.

Cada ranking de troféu deverá exibir seu critério, os requisitos de participação, a unidade do indicador e a regra de empate. A explicação estará disponível ao administrador e, quando a divulgação estiver habilitada, aos visitantes do site por uma ação de informação próxima ao título do troféu.

Os goleiros de aluguel poderão participar dos rankings dos troféus para os quais estejam elegíveis, incluindo o Troféu Muralha.

O sistema também deverá oferecer uma retrospectiva anual com as estatísticas individuais dos atletas. Os resultados e o histórico dos troféus simbólicos integrantes dessa retrospectiva estarão sujeitos à mesma configuração de visibilidade.

## 12. Estrutura do site

| Área pública | Conteúdo |
|---|---|
| Início | Visão geral, próxima partida e destaques. |
| Escalação | Composição confirmada das equipes e respectivas forças na quadra. |
| Ranking | Classificação geral, classificação de goleiros e indicadores. |
| Jogadores | Perfis, estatísticas individuais e histórico. |
| Partidas | Resultados, equipes e eventos das partidas anteriores. |
| Troféus | Rankings e líderes da temporada, visíveis somente quando habilitados pelo administrador. |
| Retrospectiva | Resumo anual do desempenho e conquistas. |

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

As regras funcionais estão acordadas. O desenvolvimento deverá definir e testar os detalhes da atualização matemática do rating, a normalização do saldo de gols, a contribuição de cada indicador individual e a influência dos últimos cinco jogos. O histórico das primeiras dez partidas será utilizado para calibrar os parâmetros antes da liberação do sorteio inteligente. Ajustes de calibração deverão ser refletidos nas explicações públicas dos cálculos.

## 15. Cenário operacional de referência

1. Antes de terça-feira, os jogadores confirmam presença pelo WhatsApp.
2. O administrador seleciona os atletas confirmados, define goleiros e reservas e monta ou gera as equipes.
3. Se houver inclusão de um jogador de última hora ou uma troca manual, os ratings das equipes são atualizados imediatamente.
4. O administrador confirma a escalação.
5. Após a partida, registra as equipes efetivas, o placar, os gols, as assistências e as ocorrências relevantes.
6. A partida é finalizada e o sistema atualiza automaticamente as estatísticas e avaliações.
7. Os jogadores consultam os resultados, rankings e perfis pelo site público, sem login.

