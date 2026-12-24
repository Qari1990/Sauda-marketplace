import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '@/theme';
import { backend } from '@/lib/backend';
import { errorText } from '@/lib/app-state';
import { preparePhoto } from '@/lib/photo';
import { ErrorBox, Icon, Txt } from './ui';

export const MAX_PHOTOS = 8;

/** Pick, order and remove ad photos. Used when posting and when editing an ad. */
export function PhotoPicker({ photos, setPhotos, picking, setPicking }: {
  photos: string[]; setPhotos: React.Dispatch<React.SetStateAction<string[]>>; picking: boolean; setPicking: (v: boolean) => void;
}) {
  const { c } = useTheme();
  const [err, setErr] = useState<string | null>(null);

  async function pick() {
    if (picking) return;
    setErr(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS - photos.length, quality: 1,
      });
      if (res.canceled) return;
      setPicking(true);
      let bad = 0;
      for (const a of res.assets.slice(0, MAX_PHOTOS - photos.length)) {
        try {
          const uri = await preparePhoto(a.uri, backend.mode === 'demo');
          setPhotos(p => [...p, uri].slice(0, MAX_PHOTOS));
        } catch { bad++; }
      }
      if (bad) setErr(`${bad} photo${bad > 1 ? 's' : ''} could not be read. Please use JPG or PNG.`);
    } catch (e) { setErr(errorText(e)); } finally { setPicking(false); }
  }

  return (
    <View style={{ gap: 8 }}>
      <Txt v="smallStrong">Photos ({photos.length}/{MAX_PHOTOS})</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 8, paddingRight: 8 }}>
        {photos.length < MAX_PHOTOS ? (
          <Pressable onPress={pick} accessibilityRole="button" accessibilityLabel="Add photos" style={{ width: 96, height: 96, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: c.brand, backgroundColor: c.brandSoft, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <Icon name="camera" size={26} color={c.brand} />
            <Txt v="tiny" color={c.brand}>{picking ? 'Preparing...' : 'Add photos'}</Txt>
          </Pressable>
        ) : null}
        {photos.map((p, i) => (
          <View key={p.slice(-60) + i}>
            <Pressable accessibilityLabel={i ? `Make photo ${i + 1} the cover` : 'Cover photo'} onPress={() => setPhotos(ps => [ps[i], ...ps.filter((_, j) => j !== i)])}>
              <Image source={{ uri: p }} style={{ width: 96, height: 96, borderRadius: 18 }} contentFit="cover" />
            </Pressable>
            {i === 0 ? <View pointerEvents="none" style={{ position: 'absolute', bottom: 6, left: 6, backgroundColor: c.ink, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 }}><Txt v="tiny" color={c.bg}>Cover</Txt></View> : null}
            <Pressable onPress={() => setPhotos(ps => ps.filter((_, j) => j !== i))} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`}
              style={{ position: 'absolute', top: -6, right: -6, backgroundColor: c.danger, borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={15} color="#fff" />
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <Txt v="tiny" muted>Ads with real photos get far more offers. Tap a photo to make it the cover.</Txt>
      {err ? <ErrorBox text={err} /> : null}
    </View>
  );
}
