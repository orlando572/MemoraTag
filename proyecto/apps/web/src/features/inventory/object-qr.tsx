'use client';

import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { qrPngUrl, qrSvgUrl, tagLink } from './qr';
import { useTagPrinter } from './tag-sheet';

type Props = { id: string; name: string; shortCode?: string | null };

const slug = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'objeto';

export function ObjectQr({ id, name, shortCode }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const { print, printing, sheet } = useTagPrinter();
  const link = shortCode ? tagLink(shortCode) : null;

  useEffect(() => {
    if (!link) return;
    let active = true;
    qrSvgUrl(link).then((url) => active && setSrc(url));
    return () => {
      active = false;
    };
  }, [link]);

  async function download() {
    if (!link) return;
    const anchor = document.createElement('a');
    anchor.href = await qrPngUrl(link);
    anchor.download = `qr-${slug(name)}.png`;
    anchor.click();
  }

  if (!shortCode) return <p className="text-sm text-muted-foreground">Este objeto todavía no tiene código QR.</p>;

  return (
    <div>
      <div className="mx-auto w-full max-w-[220px] rounded-lg border border-border bg-white p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt={`Código QR de ${name}`} className="aspect-square w-full [image-rendering:pixelated]" /> : <div className="aspect-square w-full" />}
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">La app móvil abre este objeto al escanearlo.</p>
      <div className="mt-4 flex flex-col gap-2">
        <Button variant="secondary" onClick={download} disabled={!src}>
          <Download aria-hidden />
          Descargar QR (PNG)
        </Button>
        <Button variant="secondary" onClick={() => print([{ id, name, shortCode }])} disabled={!src || printing}>
          <Printer aria-hidden />
          Imprimir etiqueta
        </Button>
      </div>
      {sheet}
    </div>
  );
}
