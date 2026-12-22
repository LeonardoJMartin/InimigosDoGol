import { ChevronDown, ChevronUp } from 'lucide-react';

export function DetailsToggle({ expanded, controls, onToggle }: { expanded: boolean; controls: string; onToggle: () => void }) {
  return <button type="button" className="public-link public-details-toggle" aria-expanded={expanded} aria-controls={controls} onClick={onToggle}>
    {expanded ? 'Ocultar detalhes' : 'Ver detalhes'}
    {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
  </button>;
}
