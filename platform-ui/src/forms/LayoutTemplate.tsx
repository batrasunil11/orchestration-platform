// Arranges a form's fields in the columns its "ui:layout" asks for, with section headings.
// Used as the object template of the renderer; forms without a layout render as one column.
import type { CSSProperties } from 'react';
import { Typography } from '@mui/material';
import type { ObjectFieldTemplateProps } from '@rjsf/utils';
import { isSection, layoutOf, type LayoutItem } from './layout';
import './forms.css';

export function LayoutObjectFieldTemplate({ properties, uiSchema, title, description, fieldPathId }: ObjectFieldTemplateProps) {
  const layout = layoutOf(uiSchema as Record<string, unknown> | undefined);
  const columns = layout?.columns ?? 1;
  const byName = new Map(properties.map((p) => [p.name, p]));
  const placed = new Set<string>();
  const items: LayoutItem[] = layout?.items ?? properties.map((p) => ({ field: p.name }));
  const style = { '--form-cols': columns, '--form-cols-md': Math.min(columns, 2) } as CSSProperties;
  const isRoot = fieldPathId.$id === 'root';

  return (
    <div className="form-layout-container">
      {!isRoot && title && (
        <Typography variant="subtitle2" gutterBottom>
          {title}
        </Typography>
      )}
      {description}
      <div className="form-layout" style={style} data-columns={columns}>
        {items.map((item, i) => {
          if (isSection(item)) {
            return (
              <div key={`section-${i}`} className="form-section">
                <Typography variant="subtitle1">{item.section}</Typography>
                {item.description && (
                  <Typography variant="body2" color="text.secondary">
                    {item.description}
                  </Typography>
                )}
              </div>
            );
          }
          const property = byName.get(item.field);
          if (!property || property.hidden) return null;
          placed.add(item.field);
          const span = Math.max(1, Math.min(item.span ?? 1, columns));
          return (
            <div key={item.field} className="form-cell" data-span={span} style={{ '--span': span } as CSSProperties}>
              {property.content}
            </div>
          );
        })}
        {properties
          .filter((p) => !placed.has(p.name) && !p.hidden)
          .map((p) => (
            <div key={p.name} className="form-cell" data-span={columns} style={{ '--span': columns } as CSSProperties}>
              {p.content}
            </div>
          ))}
      </div>
    </div>
  );
}
