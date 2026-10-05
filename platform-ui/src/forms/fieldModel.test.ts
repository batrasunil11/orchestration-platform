import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FormDefinition } from '../usecases/catalog';
import { allFields, fieldNameFrom, fromDefinition, nextId, toDefinition, type FieldSpec, type FormSpec } from './fieldModel';
import { columnsOf, layoutOf } from '@orchestration/forms';

const usecases = resolve(__dirname, '../../../usecases');
const bundled: FormDefinition[] = readdirSync(usecases, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .filter((d) => existsSync(join(usecases, d.name, 'forms')))
  .flatMap((d) => readdirSync(join(usecases, d.name, 'forms')).map((f) => JSON.parse(readFileSync(join(usecases, d.name, 'forms', f), 'utf8'))));

const field = (f: Omit<FieldSpec, 'id' | 'span' | 'required'> & Partial<Pick<FieldSpec, 'span' | 'required'>>): FieldSpec => ({ id: nextId('f'), span: 12, required: false, ...f });
const row = (...cells: FieldSpec[]) => ({ kind: 'row' as const, id: nextId('r'), cells });

describe('form builder model', () => {
  it('reads every bundled form and writes it back without losing fields', () => {
    expect(bundled.length).toBeGreaterThan(5);
    for (const def of bundled) {
      const spec = fromDefinition(def);
      expect(spec, def.key).not.toBeNull();
      const back = toDefinition(spec!);
      const props = (s: FormDefinition) => Object.keys((s.schema as { properties: object }).properties);
      expect(props(back), def.key).toEqual(props(def));
      expect((back.schema as { required?: string[] }).required ?? [], def.key).toEqual((def.schema as { required?: string[] }).required ?? []);
      expect(back.context).toEqual(def.context);
      expect(back.processKey).toEqual(def.processKey);
      // Titles, defaults and widgets survive
      const p = (s: FormDefinition) => (s.schema as { properties: Record<string, { title?: string; default?: unknown }> }).properties;
      Object.entries(p(def)).forEach(([name, s]) => {
        expect(p(back)[name].title, `${def.key}.${name}`).toEqual(s.title);
        expect(p(back)[name].default, `${def.key}.${name}`).toEqual(s.default);
      });
      const ui = (s: FormDefinition) => s.uiSchema as Record<string, { 'ui:widget'?: string }>;
      Object.entries(ui(def)).forEach(([name, u]) => expect(ui(back)[name]?.['ui:widget'], `${def.key}.${name}`).toEqual(u['ui:widget']));
      // And a second round trip is stable
      expect(toDefinition(fromDefinition(back)!)).toEqual(back);
    }
  });

  it('writes rules instead of if/then and reads older conditional fields as rules', () => {
    const spec: FormSpec = {
      key: 'waiver',
      title: 'Waiver request',
      context: ['legalName'],
      blocks: [
        row(field({ name: 'amount', label: 'Amount (USD)', type: 'number', required: true, min: 0, span: 6 }), field({ name: 'decision', label: 'Decision', type: 'select', required: true, options: [{ value: 'APPROVE', label: 'Approve' }, { value: 'REJECT', label: 'Reject' }], radio: true, span: 6 })),
        row(field({ name: 'reason', label: 'Reason for rejection', type: 'longText', required: true, rules: { visible: 'decision = "REJECT"' } })),
        row(field({ name: 'flags', label: 'Flags', type: 'multiselect', options: [{ value: 'PEP', label: 'PEP' }, { value: 'SANCTIONS', label: 'SANCTIONS' }] }), field({ name: 'urgent', label: 'Urgent', type: 'boolean', defaultValue: 'true', readOnly: true }))
      ]
    };
    const def = toDefinition(spec);
    const schema = def.schema as { properties: Record<string, unknown>; required: string[]; allOf?: unknown };
    expect(Object.keys(schema.properties)).toEqual(['amount', 'decision', 'reason', 'flags', 'urgent']);
    expect(schema.required).toEqual(['amount', 'decision', 'reason']);
    expect(schema.allOf).toBeUndefined();
    const ui = def.uiSchema as Record<string, Record<string, unknown>>;
    expect(ui.reason['ui:rules']).toEqual({ visible: 'decision = "REJECT"' });
    expect(ui.decision['ui:widget']).toBe('radio');
    expect(ui.flags['ui:widget']).toBe('checkboxes');
    expect(ui.urgent['ui:readonly']).toBe(true);
    expect((schema.properties.urgent as { default: boolean }).default).toBe(true);
    const layout = ui['ui:layout'] as unknown as { version: number; blocks: { row: { field: string; span: number }[] }[] };
    expect(layout.version).toBe(2);
    expect(layout.blocks[0].row).toEqual([{ field: 'amount', span: 6 }, { field: 'decision', span: 6 }]);

    const back = fromDefinition(def)!;
    expect(allFields(back.blocks).map((f) => f.name)).toEqual(['amount', 'decision', 'reason', 'flags', 'urgent']);
    expect(allFields(back.blocks)[2].rules).toEqual({ visible: 'decision = "REJECT"' });
    expect(allFields(back.blocks)[4].readOnly).toBe(true);

    // An older definition with allOf / if / then
    const legacy: FormDefinition = {
      key: 'old',
      title: 'Old',
      context: [],
      schema: {
        type: 'object',
        properties: { decision: { type: 'string', title: 'Decision', enum: ['APPROVE', 'REJECT'] } },
        allOf: [{ if: { properties: { decision: { const: 'REJECT' } }, required: ['decision'] }, then: { properties: { reason: { type: 'string', title: 'Reason' } }, required: ['reason'] } }]
      },
      uiSchema: { 'ui:order': ['decision', 'reason', '*'] }
    };
    const old = fromDefinition(legacy)!;
    const fields = allFields(old.blocks);
    expect(fields.map((f) => f.name)).toEqual(['decision', 'reason']);
    expect(fields[1].rules).toEqual({ visible: 'decision = "REJECT"' });
    expect(fields[1].required).toBe(true);
  });

  it('builds rich text and table fields that name their controls', () => {
    const spec: FormSpec = {
      key: 'memo',
      title: 'Credit memo',
      context: [],
      blocks: [
        row(field({ name: 'narrative', label: 'Narrative', type: 'richText', required: true })),
        row(field({ name: 'facilities', label: 'Facilities', type: 'table', columns: [{ name: 'facility', label: 'Facility', type: 'text' }, { name: 'limit', label: 'Limit (USD)', type: 'number' }] }))
      ]
    };
    const def = toDefinition(spec);
    const ui = def.uiSchema as Record<string, Record<string, unknown>>;
    expect(ui.narrative['ui:widget']).toBe('richText');
    expect(ui.facilities['ui:field']).toBe('grid');
    const props = (def.schema as { properties: Record<string, { type: string; items?: { properties: Record<string, { type: string; title: string }> } }> }).properties;
    expect(props.narrative.type).toBe('string');
    expect(props.facilities.items!.properties.limit).toEqual({ type: 'number', title: 'Limit (USD)' });
    const back = allFields(fromDefinition(def)!.blocks);
    expect(back[0].type).toBe('richText');
    expect(back[1].type).toBe('table');
    expect(back[1].columns).toEqual(allFields(spec.blocks)[1].columns);
  });

  it('keeps sections, tabs and display blocks', () => {
    const spec: FormSpec = {
      key: 'onboarding',
      title: 'Onboarding',
      context: [],
      openAs: 'page',
      blocks: [
        row(field({ name: 'note1', label: 'Check the LEI', type: 'callout', text: 'Verify against GLEIF.', severity: 'warning', rules: { visible: 'riskRating = "HIGH"' } })),
        {
          kind: 'tabs',
          id: nextId('t'),
          tabs: [
            {
              id: nextId('tab'),
              label: 'Client',
              blocks: [
                { kind: 'section', id: nextId('s'), title: 'Identity', description: 'Who they are', collapsible: true, blocks: [row(field({ name: 'legalName', label: 'Legal name', type: 'text', required: true, span: 8 }), field({ name: 'country', label: 'Country', type: 'text', span: 4 }))] },
                row(field({ name: 'risk', label: 'Risk rating', type: 'display', variable: 'riskRating', format: 'text', span: 4 }), field({ name: 'sp', label: '', type: 'spacer', span: 8 }))
              ]
            },
            { id: nextId('tab'), label: 'Decision', rules: { visible: 'legalName != null' }, blocks: [row(field({ name: 'details', label: '', type: 'caseDetails', variables: ['legalName', 'country'] })), row(field({ name: 'notes', label: 'Notes', type: 'longText' }))] }
          ]
        }
      ]
    };
    const def = toDefinition(spec);
    expect(Object.keys((def.schema as { properties: object }).properties)).toEqual(['legalName', 'country', 'notes']);
    expect((def.uiSchema as Record<string, unknown>)['ui:openAs']).toBe('page');
    const layout = layoutOf(def.uiSchema as Record<string, unknown>)!;
    expect(layout.blocks[0]).toEqual({ row: [{ callout: 'Verify against GLEIF.', title: 'Check the LEI', severity: 'warning', rules: { visible: 'riskRating = "HIGH"' }, span: 12 }] });
    const tabs = (layout.blocks[1] as { tabs: { label: string; rules?: unknown; blocks: unknown[] }[] }).tabs;
    expect(tabs.map((t) => t.label)).toEqual(['Client', 'Decision']);
    expect(tabs[1].rules).toEqual({ visible: 'legalName != null' });
    expect(tabs[0].blocks[0]).toEqual({ section: 'Identity', description: 'Who they are', collapsible: true, blocks: [{ row: [{ field: 'legalName', span: 8 }, { field: 'country', span: 4 }] }] });
    expect(tabs[0].blocks[1]).toEqual({ row: [{ display: 'riskRating', label: 'Risk rating', format: 'text', span: 4 }, { spacer: true, span: 8 }] });
    expect(columnsOf(def.uiSchema as Record<string, unknown>)).toBe(2);

    const back = fromDefinition(def)!;
    expect(back.openAs).toBe('page');
    expect(back.blocks.map((b) => b.kind)).toEqual(['row', 'tabs']);
    const backTabs = (back.blocks[1] as { tabs: { label: string; blocks: { kind: string }[] }[] }).tabs;
    expect(backTabs[0].blocks.map((b) => b.kind)).toEqual(['section', 'row']);
    expect(allFields(back.blocks).map((f) => `${f.name}:${f.span}`)).toEqual(['legalName:8', 'country:4', 'notes:12']);
    expect(toDefinition(back)).toEqual(def);
  });

  it('reads a version 1 layout into rows', () => {
    const def: FormDefinition = {
      key: 'v1',
      title: 'v1',
      context: [],
      schema: { type: 'object', properties: { a: { type: 'string', title: 'A' }, b: { type: 'string', title: 'B' }, c: { type: 'string', title: 'C' }, d: { type: 'string', title: 'D' } } },
      uiSchema: { 'ui:layout': { columns: 3, items: [{ section: 'One', description: 'first' }, { field: 'a', span: 2 }, { field: 'b' }, { field: 'c' }, { field: 'd', span: 3 }] } }
    };
    const spec = fromDefinition(def)!;
    expect(spec.blocks).toHaveLength(1);
    const section = spec.blocks[0] as { kind: string; title: string; description: string; blocks: { kind: string; cells: FieldSpec[] }[] };
    expect(section.kind).toBe('section');
    expect(section.title).toBe('One');
    expect(section.blocks.map((r) => r.cells.map((c) => `${c.name}:${c.span}`).join(','))).toEqual(['a:8,b:4', 'c:4', 'd:12']);
    expect(columnsOf(def.uiSchema)).toBe(2);
  });

  it('refuses definitions the builder cannot represent, so they are edited as JSON', () => {
    expect(fromDefinition({ key: 'x', title: 'x', context: [], schema: { type: 'object', properties: { nested: { type: 'object', properties: {} } } }, uiSchema: {} })).toBeNull();
    expect(fromDefinition({ key: 'x', title: 'x', context: [], schema: { type: 'object', properties: { a: { type: 'string', contentEncoding: 'base64' } } }, uiSchema: {} })).toBeNull();
    expect(fromDefinition({ key: 'x', title: 'x', context: [], schema: { type: 'object', properties: { a: { type: 'string' } }, dependencies: {} }, uiSchema: {} })).toBeNull();
  });

  it('derives field names from labels', () => {
    expect(fieldNameFrom('Reason for rejection')).toBe('reasonForRejection');
    expect(fieldNameFrom('Amount (USD)')).toBe('amountUsd');
    expect(fieldNameFrom('2nd approver')).toBe('f2ndApprover');
  });
});


describe('form builder model: richer controls', () => {
  const field = (f: Omit<FieldSpec, 'id' | 'span' | 'required'> & Partial<Pick<FieldSpec, 'span' | 'required'>>): FieldSpec => ({ id: nextId('f'), span: 12, required: false, ...f });
  const row = (...cells: FieldSpec[]) => ({ kind: 'row' as const, id: nextId('r'), cells });

  it('round-trips amounts, percentages, dates with times, choice variants, autocompletes, calculations, typed tables and groups', () => {
    const spec: FormSpec = {
      key: 'rich',
      title: 'Rich',
      context: [],
      blocks: [
        row(field({ name: 'notional', label: 'Notional', type: 'amount', currency: '{{currency}}', decimals: 2, min: 0, span: 6 }), field({ name: 'haircut', label: 'Haircut', type: 'percent', decimals: 1, span: 6 })),
        row(field({ name: 'valueDate', label: 'Value date', type: 'dateTime', span: 6 }), field({ name: 'cutoff', label: 'Cut-off', type: 'time', span: 6 })),
        row(field({ name: 'side', label: 'Side', type: 'select', options: [{ value: 'BUY', label: 'Buy' }, { value: 'SELL', label: 'Sell' }], buttons: true, span: 4 }), field({ name: 'urgent', label: 'Urgent', type: 'boolean', switch: true, span: 4 }), field({ name: 'score', label: 'Score', type: 'number', slider: true, min: 0, max: 100, step: 5, span: 4 })),
        row(field({ name: 'country', label: 'Country', type: 'autocomplete', source: 'lookup', lookup: 'countries', span: 6 }), field({ name: 'tags', label: 'Tags', type: 'autocomplete', source: 'options', options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }], multiple: true, freeSolo: true, span: 6 })),
        row(field({ name: 'owner', label: 'Owner', type: 'autocomplete', source: 'variable', sourceVariable: 'owners', span: 6 }), field({ name: 'total', label: 'Total', type: 'calculated', expression: 'sum(allocations.amount)', resultType: 'number', format: 'amount', span: 6 })),
        row(
          field({
            name: 'allocations',
            label: 'Allocations',
            type: 'table',
            columns: [
              { name: 'book', label: 'Book', type: 'choice', lookup: 'books' },
              { name: 'side', label: 'Side', type: 'choice', options: [{ value: 'BUY', label: 'Buy' }, { value: 'SELL', label: 'Sell' }] },
              { name: 'amount', label: 'Amount', type: 'amount' },
              { name: 'settle', label: 'Settle', type: 'date' },
              { name: 'confirmed', label: 'Confirmed', type: 'yesNo' }
            ],
            totals: ['amount'],
            minRows: 1,
            maxRows: 10
          })
        ),
        row(field({ name: 'owners', label: 'Beneficial owners', type: 'group', columns: [{ name: 'name', label: 'Name', type: 'text' }, { name: 'share', label: 'Share', type: 'number' }], itemLabel: 'Beneficial owner' }))
      ]
    };
    const def = toDefinition(spec);
    const props = (def.schema as { properties: Record<string, Record<string, unknown>> }).properties;
    const ui = def.uiSchema as Record<string, Record<string, unknown>>;
    expect(props.notional).toEqual({ type: 'number', title: 'Notional', minimum: 0 });
    expect(ui.notional).toEqual({ 'ui:widget': 'amount', 'ui:options': { currency: '{{currency}}', decimals: 2 } });
    expect(ui.haircut['ui:widget']).toBe('percent');
    expect(props.valueDate.format).toBe('date-time');
    expect(props.cutoff.format).toBe('time');
    expect(ui.side['ui:widget']).toBe('toggleButtons');
    expect(ui.urgent['ui:widget']).toBe('switch');
    expect(ui.score).toEqual({ 'ui:widget': 'range', 'ui:options': { step: 5 } });
    expect(ui.country).toEqual({ 'ui:field': 'autocomplete', 'ui:options': { source: 'lookup', lookup: 'countries' } });
    expect(props.tags).toMatchObject({ type: 'array', items: { type: 'string' } });
    expect((props.tags.items as Record<string, unknown>).enum).toBeUndefined(); // free text: no enum
    expect(ui.tags['ui:options']).toEqual({ source: 'options', multiple: true, freeSolo: true });
    expect(ui.total).toEqual({ 'ui:widget': 'calculated', 'ui:readonly': true, 'ui:options': { expression: 'sum(allocations.amount)', format: 'amount' } });
    expect(props.allocations).toMatchObject({ type: 'array', minItems: 1, maxItems: 10 });
    const cols = (props.allocations.items as { properties: Record<string, Record<string, unknown>> }).properties;
    expect(cols.book).toEqual({ type: 'string', title: 'Book' });
    expect(cols.side.oneOf).toHaveLength(2);
    expect(cols.amount.type).toBe('number');
    expect(cols.settle.format).toBe('date');
    expect(cols.confirmed.type).toBe('boolean');
    expect(ui.allocations).toEqual({ 'ui:field': 'grid', 'ui:options': { columns: { book: { lookup: 'books' }, amount: { type: 'amount' } }, totals: ['amount'] } });
    expect(ui.owners).toEqual({ 'ui:field': 'repeating', 'ui:options': { itemLabel: 'Beneficial owner' } });

    const back = fromDefinition(def)!;
    const fields = new Map(allFields(back.blocks).map((f) => [f.name, f]));
    expect(fields.get('notional')).toMatchObject({ type: 'amount', currency: '{{currency}}', decimals: 2, min: 0 });
    expect(fields.get('haircut')).toMatchObject({ type: 'percent', decimals: 1 });
    expect(fields.get('valueDate')?.type).toBe('dateTime');
    expect(fields.get('cutoff')?.type).toBe('time');
    expect(fields.get('side')).toMatchObject({ type: 'select', buttons: true });
    expect(fields.get('urgent')).toMatchObject({ type: 'boolean', switch: true });
    expect(fields.get('score')).toMatchObject({ type: 'number', slider: true, step: 5, min: 0, max: 100 });
    expect(fields.get('country')).toMatchObject({ type: 'autocomplete', source: 'lookup', lookup: 'countries' });
    expect(fields.get('tags')).toMatchObject({ type: 'autocomplete', multiple: true, freeSolo: true });
    expect(fields.get('owner')).toMatchObject({ type: 'autocomplete', source: 'variable', sourceVariable: 'owners' });
    expect(fields.get('total')).toMatchObject({ type: 'calculated', expression: 'sum(allocations.amount)', resultType: 'number', format: 'amount' });
    expect(fields.get('allocations')).toMatchObject({ type: 'table', totals: ['amount'], minRows: 1, maxRows: 10 });
    expect(fields.get('allocations')?.columns).toEqual([
      { name: 'book', label: 'Book', type: 'choice', lookup: 'books' },
      { name: 'side', label: 'Side', type: 'choice', options: [{ value: 'BUY', label: 'Buy' }, { value: 'SELL', label: 'Sell' }] },
      { name: 'amount', label: 'Amount', type: 'amount' },
      { name: 'settle', label: 'Settle', type: 'date' },
      { name: 'confirmed', label: 'Confirmed', type: 'yesNo' }
    ]);
    expect(fields.get('owners')).toMatchObject({ type: 'group', itemLabel: 'Beneficial owner' });
    expect(toDefinition(back)).toEqual(def);
  });
});

