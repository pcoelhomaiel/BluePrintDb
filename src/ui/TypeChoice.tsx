import { KindGlyph } from '../canvas/glyphs';
import type { DiagramType } from '../model/types';

export const DIAGRAM_TYPES: Record<DiagramType, { title: string; about: string }> = {
  db: { title: 'Database', about: 'Tables, views, enums and keys' },
  class: { title: 'Class', about: 'UML classes, interfaces and how they relate' },
};

export function TypeChoice({ value, onChange }: { value: DiagramType; onChange: (type: DiagramType) => void }) {
  return (
    <fieldset className="type-choice">
      <legend className="field-label">Type of diagram</legend>
      {(['db', 'class'] as const).map((type) => (
        <label key={type} className={value === type ? 'on' : ''}>
          <input type="radio" name="diagram-type" checked={value === type} onChange={() => onChange(type)} />
          <svg width={22} height={22} aria-hidden><KindGlyph kind={type === 'db' ? 'table' : 'class'} x={1} y={1} size={20} /></svg>
          <strong>{DIAGRAM_TYPES[type].title}</strong>
          <span className="quiet">{DIAGRAM_TYPES[type].about}</span>
        </label>
      ))}
    </fieldset>
  );
}
