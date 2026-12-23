import { ArrowRight, CalendarDays, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { currentSeason, type NavigationItem } from './shell';
import type { ReactNode } from 'react';

export function Home({ items, admin = false, children }: { items: NavigationItem[]; admin?: boolean; children?: ReactNode }) {
  const sections = items.filter((item) => item.path !== '/');
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-label">{admin ? <LockKeyhole size={15} /> : <CalendarDays size={15} />} Temporada {currentSeason()}</div>
          <h1>{admin ? 'Gestão do futebol' : 'O futebol é amador. A resenha é profissional.'}</h1>
          <p>{admin ? 'Cadastro, organização dos times e registro das partidas em um só lugar.' : 'Acompanhe as escalações, partidas e o desempenho dos jogadores do Inimigos do Gol.'}</p>
          {!admin && <Button asChild className="hero-button"><Link to="/partidas">Ver partidas <ArrowRight size={18} /></Link></Button>}
        </div>
        <div className="pitch" aria-hidden="true"><div className="pitch-center" /><div className="pitch-box pitch-box-start" /><div className="pitch-box pitch-box-end" /><div className="pitch-spot" /></div>
      </section>
      {children}
      <section className="section-heading"><h2>{admin ? 'Áreas de gestão' : 'Dentro de campo'}</h2><p>{admin ? 'Gerencie os jogadores, times e partidas da temporada.' : 'Explore as seções da temporada.'}</p></section>
      <div className="section-grid">
        {sections.map(({ label, path, description, icon: Icon }) => (
          <Card key={path} className="section-card">
            <Link to={path} className="section-link"><span className="section-icon"><Icon size={23} aria-hidden="true" /></span><div><h3>{label}</h3><p>{description}</p></div><ArrowRight className="section-arrow" size={19} aria-hidden="true" /></Link>
          </Card>
        ))}
      </div>
    </>
  );
}

export function FoundationPage({ item, admin = false }: { item: NavigationItem; admin?: boolean }) {
  const Icon = item.icon;
  return (
    <>
      <h1 className="page-title">{item.label}</h1>
      <p className="page-description">{item.description}</p>
      <Card className="empty-state"><span className="section-icon"><Icon size={28} aria-hidden="true" /></span><h2>{admin ? 'Área em preparação' : 'Em preparação para a temporada'}</h2><p>{admin ? 'Esta área está prevista para as próximas etapas do projeto.' : 'As informações desta seção estarão disponíveis nas próximas etapas do projeto.'}</p><Button variant="outline" asChild><Link to="/">Voltar ao início</Link></Button></Card>
    </>
  );
}

export function NotFound() {
  return <Card className="empty-state"><h1>Página indisponível</h1><p>Esse endereço não está disponível.</p><Button asChild><Link to="/">Voltar ao início</Link></Button></Card>;
}
