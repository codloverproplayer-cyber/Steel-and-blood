interface M1GarandIconProps {
  className?: string;
  src?: string;
  alt?: string;
}

/**
 * Crisp side-profile white silhouette rendered directly from the weapon's 3D .glb model
 * via `scripts/render_weapon_icon.py`.
 */
export function M1GarandIcon({
  className = 'w-24 h-7',
  src = '/assets/icons/m1_garand.png',
  alt = 'M1 Garand',
}: M1GarandIconProps) {
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`object-contain select-none pointer-events-none ${className}`}
    />
  );
}
