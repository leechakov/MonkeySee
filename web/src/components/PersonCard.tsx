import { useState } from 'react';
import { Link } from 'react-router-dom';
import { tmdbImage } from '../lib/format';

/** Figma "PersonCard": headshot (TMDB profile photo) or initials, name, role. Opens the person page. */
export function PersonCard({ p }: { p: { id?: number; name: string; role: string; profilePath: string | null } }) {
  const [broken, setBroken] = useState(false);
  const photo = broken ? null : tmdbImage.profile(p.profilePath);
  const initials = p.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const to = p.id ? `/person?id=${p.id}` : `/person?name=${encodeURIComponent(p.name)}`;
  return (
    <Link to={to} className="group w-[5.75rem] flex-shrink-0 text-center outline-none">
      <div className="mx-auto flex h-[5.5rem] w-[5.5rem] items-center justify-center overflow-hidden rounded-full bg-raised ring-1 ring-line group-hover:ring-line-strong group-focus-visible:ring-2 group-focus-visible:ring-indigo-400">
        {photo ? <img src={photo} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover transition motion-safe:group-hover:scale-105" />
          : <span className="type-heading-section text-ink-secondary">{initials}</span>}
      </div>
      <div className="mt-2 type-caption-strong text-ink-primary" style={{ WebkitLineClamp: 2, display: '-webkit-box', overflow: 'hidden', WebkitBoxOrient: 'vertical' }}>{p.name}</div>
      {p.role && <div className="type-body-xsmall text-ink-muted" style={{ WebkitLineClamp: 2, display: '-webkit-box', overflow: 'hidden', WebkitBoxOrient: 'vertical' }}>{p.role}</div>}
    </Link>
  );
}
