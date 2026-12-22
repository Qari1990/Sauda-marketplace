import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/theme';
import { backend } from '@/lib/backend';
import { errorText, useApp } from '@/lib/app-state';
import { CITIES } from '@/lib/catalog';
import { normalizePkPhone } from '@/lib/format';
import { Button, Chip, ErrorBox, Icon, Input, Row, Screen, TopBar, Txt } from '@/components/ui';

export default function Login() {
  const { c } = useTheme();
  const { reloadMe, refresh } = useApp();
  const [step, setStep] = useState<'email' | 'code' | 'profile'>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const usePassword = backend.login === 'password';
  const [isNew, setIsNew] = useState(false);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('Lahore');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const e164 = normalizePkPhone(phone);
  const mail = email.trim().toLowerCase();
  const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail);

  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function go(fn: () => Promise<void>) {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e: any) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  const done = () => { refresh(); router.canGoBack() ? router.back() : router.replace('/'); };

  async function afterLogin(userId: string) {
    const [p, myPhone] = await Promise.all([backend.getProfile(userId), backend.getMyPhone()]);
    await reloadMe();
    if (p?.name) { setName(p.name); if (p.city) setCity(p.city); }
    if (!p?.name || !myPhone) setStep('profile'); else done();
  }

  return (
    <Screen header={<TopBar title="" />} maxWidth={460}>
      <LinearGradient colors={[c.brand, '#18A88A']} style={{ width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={step === 'profile' ? 'person' : 'mail'} size={30} color="#fff" />
      </LinearGradient>

      {step === 'email' && usePassword ? (
        <>
          <Txt v="h1">{isNew ? 'Create your account' : 'Log in'}</Txt>
          <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            autoComplete="email" placeholder="you@example.com" autoFocus />
          <Input label="Password" value={pw} onChangeText={setPw} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} maxLength={72}
            autoComplete={isNew ? 'new-password' : 'current-password'} placeholder="At least 8 characters"
            hint={isNew ? 'Keep it safe: a forgotten password cannot be reset by email yet.' : undefined} />
          <Txt v="smallStrong" color={c.brand} onPress={() => setShow(v => !v)}>{show ? 'Hide password' : 'Show password'}</Txt>
          {err ? <ErrorBox text={err} /> : null}
          <Button title={isNew ? 'Create account' : 'Log in'} size="lg" disabled={!mailOk || pw.length < 8} loading={busy} onPress={() => go(async () => {
            const s = isNew ? await backend.signUp(mail, pw) : await backend.signIn(mail, pw);
            setPw('');
            await afterLogin(s.userId);
          })} />
          <Button kind="ghost" title={isNew ? 'I already have an account' : 'New here? Create an account'} onPress={() => { setIsNew(v => !v); setErr(null); }} />
        </>
      ) : null}

      {step === 'email' && !usePassword ? (
        <>
          <Txt v="h1">Log in with your email</Txt>
          <Txt muted>We'll email you a login code. No password needed.</Txt>
          <Input label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            autoComplete="email" placeholder="you@example.com" autoFocus />
          {err ? <ErrorBox text={err} /> : null}
          <Button title="Send code" size="lg" disabled={!mailOk} loading={busy} onPress={() => go(async () => { await backend.sendOtp(mail); setCode(''); setWait(60); setStep('code'); })} />
        </>
      ) : null}

      {step === 'code' ? (
        <>
          <Txt v="h1">Enter the code</Txt>
          <Txt muted>Sent to {mail}. Check spam too. {backend.mode === 'demo' ? 'Demo mode: use 123456.' : ''}</Txt>
          <Input value={code} onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" placeholder="••••••" autoFocus
            style={{ fontSize: 26, letterSpacing: 10, textAlign: 'center' }} />
          {err ? <ErrorBox text={err} /> : null}
          <Button title="Verify" size="lg" disabled={code.length < 6} loading={busy} onPress={() => go(async () => {
            const s = await backend.verifyOtp(mail, code);
            await afterLogin(s.userId);
          })} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Button kind="ghost" size="sm" title="Change email" onPress={() => { setStep('email'); setCode(''); }} />
            <Button kind="ghost" size="sm" title={wait ? `Resend in ${wait}s` : 'Resend code'} disabled={wait > 0} onPress={() => go(async () => { await backend.sendOtp(mail); setWait(60); })} />
          </Row>
        </>
      ) : null}

      {step === 'profile' ? (
        <>
          <Txt v="h1">Almost done</Txt>
          <Txt muted>On the public offer board you appear as "Buyer 1, 2...". Your name shows on your ads, offers you send and chats.</Txt>
          <Input label="Your name" value={name} onChangeText={setName} placeholder="e.g. Ali Khan" autoFocus maxLength={60} />
          <Input label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="03XX XXXXXXX"
            left={<Txt v="bodyStrong" muted>🇵🇰</Txt>} hint="Never shown on ads. Shared only with the other person after a deal is agreed."
            error={phone.length > 9 && !e164 ? 'Enter a valid Pakistani mobile number' : null} />
          <Txt v="smallStrong">City</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CITIES.slice(0, 10).map(ct => <Chip key={ct} label={ct} on={city === ct} onPress={() => setCity(ct)} />)}
          </View>
          {err ? <ErrorBox text={err} /> : null}
          <Button title="Start using Sauda" size="lg" disabled={name.trim().length < 2 || !e164} loading={busy} onPress={() => go(async () => {
            await backend.setMyPhone(e164!);
            await backend.updateMyProfile({ name: name.trim(), city });
            await reloadMe();
            done();
          })} />
        </>
      ) : null}

      <Row gap={6} style={{ justifyContent: 'center', marginTop: 8 }}>
        <Icon name="lock-closed" size={13} color={c.muted} />
        <Txt v="tiny" muted>By continuing you agree to Sauda's{' '}
          <Txt v="tiny" color={c.brand} onPress={() => router.push('/terms')}>terms</Txt> and{' '}
          <Txt v="tiny" color={c.brand} onPress={() => router.push('/privacy')}>privacy policy</Txt>.</Txt>
      </Row>
    </Screen>
  );
}
