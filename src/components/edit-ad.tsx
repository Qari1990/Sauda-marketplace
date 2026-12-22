import React, { useEffect, useState } from 'react';
import { backend } from '@/lib/backend';
import { errorText } from '@/lib/app-state';
import type { Listing } from '@/lib/types';
import { Button, ErrorBox, Input, Sheet, toast } from './ui';

/** Lets the seller fix the title, price, area and description while the ad has no deal. */
export function EditAdSheet({ listing, visible, onClose, onDone }: { listing: Listing; visible: boolean; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [area, setArea] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setTitle(listing.title); setPrice(String(listing.price)); setArea(listing.area); setDesc(listing.description); setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const n = Number(price.replace(/\D/g, '')) || 0;
  return (
    <Sheet visible={visible} onClose={onClose} title="Edit ad">
      <Input label="Title" value={title} onChangeText={setTitle} maxLength={90} />
      <Input label="Asking price (Rs)" value={n ? n.toLocaleString('en-PK') : ''} onChangeText={setPrice} keyboardType="number-pad" />
      <Input label="Area" value={area} onChangeText={setArea} />
      <Input label="Description" value={desc} onChangeText={setDesc} multiline maxLength={4000} />
      {err ? <ErrorBox text={err} /> : null}
      <Button title="Save changes" size="lg" loading={busy} disabled={title.trim().length < 5 || !n || n > 10_000_000_000} onPress={async () => {
        setBusy(true); setErr(null);
        try {
          await backend.updateListing(listing.id, { title: title.trim(), price: n, area: area.trim(), description: desc.trim() });
          toast('Ad updated');
          onDone(); onClose();
        } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
      }} />
    </Sheet>
  );
}
