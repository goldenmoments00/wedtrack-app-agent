import React from 'react';
import type { AgentScreenName } from '@/context/auth-state';
import { AgentCalendar } from './agent-calendar';
import { AgentCounts } from './agent-counts';
import { AgentHome } from './agent-home';
import { AgentPay } from './agent-pay';
import { AgentShoot } from './agent-shoot';

/** What an agent sees in live mode in the place of a demo screen. */
export function AgentScreen({ name, params }: { name: AgentScreenName; params?: object }) {
  switch (name) {
    case 'index': return <AgentHome />;
    case 'orders': return <AgentCounts />;
    case 'work': return <AgentCalendar />;
    case 'schedule': return <AgentPay />;
    case 'events/[id]': {
      const eventId = params && 'id' in params ? String(params.id) : '';
      return <AgentShoot key={eventId} eventId={eventId} />;
    }
  }
}
