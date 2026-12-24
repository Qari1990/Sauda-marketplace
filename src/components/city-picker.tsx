import React, { useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { CITIES } from '@/lib/catalog';
import { Chip, Icon, Input, Txt } from './ui';

/** Big cities as chips, every other city by typing its name. */
export function CityPicker({ value, onChange, any }: { value: string; onChange: (city: string) => void; any?: string }) {
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const found = t ? CITIES.filter(x => x.toLowerCase().includes(t)).slice(0, 8) : CITIES.slice(0, 8);
  const list = value && !t && !found.includes(value) ? [value, ...found] : found;
  return (
    <View style={{ gap: 8 }}>
      <Txt v="smallStrong">City</Txt>
      <Input value={q} onChangeText={setQ} placeholder="Search your city" autoCorrect={false} left={<Icon name="search" size={17} color={c.muted} />} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {any && !t ? <Chip label={any} on={!value} onPress={() => onChange('')} /> : null}
        {list.map(x => <Chip key={x} label={x} on={value === x} onPress={() => { onChange(x); setQ(''); }} />)}
        {t && !found.length ? <Txt v="small" muted>No city found. Pick the nearest big city.</Txt> : null}
      </View>
    </View>
  );
}
