import { useEffect, useState } from 'react';

interface Props {
  icon: string | null;
  color: string;
  label: string;
  size?: number;
}

/** Emblema oficial do elo; se a imagem não carregar, mostra um emblema neutro na cor do elo. */
export default function RankEmblem({ icon, color, label, size = 28 }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [icon]);

  if (icon && !failed) {
    return (
      <img
        src={icon}
        alt={label}
        title={label}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="shrink-0 object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={label}>
      <path d="M12 2.5l8 4.5v10l-8 4.5-8-4.5V7z" fill={`${color}22`} stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8.2 11.2L12 7.6l3.8 3.6M8.2 15.4L12 11.8l3.8 3.6" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
