import { useMemo } from 'react';
import { encode } from 'uqr';
import { cn } from '@/lib/utils';

/** A QR code as one SVG path: dark modules on a white card, with the quiet zone uqr adds. */
export function QrCode({
  text,
  label,
  className,
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const { size, path } = useMemo(() => {
    const qr = encode(text, { ecc: 'M', border: 2 });
    const cells = qr.data.flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
    );
    return { size: qr.size, path: cells.join('') };
  }, [text]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cn('rounded-2xl bg-white', className)}
    >
      <path d={path} fill="#0B0A0F" />
    </svg>
  );
}
