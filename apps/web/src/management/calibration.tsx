import { formatRating } from '../lib/format-rating';
import { useState } from 'react';
import { Button } from '../components/ui/button';
import type { CalibrationEntry, CalibrationKey, CalibrationStatus } from '@idg/shared';
import { Card } from '../components/ui/card';
import { api, message } from './api';

const labels = {
  favorites: 'Aproveitamento dos favoritos',
  balanced: 'Equilíbrio confirmado',
  blowouts: 'Goleadas inesperadas',
  stability: 'Variação média do rating',
  improvement: 'Redução do erro de previsão',
  simulation: 'Simulações válidas',
};
const grades = { pass: 'Aprovado', watch: 'Atenção', fail: 'Reprovado', insufficient: 'Amostra insuficiente' };
const recommendations = {
  collect: 'Coleta em andamento', review: 'Manter em observação',
  recalibrate: 'Revisar antes de aprovar', ready: 'Recomenda-se a aprovação',
};
const bands = { balanced: 'Equilibrado', slight: 'Leve', moderate: 'Moderado', strong: 'Forte' };
const number = (value: number | null) => value === null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function Indicator({ data, name }: { data: CalibrationStatus; name: CalibrationKey }) {
  const { value, count, grade, target, limit, minimum, lowerIsBetter } = data.metrics[name];
  const unit = name === 'stability' ? ' pts' : '%';
  const format = name === 'stability' ? (n: number | null) => formatRating(n, '—') : number;
  const countLabel = name === 'stability' ? (count === 1 ? 'atuação' : 'atuações')
    : name === 'simulation' ? (count === 1 ? 'simulação' : 'simulações') : (count === 1 ? 'jogo' : 'jogos');
  const descriptions = {
    favorites: 'Diferença acima de 3 pontos. Vitória vale 100%, empate 50% e derrota 0%.',
    balanced: 'Jogos com até 2 gols de saldo entre os que tinham até 3 pontos de diferença de força.',
    blowouts: 'Jogos com 5 ou mais gols de saldo entre os que tinham até 3 pontos de diferença de força.',
    stability: 'Média das variações absolutas por atuação após as ' + data.provisionalGames + ' primeiras de cada jogador.',
    improvement: 'Redução do erro quadrático médio em relação à expectativa fixa de 50 para cada time.',
    simulation: 'Verifica participantes, bloqueio, goleiros, tamanho dos times e diferença de força.',
  };
  const undefinedGain = name === 'improvement' && data.neutralError === 0;
  const skipped = name === 'simulation' ? data.validMatches - count : 0;
  return <article className="calibration-indicator">
    <h3>{labels[name]}</h3>
    <div className="row"><strong>{format(value)}{value !== null && unit}</strong>
      <span className="calibration-grade" data-grade={grade}>{undefinedGain ? 'Sem comparação' : grades[grade]}</span>
    </div>
    <p>{count} {countLabel}{count < minimum && ' · mínimo de ' + minimum}</p>
    {skipped > 0 && <p>{skipped} {skipped === 1 ? 'partida sem simulação' : 'partidas sem simulação'} · veja o histórico</p>}
    <p className="muted">{undefinedGain ? 'Todos os jogos terminaram empatados. O erro neutro é zero.' : descriptions[name]}</p>
    <footer>Meta {lowerIsBetter ? '≤' : '≥'} {format(target)}{unit} · Reprova {lowerIsBetter ? '>' : '<'} {format(limit)}{unit}</footer>
  </article>;
}

function HistoryRow({ entry }: { entry: CalibrationEntry }) {
  const { difference, score, simulation } = entry;
  return <li>
    <div><b>{entry.date.split('-').reverse().join('/')} · #{entry.id}</b><p>{entry.format} × {entry.format}</p></div>
    <div><b>{entry.favoritism === 'balanced' ? 'Equilibrado' : 'Favorito ' + (difference > 0 ? 'A' : 'B') + ' · ' + bands[entry.favoritism]}</b>
      <p>Força A − B {formatRating(difference)}</p></div>
    <div><b>A {score.A} × {score.B} B</b><p>Saldo A {entry.margin}</p></div>
    <div>Expectativa A {number(entry.predictedA)}<p>Resultado A {entry.actualA}</p></div>
    <div>{'skipped' in simulation ? <>Não aplicável<p>{simulation.skipped}</p></> :
      'error' in simulation ? <span className="form-error">{simulation.error}</span> : <>
      Simulação {formatRating(simulation.difference)}<p>Mínimo {formatRating(simulation.minimum)}</p></>}</div>
  </li>;
}

