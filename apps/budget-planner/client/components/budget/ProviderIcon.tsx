import { paymentProviderIcon } from '../../../shared/providers';

export function ProviderIcon({
  id,
  title,
  className,
}: {
  id: string;
  title: string;
  className?: string;
}) {
  const icon = paymentProviderIcon(id);
  if (!icon) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? 'h-4 w-4 shrink-0'}
      role="img"
      aria-label={title}
      fill="currentColor"
      fillRule={icon.evenodd ? 'evenodd' : undefined}
    >
      <title>{title}</title>
      {icon.paths.map((d, index) => (
        <path key={index} d={d} />
      ))}
    </svg>
  );
}
