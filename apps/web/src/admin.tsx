import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, ClipboardList, House, Settings, Trophy, Users, BookOpen } from 'lucide-react';
import { Space } from './components/space';
import type { NavigationItem } from './components/shell';
import { Session } from './management/session';
import { PlayersPage } from './management/players';
import { MatchesPage, SeasonsPage } from './management/matches';
import { BackupPanel, BackupProvider, BackupReminder } from './management/backup';
import { TrophyVisibility } from './management/trophy-visibility';
import { TrophiesPage, RetrospectivePage } from './public/awards';
import './styles.css';

const items: NavigationItem[] = [
  { label: 'Início', path: '/', icon: House, description: 'Painel de gestão.' },
  { label: 'Jogadores', path: '/jogadores', icon: Users, description: 'Cadastro e manutenção dos atletas.' },
  { label: 'Escalação', path: '/escalacao', icon: ClipboardList, description: 'Seleção semanal e montagem manual.' },
  { label: 'Partidas', path: '/partidas', icon: CalendarDays, description: 'Registro e correções de resultados.' },
  { label: 'Troféus', path: '/trofeus', icon: Trophy, description: 'Classificações simbólicas da temporada.' },
  { label: 'Retrospectiva', path: '/retrospectiva', icon: BookOpen, description: 'Desempenho anual e conquistas.' },
  { label: 'Configurações', path: '/configuracoes', icon: Settings, description: 'Temporadas e visibilidade dos troféus.' },
];

createRoot(document.getElementById('root')!).render(<StrictMode><Session><BackupProvider><Space items={items} admin notice={<BackupReminder />} pages={{
  '/jogadores': <PlayersPage />, '/escalacao': <MatchesPage key="lineup" lineup />, '/partidas': <MatchesPage key="matches" />,
  '/trofeus': <TrophiesPage admin />, '/retrospectiva': <RetrospectivePage admin />,
  '/configuracoes': <div className="form-stack"><SeasonsPage /><TrophyVisibility /><BackupPanel /></div>,
}} /></BackupProvider></Session></StrictMode>);
