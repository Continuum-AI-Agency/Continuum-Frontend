import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { render } from '@/i18n/__tests__/render';
import commonEs from '../../../../messages/common/es.json';
import studioEs from '../../../../messages/studio/es.json';
import { TextTemplateShelf } from './TextTemplateShelf';

afterEach(cleanup);

describe('text template shelf in Spanish', () => {
  it('names each template and places its sample line in Spanish', () => {
    const onPlace = mock(() => undefined);
    render(
      <NextIntlClientProvider
        locale="es"
        timeZone="UTC"
        messages={{ studio: studioEs, common: commonEs }}
      >
        <TextTemplateShelf aspect={9 / 16} onPlace={onPlace} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText('Rótulo inferior')).toBeTruthy();
    expect(screen.getByText('Cierre con llamada a la acción')).toBeTruthy();
    expect(screen.queryByText('Lower third')).toBeNull();
    expect(screen.queryByText('CTA end card')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Cita' }));
    expect(onPlace).toHaveBeenCalledWith({
      template: 'quote',
      text: '“Lo cambió todo”',
      secondaryText: 'Maya, socia',
    });
  });
});
