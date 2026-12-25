'use client';

import dynamic from 'next/dynamic';

// `dynamic` splits a client chunk only from a client module, so General imports this instead of the
// section itself: while PUBLISH_PROVENANCE_RELEASED is false its code never joins the route.
export const LazyPublishProvenanceSection = dynamic(() =>
  import('./PublishProvenanceSection').then((m) => m.PublishProvenanceSection),
);
