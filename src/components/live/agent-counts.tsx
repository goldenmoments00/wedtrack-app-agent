import React, { useCallback, useState } from 'react';
import { Button } from '@/components/common/button';
import { useLiveRead } from '@/hooks/use-live-read';
import { agentWork } from '@/services/live-auth-runtime';
import { indianDay } from '@/services/studio-calendar';
import { EmptyNote, LivePage, PageTitle } from './live-page';
import { ShootCard } from './shoot-card';

export function AgentCounts() {
  const [pages, setPages] = useState(1);
  const readCounts = useCallback(() => agentWork.shootsToCount(pages), [pages]);
  const live = useLiveRead(readCounts, 'counts');
  const today = indianDay(new Date());
  return (
    <LivePage live={live} place="tab" header={<PageTitle title="Counts to send" message="Open a shoot to tell the studio how many photos or videos you took." />}>
      {({ items, hasMore }) => (
        <>
          {items.length === 0 && <EmptyNote>You have sent every count.</EmptyNote>}
          {items.map(shoot => <ShootCard key={shoot.eventId} shoot={shoot} today={today} />)}
          {hasMore && <Button title="Show older shoots" variant="outline" onPress={() => setPages(pages + 1)} />}
        </>
      )}
    </LivePage>
  );
}
