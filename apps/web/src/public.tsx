import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, ChartNoAxesColumnIncreasing, ClipboardList, House, History, Users } from 'lucide-react';
import { Space } from './components/space';
import type { NavigationItem } from './components/shell';
import './styles.css';

const items: NavigationItem[] = [
  { label: 'Início', path: '/', icon: House, description: 'Visão geral da temporada.' },
  { label: 'Escalação', path: '/escalacao', icon: ClipboardList, description: 'Composição confirmada dos times.' },
  { label: 'Ranking', path: '/ranking', icon: ChartNoAxesColumnIncreasing, description: 'Classificações e desempenho.' },
  { label: 'Jogadores', path: '/jogadores', icon: Users, description: 'Perfis e histórico dos atletas.' },
  { label: 'Partidas', path: '/partidas', icon: CalendarDays, description: 'Resultados e histórico de jogos.' },
  { label: 'Retrospectiva', path: '/retrospectiva', icon: History, description: 'Resumo anual da temporada.' },
];

createRoot(document.getElementById('root')!).render(<StrictMode><Space items={items} /></StrictMode>);
