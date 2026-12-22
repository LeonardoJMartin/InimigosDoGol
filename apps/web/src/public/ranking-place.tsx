const medals = [
  { icon: '🥇', name: 'ouro' },
  { icon: '🥈', name: 'prata' },
  { icon: '🥉', name: 'bronze' },
];

export function RankingPlace({ place }: { place: number | null }) {
  if (place === null) return <span className="ranking-place" title="Sem colocação" aria-label="Sem colocação">–</span>;
  const medal = medals[place - 1];
  if (medal) {
    const label = `${place}º lugar, medalha de ${medal.name}`;
    return <span className="ranking-place ranking-medal" role="img" aria-label={label} title={label}>{medal.icon}</span>;
  }
  return <span className="ranking-place">{place}º</span>;
}
