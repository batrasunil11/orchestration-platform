import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FormDefinition } from '../usecases/catalog';
import { fieldNameFrom, fromDefinition, toDefinition, type FormSpec } from './fieldModel';

const usecases = resolve(__dirname, '../../../usecases');
const bundled: FormDefinition[] = readdirSync(usecases, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(usecases, d.name, 'forms')).map((f) => JSON.parse(readFileSync(join(usecases, d.name, 'forms', f), 'utf8'))));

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
    }
  });

  it('builds conditional fields with if/then and keeps their order', () => {
    const spec: FormSpec = {
      key: 'waiver',
      title: 'Waiver request',
      context: ['legalName'],
      fields: [
        { name: 'amount', label: 'Amount (USD)', type: 'number', required: true, min: 0 },
        { name: 'decision', label: 'Decision', type: 'select', required: true, options: [{ value: 'APPROVE', label: 'Approve' }, { value: 'REJECT', label: 'Reject' }], radio: true },
        { name: 'reason', label: 'Reason for rejection', type: 'longText', required: true, showWhen: { field: 'decision', equals: 'REJECT' } },
        { name: 'flags', label: 'Flags', type: 'multiselect', options: [{ value: 'PEP', label: 'PEP' }, { value: 'SANCTIONS', label: 'SANCTIONS' }], required: false },
        { name: 'urgent', label: 'Urgent', type: 'boolean', required: false, defaultValue: 'true' }
      ]
    };
    const def = toDefinition(spec);
    const schema = def.schema as { properties: Record<string, unknown>; required: string[]; allOf: { if: unknown; then: { properties: Record<string, unknown>; required?: string[] } }[] };
    expect(Object.keys(schema.properties)).toEqual(['amount', 'decision', 'flags', 'urgent']);
    expect(schema.required).toEqual(['amount', 'decision']);
    expect(schema.allOf).toHaveLength(1);
    expect(schema.allOf[0].if).toEqual({ properties: { decision: { const: 'REJECT' } }, required: ['decision'] });
    expect(Object.keys(schema.allOf[0].then.properties)).toEqual(['reason']);
    expect(schema.allOf[0].then.required).toEqual(['reason']);
    expect((def.uiSchema as Record<string, unknown>)['ui:order']).toEqual(['amount', 'decision', 'reason', 'flags', 'urgent', '*']);
    expect((def.uiSchema as Record<string, Record<string, unknown>>).decision['ui:widget']).toBe('radio');
    expect((def.uiSchema as Record<string, Record<string, unknown>>).flags['ui:widget']).toBe('checkboxes');
    expect((schema.properties.urgent as { default: boolean }).default).toBe(true);

    const back = fromDefinition(def)!;
    expect(back.fields.map((f) => f.name)).toEqual(['amount', 'decision', 'reason', 'flags', 'urgent']);
    expect(back.fields[2].showWhen).toEqual({ field: 'decision', equals: 'REJECT' });
    expect(back.fields[2].required).toBe(true);
    expect(back.fields[1].radio).toBe(true);
  });

  it('builds rich text and table fields that name their controls', () => {
    const spec: FormSpec = {
      key: 'memo',
      title: 'Credit memo',
      context: [],
      fields: [
        { name: 'narrative', label: 'Narrative', type: 'richText', required: true },
        { name: 'facilities', label: 'Facilities', type: 'table', required: false, columns: [{ name: 'facility', label: 'Facility', type: 'text' }, { name: 'limit', label: 'Limit (USD)', type: 'number' }] }
      ]
    };
    const def = toDefinition(spec);
    const ui = def.uiSchema as Record<string, Record<string, unknown>>;
    expect(ui.narrative['ui:widget']).toBe('richText');
    expect(ui.facilities['ui:field']).toBe('grid');
    const props = (def.schema as { properties: Record<string, { type: string; items?: { properties: Record<string, { type: string; title: string }> } }> }).properties;
    expect(props.narrative.type).toBe('string');
    expect(props.facilities.items!.properties.limit).toEqual({ type: 'number', title: 'Limit (USD)' });
    const back = fromDefinition(def)!;
    expect(back.fields[0].type).toBe('richText');
    expect(back.fields[1].type).toBe('table');
    expect(back.fields[1].columns).toEqual(spec.fields[1].columns);
  });

  it('keeps a multi-column layout with sections and widths', () => {
    const spec: FormSpec = {
      key: 'onboarding',
      title: 'Onboarding',
      context: [],
      columns: 3,
      fields: [
        { name: 'section1', label: 'Client', type: 'section', required: false, help: 'Who they are' },
        { name: 'legalName', label: 'Legal name', type: 'text', required: true, span: 2 },
        { name: 'country', label: 'Country', type: 'text', required: false, span: 1 },
        { name: 'notes', label: 'Notes', type: 'longText', required: false, span: 9 }
      ]
    };
    const def = toDefinition(spec);
    const layout = (def.uiSchema as { 'ui:layout': { columns: number; items: unknown[] } })['ui:layout'];
    expect(layout.columns).toBe(3);
    expect(layout.items).toEqual([{ section: 'Client', description: 'Who they are' }, { field: 'legalName', span: 2 }, { field: 'country' }, { field: 'notes', span: 3 }]);
    expect(Object.keys((def.schema as { properties: object }).properties)).toEqual(['legalName', 'country', 'notes']);
    const back = fromDefinition(def)!;
    expect(back.columns).toBe(3);
    expect(back.fields.map((f) => `${f.type}:${f.name}:${f.span}`)).toEqual(['section:section1:3', 'text:legalName:2', 'text:country:1', 'longText:notes:3']);
    expect(back.fields[0].label).toBe('Client');
    expect(back.fields[0].help).toBe('Who they are');
    // One column, no sections, no wide fields: no layout is written at all
    expect((toDefinition({ ...spec, columns: 1, fields: spec.fields.slice(1).map((f) => ({ ...f, span: 1 })) }).uiSchema as object)).not.toHaveProperty('ui:layout');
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
