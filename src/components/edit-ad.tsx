import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { backend } from '@/lib/backend';
import { errorText } from '@/lib/app-state';
import { CATEGORIES, CONDITIONS } from '@/lib/catalog';
import type { Category, Condition, Listing } from '@/lib/types';
import { CityPicker } from './city-picker';
import { PhotoPicker } from './photo-picker';
import { Button, Chip, ErrorBox, Input, Sheet, Txt, toast } from './ui';

/** Lets the seller change anything on the ad while it has no deal. */
export function EditAdSheet({ listing, visible, onClose, onDone }: { listing: Listing; visible: boolean; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<Category>(listing.category);
  const [condition, setCondition] = useState<Condition>(listing.condition);
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [desc, setDesc] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setTitle(listing.title); setPrice(String(listing.price)); setArea(listing.area); setDesc(listing.description); setErr(null);
    setCategory(listing.category); setCondition(listing.condition); setCity(listing.city); setPhotos(listing.photos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const n = Number(price.replace(/\D/g, '')) || 0;
  return (
    <Sheet visible={visible} onClose={onClose} title="Edit ad">
      <PhotoPicker photos={photos} setPhotos={setPhotos} picking={picking} setPicking={setPicking} />
      <Input label="Title" value={title} onChangeText={setTitle} maxLength={90} />
      <Input label="Asking price (Rs)" value={n ? n.toLocaleString('en-PK') : ''} onChangeText={setPrice} keyboardType="number-pad" />
      <Txt v="smallStrong">Category</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CATEGORIES.map(x => <Chip key={x.id} label={x.label} on={category === x.id} onPress={() => setCategory(x.id)} />)}
      </View>
      <Txt v="smallStrong">Condition</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CONDITIONS.map(x => <Chip key={x.id} label={x.label} on={condition === x.id} onPress={() => setCondition(x.id)} />)}
      </View>
      <CityPicker value={city} onChange={setCity} />
      <Input label="Area" value={area} onChangeText={setArea} maxLength={80} />
      <Input label="Description" value={desc} onChangeText={setDesc} multiline maxLength={4000} />
      {err ? <ErrorBox text={err} /> : null}
      <Button title="Save changes" size="lg" loading={busy} disabled={picking || title.trim().length < 5 || !n || n > 10_000_000_000} onPress={async () => {
        setBusy(true); setErr(null);
        try {
          await backend.updateListing(listing.id, { title: title.trim(), price: n, category, condition, city, area: area.trim(), description: desc.trim(), photos }, listing.photos);
          toast('Ad updated');
          onDone(); onClose();
        } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
      }} />
    </Sheet>
  );
}
