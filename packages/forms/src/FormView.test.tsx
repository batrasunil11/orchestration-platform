// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FormDefinition } from '@orchestration/client';
import { FormView } from './FormView';
import { PlatformProvider, type AppComponent } from './provider';
import type { FormEvent } from './events';

const form: FormDefinition = {
  key: 'demo',
  title: 'Demo',
  context: [],
  schema: { type: 'object', properties: { legalName: { type: 'string', title: 'Legal name' }, stress: { title: 'Stress' }, card: { title: 'Card' } }, required: ['legalName'] },
  uiSchema: {
    stress: { 'ui:field': 'appComponent', 'ui:options': { component: 'Stress', holdsValue: true } },
    card: { 'ui:field': 'appComponent', 'ui:options': { component: 'NotRegistered' } },
    'ui:layout': {
      version: 2,
      blocks: [{ row: [{ field: 'legalName', span: 6 }, { action: 'appEvent', label: 'Open the client file', name: 'openClient', span: 6 }] }, { row: [{ field: 'stress', span: 6 }, { field: 'card', span: 6 }] }]
    }
  }
};

const Stress: AppComponent = ({ value, onChange, values, emit }) => (
  <div>
    <span data-testid="stress-sees">{String(values.legalName ?? '')}</span>
    <button type="button" onClick={() => onChange(1.5)}>
      set stress
    </button>
    <button type="button" onClick={() => emit({ hello: 'world' })}>
      raise
    </button>
    <span data-testid="stress-value">{String(value ?? '')}</span>
  </div>
);

describe('FormView', () => {
  it('raises change, action and component events to the form and to the provider, and submits the values', () => {
    const own: FormEvent[] = [];
    const all: FormEvent[] = [];
    const submitted = vi.fn();
    render(
      <PlatformProvider components={{ Stress }} onEvent={(e) => all.push(e)}>
        <FormView form={form} caseData={{ legalName: 'Thames Asset Management' }} onSubmit={submitted} onEvent={(e) => own.push(e)} taskId="t1" processInstanceId="p1" />
      </PlatformProvider>
    );
    // the registered component sees the values and writes its own
    expect(screen.getByTestId('stress-sees').textContent).toBe('Thames Asset Management');
    fireEvent.click(screen.getByText('set stress'));
    expect(screen.getByTestId('stress-value').textContent).toBe('1.5');
    expect(own.filter((e) => e.type === 'change').at(-1)?.values).toMatchObject({ stress: 1.5, legalName: 'Thames Asset Management' });
    // the unregistered one shows the placeholder
    expect(screen.getByTestId('app-component-NotRegistered').textContent).toContain('provided by the application');
    // a "tell the application" button
    fireEvent.click(screen.getByTestId('action-Open the client file'));
    const action = own.find((e) => e.type === 'action');
    expect(action).toMatchObject({ type: 'action', name: 'openClient', formKey: 'demo', taskId: 't1', processInstanceId: 'p1' });
    expect(action?.values).toMatchObject({ legalName: 'Thames Asset Management', stress: 1.5 });
    // a component's own event
    fireEvent.click(screen.getByText('raise'));
    expect(own.find((e) => e.type === 'component')).toMatchObject({ name: 'Stress', payload: { hello: 'world' } });
    // every event also reached the provider
    expect(all.map((e) => e.type)).toEqual(own.map((e) => e.type));
    // submit
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(submitted).toHaveBeenCalledWith(expect.objectContaining({ legalName: 'Thames Asset Management', stress: 1.5 }));
    expect(own.at(-1)?.type).toBe('submit');
    cleanup();
  });

  it('is read-only without a submit handler: no button, components locked', () => {
    render(
      <PlatformProvider components={{ Stress }}>
        <FormView form={form} caseData={{ legalName: 'X' }} />
      </PlatformProvider>
    );
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
    fireEvent.click(screen.getByText('set stress'));
    expect(screen.getByTestId('stress-value').textContent).toBe('');
    cleanup();
  });

  it('tells the person when a form key does not exist', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify([]), { status: 200 })) as unknown as typeof globalThis.fetch;
    const { createClient } = await import('@orchestration/client');
    render(
      <PlatformProvider client={createClient({ fetch })}>
        <FormView formKey="missing" />
      </PlatformProvider>
    );
    expect(await screen.findByText(/There is no form called/)).toBeTruthy();
    cleanup();
  });
});
