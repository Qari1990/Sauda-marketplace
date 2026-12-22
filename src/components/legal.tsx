import React from 'react';
import { Card, Screen, TopBar, Txt } from '@/components/ui';

export const LEGAL_UPDATED = '22 December 2026';
/** Public support address. Set EXPO_PUBLIC_CONTACT_EMAIL before the real launch. */
export const CONTACT_EMAIL = process.env.EXPO_PUBLIC_CONTACT_EMAIL || 'our support email (will be added before launch)';

export function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: [string, string[]][] }) {
  return (
    <Screen header={<TopBar title={title} />} maxWidth={720}>
      <Txt v="small" muted>Last updated: {LEGAL_UPDATED}</Txt>
      <Txt>{intro}</Txt>
      {sections.map(([h, ps]) => (
        <Card key={h} style={{ gap: 8 }}>
          <Txt v="h3">{h}</Txt>
          {ps.map(p => <Txt key={p} v="small">{p}</Txt>)}
        </Card>
      ))}
    </Screen>
  );
}