describe('form builder model: file upload', () => {
  it('round-trips a single and a multiple file upload, keeping the file record schema', () => {
    const spec: FormSpec = {
      key: 'docs',
      title: 'Documents',
      context: [],
      blocks: [
        {
          kind: 'row',
          id: 'r1',
          cells: [
            { id: 'a', name: 'financials', label: 'Financial statements', type: 'fileUpload', required: true, span: 6, multiple: true, accept: '.pdf,.xlsx', maxSizeMb: 10, minRows: 1 },
            { id: 'b', name: 'mandate', label: 'Signed mandate', type: 'fileUpload', required: false, span: 6 }
          ]
        }
      ]
    };
    const def = toDefinition(spec);
    const props = (def.schema as { properties: Record<string, Record<string, unknown>> }).properties;
    expect(props.financials.type).toBe('array');
    expect(props.financials.minItems).toBe(1);
    expect((props.financials.items as { properties: Record<string, unknown> }).properties).toHaveProperty('fileId');
    expect(props.mandate.type).toBe('object');
    expect(def.uiSchema.financials).toEqual({ 'ui:field': 'fileUpload', 'ui:options': { multiple: true, accept: '.pdf,.xlsx', maxSizeMb: 10 } });
    const back = fromDefinition(def)!;
    const fields = back.blocks.flatMap((b) => (b.kind === 'row' ? b.cells : []));
    expect(fields.map((f) => [f.type, f.multiple, f.accept, f.maxSizeMb, f.minRows])).toEqual([
      ['fileUpload', true, '.pdf,.xlsx', 10, 1],
      ['fileUpload', undefined, undefined, undefined, undefined]
    ]);
  });
});

