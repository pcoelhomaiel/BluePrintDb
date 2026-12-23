import { inkOn } from '../model/color';
import { COLORS } from '../model/operations';
import { useStore } from '../store';

/** The preset header colours, then any colour at all. */
export function ColorPicker({ value, onPick }: { value: string; onPick: (color: string, batch?: string) => void }) {
  const isCustom = !COLORS.some((c) => c.value === value);
  return (
    <div className="swatches" role="group" aria-label="Header colour">
      {COLORS.map((c) => (
        <label key={c.value} title={c.name} style={{ background: c.value }}>
          <input type="radio" name="header-color" aria-label={c.name} checked={value === c.value} onChange={() => onPick(c.value)} />
        </label>
      ))}
      <label
        className={isCustom ? 'custom on' : 'custom'} title={isCustom ? `Your colour: ${value}` : 'Choose any colour'}
        style={isCustom ? { background: value, color: inkOn(value) } : undefined}
      >
        +
        <input
          type="color" aria-label="Choose any colour" value={value}
          onChange={(e) => onPick(e.target.value, 'color')} onBlur={() => useStore.getState().endBatch()}
        />
      </label>
    </div>
  );
}