function CalibrationDetails({ data }: { data: CalibrationStatus }) {
  return <div className="calibration-details">
    <details><summary>Critérios de avaliação e aprovação</summary>
      <p>Usamos a escalação efetiva e os ratings anteriores a cada partida, em ordem cronológica. O favoritismo é leve acima de 3 até 5 pontos, moderado acima de 5 até 10 e forte acima de 10.</p>
      <p>O saldo absoluto de 0 a 2 gols indica equilíbrio, de 3 a 4 indica desequilíbrio e a partir de 5 indica goleada.</p>
      <p>Após {data.requiredMatches} jogos, recomendamos aprovação com redução do erro de pelo menos {data.metrics.improvement.target}%, todas as simulações aplicáveis válidas, amostras suficientes e nenhum indicador reprovado. Alertas nos demais indicadores aparecem como ressalvas.</p>
      <p>Uma reprovação pede revisão. Amostra insuficiente ou redução do erro abaixo da meta mantém o modelo em observação quando não há reprovações.</p>
      <p>Os indicadores estatísticos exigem 5 observações cada. Valores entre a meta e a reprovação indicam atenção. A classificação usa os valores sem arredondamento.</p>
      <p>Cada simulação mantém os goleiros e bloqueia um jogador de linha no time A para testar a regra. Aceitamos até um participante de diferença e até {formatRating(data.drawTolerance)} ponto acima da menor diferença possível. A simulação testa as regras do sorteio. O equilíbrio em campo depende dos resultados reais.</p>
      <p>A primeira revisão ocorre aos 10 jogos, depois aos 15, 20, 30 e 50. A partir daí, a cada 25 partidas.</p>
    </details>
    <details><summary>Erro de previsão e peso dos goleiros</summary>
      <p>Erro quadrático médio do modelo <b>{number(data.modelError)}</b> · Referência neutra <b>{number(data.neutralError)}</b></p>
      <p>Quanto menor o erro, melhor. Os cenários variam o peso do gol na força coletiva e mantêm os ratings pré-jogo. Nenhum parâmetro é alterado.</p>
      <ul className="calibration-scenarios">{data.keeperScenarios.map(({ weight, error }) =>
        <li key={weight} className={weight === data.keeperWeight ? 'current' : ''}>
          <b>{weight}% gol · {100 - weight}% linha</b><p>Erro {number(error)}{weight === data.keeperWeight && ' · atual'}</p>
        </li>)}</ul>
    </details>
    <details><summary>Histórico de partidas e simulações ({data.validMatches})</summary>
      {data.validMatches === 0 ? <p>O histórico aparecerá após a primeira partida finalizada.</p> : <>
        <p>Para o time A, vitória vale 100, empate 50 e derrota 0. A simulação mostra a diferença de força sugerida e o mínimo possível com as mesmas restrições.</p>
        <ol className="calibration-history">{data.sample.map((entry) => <HistoryRow key={entry.id} entry={entry} />)}</ol>
      </>}
    </details>
  </div>;
}

export function CalibrationPanel() {
  const [data, setData] = useState<CalibrationStatus | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function load() {
    setPending(true); setError('');
    try { setData(await api<CalibrationStatus>('admin/calibration')); }
    catch (failure) { setError(message(failure)); }
    finally { setPending(false); }
  }
  return <Card className="management-card calibration-panel">
    <div className="row"><h2>Calibração da escalação</h2>{data && <span className="public-badge">Modelo {data.modelVersion}</span>}</div>
    <Button variant="outline" disabled={pending} onClick={() => void load()}>{data ? 'Atualizar análise' : 'Analisar partidas'}</Button>
    {error ? <p role="alert" className="form-error">{error}</p> : pending ? <p role="status">Analisando partidas…</p> : data && <>
      <div className="calibration-overview">
        <div><span>Recomendação</span><strong>{data.recommendation === 'ready' && Object.values(data.metrics).some((metric) => metric.grade === 'watch')
          ? 'Aprovação com ressalvas' : recommendations[data.recommendation]}</strong>
          <p>Próxima revisão com {data.nextReview} partidas</p></div>
        <div><span>Histórico completo</span><strong>{data.validMatches} {data.validMatches === 1 ? 'partida válida' : 'partidas válidas'}</strong>
          <progress aria-label="Coleta inicial" value={Math.min(data.validMatches, data.requiredMatches)} max={data.requiredMatches} />
          <p>Mínimo de {data.requiredMatches} partidas para liberar</p></div>
        <div><span>Decisão administrativa</span><strong>{data.drawAvailable ? 'Sorteio liberado' : 'Sorteio indisponível'}</strong>
          <p>{data.approved ? 'Modelo aprovado' : 'Aguardando aprovação do modelo'}</p></div>
      </div>
      <p className="muted">O administrador decide sobre a liberação. A aprovação da versão é registrada no servidor. O diagnóstico não altera o acesso ao sorteio.</p>
      <div className="calibration-grid">{(Object.keys(labels) as CalibrationKey[]).map((name) =>
        <Indicator key={name} name={name} data={data} />)}</div>
      <CalibrationDetails data={data} />
    </>}
  </Card>;
}
