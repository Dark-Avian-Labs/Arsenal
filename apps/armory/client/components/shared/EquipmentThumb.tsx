import type { StoredBuild } from '../../types/warframe';
export function EquipmentThumb({
  build,
}: {
  build: Pick<StoredBuild, 'equipment_name' | 'equipment_image'>;
}) {
  return (
    <span
      className="rounded-ui bg-glass-hover text-accent relative grid size-12 shrink-0 place-items-center overflow-hidden font-semibold"
      aria-hidden="true"
    >
      {build.equipment_name.slice(0, 2).toUpperCase()}
      {build.equipment_image && (
        <img
          alt=""
          className="bg-glass absolute inset-0 size-full object-contain"
          key={build.equipment_image}
          src={build.equipment_image}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </span>
  );
}
