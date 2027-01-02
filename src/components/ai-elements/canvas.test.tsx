import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, render as renderBare } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { render } from '@/i18n/__tests__/render';
import commonEs from '../../../messages/common/es.json';

let receivedProps: Record<string, unknown> = {};

mock.module('@xyflow/react', () => ({
  ReactFlow: ({ children, ...props }: { children?: ReactNode } & Record<string, unknown>) => {
    receivedProps = props;
    return <div>{children}</div>;
  },
  Background: () => <div data-testid="canvas-background" />,
}));

import { Canvas } from './canvas';

afterEach(() => {
  cleanup();
  receivedProps = {};
});

describe('Canvas', () => {
  it('uses the supported React Flow option to hide attribution', () => {
    render(<Canvas proOptions={{ hideAttribution: false }} />);

    expect(receivedProps.proOptions).toEqual({ hideAttribution: true });
  });

  it('names the zoom and fit controls in the reader language, on the buttons and their tooltips', () => {
    render(<Canvas />);
    expect(receivedProps.ariaLabelConfig).toMatchObject({
      'controls.ariaLabel': 'View controls',
      'controls.zoomIn.ariaLabel': 'Zoom in',
      'controls.zoomOut.ariaLabel': 'Zoom out',
      'controls.fitView.ariaLabel': 'Fit view',
      'controls.interactive.ariaLabel': 'Lock or unlock editing',
    });

    cleanup();
    renderBare(
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ common: commonEs }}>
        <Canvas />
      </NextIntlClientProvider>,
    );
    expect(receivedProps.ariaLabelConfig).toMatchObject({
      'controls.zoomIn.ariaLabel': 'Acercar',
      'controls.zoomOut.ariaLabel': 'Alejar',
      'controls.fitView.ariaLabel': 'Ajustar a la vista',
    });
  });

  it('keeps a label the caller sets over the translated default', () => {
    render(<Canvas ariaLabelConfig={{ 'controls.fitView.ariaLabel': 'Show every node' }} />);
    expect(receivedProps.ariaLabelConfig).toMatchObject({
      'controls.zoomIn.ariaLabel': 'Zoom in',
      'controls.fitView.ariaLabel': 'Show every node',
    });
  });
});
