import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@/theme';
import { backend } from '@/lib/backend';
import { errorText, useApp, useLoad } from '@/lib/app-state';
import { CATEGORIES, CONDITIONS } from '@/lib/catalog';
import type { Category, Condition } from '@/lib/types';
import { CityPicker } from '@/components/city-picker';
import { PhotoPicker } from '@/components/photo-picker';
import { PriceCheck } from '@/components/offers';
import { Button, Chip, Empty, ErrorBox, Icon, Input, Row, Screen, TopBar, Txt, toast } from '@/components/ui';

export default function Sell() {
  const { c } = useTheme();
  const { session, me, refresh } = useApp();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [condition, setCondition] = useState<Condition>('used');
  const [price, setPrice] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const shownCity = picked ?? (me?.city || '');
  const [area, setArea] = useState('');
  const [desc, setDesc] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = Number(price.replace(/\D/g, '')) || 0;
  const { data: insight } = useLoad(
    async () => (category && title.trim().length >= 3 ? backend.priceInsight(category, title) : null),
    [category, title.trim().toLowerCase()],
  );

  if (!session) {
    return (
      <Screen header={<TopBar title="Sell something" back={false} />}>
        <Empty icon="add-circle" title="Post your ad for free" text="Log in with your email to post. Your number stays private until you agree on a deal."
          action={<Button title="Log in to sell" onPress={() => router.push('/login')} style={{ marginTop: 8 }} />} />
      </Screen>
    );
  }

  async function submit() {
    setErr(null);
    if (title.trim().length < 5) return setErr('Write a clear title (at least 5 letters).');
    if (!category) return setErr('Choose a category.');
    if (!n) return setErr('Enter your asking price.');
    if (n > 10_000_000_000) return setErr('That price is too high. Please check it.');
    if (me && !shownCity) return setErr('Choose your city.');
    setBusy(true);
    try {
      // the profile may still be loading on a slow connection
      const city = shownCity || (await backend.getProfile(session!.userId))?.city;
      if (!city) throw new Error('Choose your city.');
      const l = await backend.createListing({ title: title.trim(), description: desc.trim(), category, condition, price: n, city, area: area.trim(), photos });
      toast('Your ad is live!');
      setTitle(''); setCategory(null); setPrice(''); setArea(''); setDesc(''); setPhotos([]);
      refresh();
      router.push(`/listing/${l.id}`);
    } catch (e: any) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Sell something" back={false} />} maxWidth={720}>
      <PhotoPicker photos={photos} setPhotos={setPhotos} picking={picking} setPicking={setPicking} />

      <Input label="Title" value={title} onChangeText={setTitle} placeholder="e.g. iPhone 13 128GB, PTA approved" maxLength={90} />

      <View style={{ gap: 8 }}>
        <Txt v="smallStrong">Category</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATEGORIES.map(cat => <Chip key={cat.id} label={cat.label} icon={cat.icon as any} on={category === cat.id} onPress={() => setCategory(cat.id)} />)}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Txt v="smallStrong">Condition</Txt>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {CONDITIONS.map(cd => <Chip key={cd.id} label={cd.label} on={condition === cd.id} onPress={() => setCondition(cd.id)} />)}
        </Row>
      </View>

      <Input label="Asking price (Rs)" value={n ? n.toLocaleString('en-PK') : ''} onChangeText={setPrice} keyboardType="number-pad" placeholder="e.g. 145,000"
        hint="Buyers can send offers below this. Offers under 40% are blocked automatically." />
      <PriceCheck insight={insight} price={n || undefined} />

      <CityPicker value={shownCity} onChange={setPicked} />
      <Input label="Area (optional)" value={area} onChangeText={setArea} placeholder="e.g. DHA Phase 5" maxLength={80} />
      <Input label="Description" value={desc} onChangeText={setDesc} multiline maxLength={4000}
        placeholder="Condition, age, what's included, reason for selling..." />

      <Row gap={8} style={{ backgroundColor: c.brandSoft, padding: 12, borderRadius: 14, alignItems: 'flex-start' }}>
        <Icon name="lock-closed" size={17} color={c.brand} />
        <Txt v="small" color={c.brand} style={{ flex: 1 }}>Your phone number is never shown on the ad. It is shared only with the buyer whose offer you accept.</Txt>
      </Row>
      {err ? <ErrorBox text={err} /> : null}
      <Button title={busy ? 'Posting...' : 'Post ad'} icon="rocket" size="lg" loading={busy} disabled={picking} onPress={submit} />
    </Screen>
  );
}
