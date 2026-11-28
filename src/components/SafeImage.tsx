import { useEffect, useState, type ReactNode } from 'react';

interface Props {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  /** Mostrado quando não há imagem ou quando ela falha ao carregar. */
  fallback?: ReactNode;
  loading?: 'lazy' | 'eager';
}

/** Imagem com fallback seguro: nunca deixa ícone quebrado nem altera o tamanho do card. */
export default function SafeImage({ src, alt = '', className = 'h-full w-full object-cover', fallback = null, loading = 'lazy' }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (!src || failed) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

/** Marcador neutro usado como fallback de itens sem imagem. */
export function ImagePlaceholder({ label, className = '' }: { label?: string; className?: string }) {
  return (
    <div className={`flex h-full w-full items-center justify-center bg-bg text-zinc-700 ${className}`} aria-hidden={label ? undefined : true}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <circle cx="9" cy="10" r="1.8" />
        <path d="M21 16l-5-5-8 8" />
      </svg>
      {label && <span className="sr-only">{label}</span>}
    </div>
  );
}
