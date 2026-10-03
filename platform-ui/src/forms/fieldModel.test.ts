import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FormDefinition } from '../usecases/catalog';
import { allFields, fieldNameFrom, fromDefinition, nextId, toDefinition, type FieldSpec, type FormSpec } from './fieldModel';
import { columnsOf, layoutOf } from './layout';

const usecases = resolve(__dirname, '../../../usecases');
const bundled: FormDefinition[] = readdirSync(usecases, { withFileTypes: true })
  .filter((d) => d.isDirectory())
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
