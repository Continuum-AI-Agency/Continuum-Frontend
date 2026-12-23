'use client';

// The Optimizer, naming a Meta purchase the way the brand does (PurchaseWordsProvider). The page
// loads this one; the tab itself stays free of where its words come from.

import type { ComponentProps } from 'react';
import { OptimizerTab } from './OptimizerTab';
import { PurchaseWordsProvider } from './PurchaseWordsProvider';

export function NamedOptimizerTab(props: ComponentProps<typeof OptimizerTab>) {
  return (
    <PurchaseWordsProvider brandId={props.brandId}>
      <OptimizerTab {...props} />
    </PurchaseWordsProvider>
  );
}
