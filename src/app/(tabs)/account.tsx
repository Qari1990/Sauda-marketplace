import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@/theme';
import { backend } from '@/lib/backend';
import { resetDemo } from '@/lib/backend/demo';
import { errorText, useApp } from '@/lib/app-state';
import { memberSince, normalizePkPhone, prettyPhone } from '@/lib/format';
import { CityPicker } from '@/components/city-picker';
import { TrustLine } from '@/components/listing';
import { Avatar, Button, Card, Divider, Empty, Icon, IconName, Input, Row, Screen, Segmented, Sheet, TopBar, Txt, confirmAsk, toast } from '@/components/ui';

function Item({ icon, label, onPress, right }: { icon: IconName; label: string; onPress?: () => void; right?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: pressed && onPress ? c.input : 'transparent' })}>
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={18} color={c.brand} />
      </View>
      <Txt v="bodyStrong" style={{ flex: 1 }}>{label}</Txt>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={c.muted} /> : null)}
    </Pressable>
  );
}

export default function Account() {
  const { c, pref, setPref } = useTheme();
  const { session, me, reloadMe } = useApp();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const e164 = normalizePkPhone(phone);

  async function openEdit() {
    try {
      const [mine, p] = await Promise.all([me ?? backend.getProfile(session!.userId), backend.getMyPhone()]);
      setName(mine?.name ?? ''); setCity(mine?.city ?? ''); setPhone(p ? prettyPhone(p) : ''); setEdit(true); } catch (e: any) { toast(errorText(e)); }
  }
  async function removeAccount() {
    if (!(await confirmAsk('Delete account?', 'Your profile, number, ads, photos, offers and chats will be removed for good. This cannot be undone.'))) return;
    setBusy(true);
    try { await backend.deleteAccount(); toast('Your account was deleted'); router.replace('/'); } catch (e: any) { toast(errorText(e)); } finally { setBusy(false); }
  }

  if (!session) {
    return (
      <Screen header={<TopBar title="Account" back={false} />}>
        <Empty icon="person-circle" title="Welcome to Sauda" text="Log in with your email to sell, send offers and chat."
          action={<Button title="Log in / Sign up" onPress={() => router.push('/login')} style={{ marginTop: 8 }} />} />
        <Card pad={0}>
        <Item icon="help-circle" label="How Sauda works" onPress={() => router.push('/how-it-works')} />
        <Divider />
        <Item icon="document-text" label="Terms of use" onPress={() => router.push('/terms')} />
        <Divider />
        <Item icon="shield-checkmark" label="Privacy policy" onPress={() => router.push('/privacy')} />
        </Card>
        <AppearanceCard pref={pref} setPref={setPref} />
      </Screen>
    );
  }

  const groups = (
    <>
      <Card pad={0}>
        <Item icon="albums" label="My ads" onPress={() => router.push('/my-ads')} />
        <Divider />
        <Item icon="heart" label="Saved ads" onPress={() => router.push('/saved')} />
        <Divider />
        <Item icon="person" label="My public profile" onPress={() => router.push(`/user/${session.userId}`)} />
      </Card>
      <Card pad={0}>
        <Item icon="eye-off" label="Show when I was last online" right={
          <Switch value={me?.show_last_seen ?? true} trackColor={{ true: c.brand, false: c.line }} thumbColor="#fff" {...({ activeThumbColor: '#fff' } as any)}
            onValueChange={async v => { try { await backend.updateMyProfile({ show_last_seen: v }); } catch (e: any) { toast(errorText(e)); } reloadMe(); }} />
        } />
        <Divider />
        <Item icon="lock-closed" label="Phone number: private until a deal" />
        <Divider />
        <Item icon="help-circle" label="How Sauda works" onPress={() => router.push('/how-it-works')} />
        <Divider />
        <Item icon="document-text" label="Terms of use" onPress={() => router.push('/terms')} />
        <Divider />
        <Item icon="shield-checkmark" label="Privacy policy" onPress={() => router.push('/privacy')} />
      </Card>
    </>
  );

  return (
    <Screen header={<TopBar title="Account" back={false} />} maxWidth={720}>
      <Card style={{ gap: 12 }}>
        <Row gap={14}>
          <Avatar name={me?.name || 'You'} size={60} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt v="h2">{me?.name || 'Add your name'}</Txt>
            <Txt v="small" muted>{me?.city ? `${me.city} · ` : ''}member since {me ? memberSince(me.created_at) : ''}</Txt>
          </View>
          <Button size="sm" kind="ghost" title="Edit" icon="create-outline" onPress={openEdit} />
        </Row>
        {me ? <TrustLine p={me} /> : null}
        <Row gap={10}>
          {[['Deals', me?.deals_completed ?? 0], ['Rating', me?.rating_avg ?? '-'], ['Back-outs', me?.backouts ?? 0]].map(([k, v]) => (
            <View key={k as string} style={{ flex: 1, backgroundColor: c.input, borderRadius: 14, padding: 10, alignItems: 'center' }}>
              <Txt v="h2">{String(v)}</Txt>
              <Txt v="tiny" muted>{k}</Txt>
            </View>
          ))}
        </Row>
        {!me?.cnic_verified ? (
          <Row gap={8} style={{ backgroundColor: c.infoSoft, padding: 12, borderRadius: 14 }}>
            <Icon name="shield-checkmark" size={18} color={c.info} />
            <Txt v="small" color={c.info} style={{ flex: 1 }}>Get an "ID verified" badge to receive more offers. (CNIC check coming soon)</Txt>
          </Row>
        ) : null}
      </Card>
      {groups}
      <AppearanceCard pref={pref} setPref={setPref} />
      <Button kind="danger" title="Log out" icon="log-out-outline" onPress={() => { backend.signOut().catch(() => {}); }} />
      <Button kind="ghost" title="Delete my account" icon="trash-outline" loading={busy} onPress={removeAccount} />
      {backend.mode === 'demo' ? (
        <Button kind="ghost" title="Reset demo data" icon="refresh" onPress={async () => {
          if (await confirmAsk('Reset demo?', 'All demo ads, offers and chats go back to the start.')) { await resetDemo(); toast('Demo reset'); }
        }} />
      ) : null}

      <Sheet visible={edit} onClose={() => setEdit(false)} title="Edit profile">
        <Input label="Your name" value={name} onChangeText={setName} placeholder="e.g. Ali Khan" maxLength={60} />
        <Input label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="03XX XXXXXXX"
          hint="Private until a deal is agreed." error={phone.length > 9 && !e164 ? 'Enter a valid Pakistani mobile number' : null} />
        <CityPicker value={city} onChange={setCity} />
        <Button title="Save" loading={saving} disabled={name.trim().length < 2 || !e164 || !city} onPress={async () => {
          setSaving(true);
          try {
            await backend.setMyPhone(e164!);
            await backend.updateMyProfile({ name: name.trim(), city });
            await reloadMe();
            setEdit(false);
            toast('Profile saved');
          } catch (e: any) { toast(errorText(e)); } finally { setSaving(false); }
        }} />
      </Sheet>
    </Screen>
  );
}

function AppearanceCard({ pref, setPref }: { pref: 'system' | 'light' | 'dark'; setPref: (p: 'system' | 'light' | 'dark') => void }) {
  return (
    <Card style={{ gap: 10 }}>
      <Txt v="h3">Appearance</Txt>
      <Segmented value={pref} onChange={setPref} options={[{ id: 'system', label: 'Auto' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} />
    </Card>
  );
}