describe('form builder model: links and action buttons', () => {
  it('round-trips a link cell and the three kinds of action button', () => {
    const spec: FormSpec = {
      key: 'actions',
      title: 'Actions',
      context: [],
      blocks: [
        {
          kind: 'row',
          id: 'r1',
          cells: [
            { id: 'a', name: 'd1', label: 'Open in CRM', type: 'link', required: false, span: 4, href: 'https://crm.example.com/{{counterparty.value}}', button: true, icon: 'openInNew', rules: { visible: 'counterparty != null' } },
            { id: 'b', name: 'd2', label: 'Refresh exposure', type: 'actionButton', required: false, span: 4, action: 'callSource', lookup: 'crmClients', params: { clientId: 'counterparty.value' }, query: 'legalName', writes: { currentExposure: 'currentExposure', sector: 'sector' }, icon: 'refresh' },
            { id: 'c', name: 'd3', label: 'Download mandate', type: 'actionButton', required: false, span: 2, action: 'download', variable: 'mandate' },
            { id: 'd', name: 'd4', label: 'Policy', type: 'actionButton', required: false, span: 2, action: 'openLink', href: 'https://policy.example.com' }
          ]
        }
      ]
    };
    const def = toDefinition(spec);
    const row = (def.uiSchema['ui:layout'] as { blocks: { row: Record<string, unknown>[] }[] }).blocks[0].row;
    expect(row[0]).toEqual({ link: 'Open in CRM', href: 'https://crm.example.com/{{counterparty.value}}', button: true, icon: 'openInNew', rules: { visible: 'counterparty != null' }, span: 4 });
    expect(row[1]).toEqual({ action: 'callSource', label: 'Refresh exposure', icon: 'refresh', lookup: 'crmClients', params: { clientId: 'counterparty.value' }, query: 'legalName', writes: { currentExposure: 'currentExposure', sector: 'sector' }, span: 4 });
    expect(row[2]).toEqual({ action: 'download', label: 'Download mandate', variable: 'mandate', span: 2 });
    expect(row[3]).toEqual({ action: 'openLink', label: 'Policy', href: 'https://policy.example.com', span: 2 });
    // display cells produce no schema properties
    expect(Object.keys((def.schema as { properties: object }).properties)).toEqual([]);
    const back = fromDefinition(def)!;
    const cells = back.blocks.flatMap((b) => (b.kind === 'row' ? b.cells : []));
    expect(cells.map((c) => [c.type, c.label, c.action, c.href, c.lookup, c.variable])).toEqual([
      ['link', 'Open in CRM', undefined, 'https://crm.example.com/{{counterparty.value}}', undefined, undefined],
      ['actionButton', 'Refresh exposure', 'callSource', undefined, 'crmClients', undefined],
      ['actionButton', 'Download mandate', 'download', undefined, undefined, 'mandate'],
      ['actionButton', 'Policy', 'openLink', 'https://policy.example.com', undefined, undefined]
    ]);
    expect(cells[1].writes).toEqual({ currentExposure: 'currentExposure', sector: 'sector' });
  });

  it('round-trips a "tell the application" button with its event name', () => {
    const spec: FormSpec = {
      key: 'events',
      title: 'Events',
      context: [],
      blocks: [{ kind: 'row', id: 'r1', cells: [{ id: 'a', name: 'd1', label: 'Open the client file', type: 'actionButton', required: false, span: 6, action: 'appEvent', eventName: 'openClient', icon: 'play' }] }]
    };
    const def = toDefinition(spec);
    const row = (def.uiSchema['ui:layout'] as { blocks: { row: Record<string, unknown>[] }[] }).blocks[0].row;
    expect(row[0]).toEqual({ action: 'appEvent', label: 'Open the client file', name: 'openClient', icon: 'play', span: 6 });
    const back = fromDefinition(def)!;
    const cell = back.blocks.flatMap((b) => (b.kind === 'row' ? b.cells : []))[0];
    expect([cell.type, cell.action, cell.eventName]).toEqual(['actionButton', 'appEvent', 'openClient']);
  });
});

