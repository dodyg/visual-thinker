import { symbolById } from "./symbols";

/** The same local artwork is used in the picker, canvas, slides and exported SVG. */
export function SymbolArt({
  id,
  x,
  y,
  size,
  color,
}: {
  id: string;
  x: number;
  y: number;
  size: number;
  color: string;
}) {
  const def = symbolById.get(id);
  if (!def) return null;
  if (def.src)
    return (
      <image x={x} y={y} width={size} height={size} href={def.src} preserveAspectRatio="xMidYMid meet" />
    );
  const Icon = def.icon;
  return Icon ? <Icon x={x} y={y} size={size} color={color} strokeWidth={1.65} /> : null;
}
