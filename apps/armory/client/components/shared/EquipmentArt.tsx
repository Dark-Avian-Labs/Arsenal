export function EquipmentArt({ name, imagePath }: { name: string; imagePath?: string }) {
  return (
    <span className="loadout-art">
      <span aria-hidden className="loadout-initials">
        {name.slice(0, 2).toUpperCase()}
      </span>
      {imagePath && (
        <img
          loading="lazy"
          alt=""
          src={'/images' + imagePath}
          onError={(e) => (e.currentTarget.hidden = true)}
        />
      )}
    </span>
  );
}