describe('form builder model: app components', () => {
  it('round-trips an app component that holds a value and one that only shows things', () => {
    const spec: FormSpec = {
      key: 'app',
      title: 'App',
      context: [],
      blocks: [
        {
          kind: 'row',
          id: 'r1',
          cells: [
            { id: 'a', name: 'stressFactor', label: 'Exposure', type: 'appComponent', required: false, span: 8, component: 'ExposureChart', componentProps: { current: 'currentExposure', requested: 'requestedAmount' }, holdsValue: true, height: 240 },
            { id: 'b', name: 'clientCard', label: 'Client', type: 'appComponent', required: false, span: 4, component: 'ClientSummaryCard' }
          ]
        }
      ]
    };
    const def = toDefinition(spec);
    const props = (def.schema as { properties: Record<string, Record<string, unknown>> }).properties;
    // any value: the component decides what it stores
    expect(props.stressFactor).toEqual({ title: 'Exposure' });
    expect(def.uiSchema.stressFactor).toEqual({ 'ui:field': 'appComponent', 'ui:options': { component: 'ExposureChart', props: { current: 'currentExposure', requested: 'requestedAmount' }, holdsValue: true, height: 240 } });
    expect(def.uiSchema.clientCard).toEqual({ 'ui:field': 'appComponent', 'ui:options': { component: 'ClientSummaryCard' } });
    const back = fromDefinition(def)!;
    const fields = back.blocks.flatMap((b) => (b.kind === 'row' ? b.cells : []));
    expect(fields.map((f) => [f.type, f.component, f.holdsValue, f.height, f.componentProps])).toEqual([
      ['appComponent', 'ExposureChart', true, 240, { current: 'currentExposure', requested: 'requestedAmount' }],
      ['appComponent', 'ClientSummaryCard', undefined, undefined, undefined]
    ]);
  });
});
