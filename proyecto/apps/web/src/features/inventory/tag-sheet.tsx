'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { qrSvgUrl, tagLink } from './qr';

export type TagItem = { id: string; name: string; shortCode: string };
type Printable = TagItem & { src: string };

/**
 * Printable labels: QR of exactly 5 cm with its white margin and the name below, on a grid that fills
 * each page (12 on A4 or Letter) without splitting a label between two pages. Hidden on screen.
 */
function TagSheet({ items }: { items: Printable[] }) {
  return createPortal(
    <div className="print-sheet" aria-hidden>
      {items.map((item) => (
        <div key={item.id} className="print-tag">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.src} alt="" />
          <span>{item.name}</span>
        </div>
      ))}
    </div>,
    document.body,
  );
}

/**
 * Returns `print(items)`, which draws the labels and opens the print dialog, plus the sheet element to
 * render. `printing` is true while the codes are being prepared.
 */
export function useTagPrinter() {
  const [items, setItems] = useState<Printable[] | null>(null);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!items) return;
    let cancelled = false;
    const root = document.documentElement;
    (async () => {
      // Wait until every QR image is decoded so none prints blank.
      const images = [...document.querySelectorAll<HTMLImageElement>('.print-sheet img')];
      await Promise.all(images.map((img) => img.decode().catch(() => undefined)));
      if (cancelled) return;
      root.dataset.print = 'tags';
      setPrinting(false);
      window.addEventListener('afterprint', () => {
        delete root.dataset.print;
        setItems(null);
      }, { once: true });
      window.print();
    })();
    return () => {
      cancelled = true;
    };
  }, [items]);

  async function print(list: TagItem[]) {
    if (!list.length || printing) return;
    setPrinting(true);
    try {
      setItems(await Promise.all(list.map(async (item) => ({ ...item, src: await qrSvgUrl(tagLink(item.shortCode)) }))));
    } catch {
      setPrinting(false);
    }
  }

  return { print, printing, sheet: items ? <TagSheet items={items} /> : null };
}
