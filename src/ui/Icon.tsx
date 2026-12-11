import { iconUrl } from './icons';

/** A pixel-art icon at a whole-number scale of 16 px (16, 32, 48), always nearest-neighbour. */
export function Icon({ id, size = 32 }: { id: string; size?: 16 | 32 | 48 }) {
  return <img className="dw-icon" src={iconUrl(id)} width={size} height={size} alt="" draggable={false} />;
}
