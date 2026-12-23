import { LinkGlyph } from '../canvas/ClassLinkShape';
import { LINK_KINDS, LINK_KIND_ORDER } from '../model/umlKinds';
import { useStore } from '../store';

/** Picks the kind of line that dragging from a class draws. */
export function LinkPalette() {
  const active = useStore((s) => s.linkKind);
  return (
    <fieldset className="palette">
      <legend>Drag from a class to draw</legend>
      {LINK_KIND_ORDER.map((kind) => (
        <label key={kind} className={active === kind ? 'on' : ''} title={LINK_KINDS[kind].hint}>
          <input type="radio" name="link-kind" checked={active === kind} onChange={() => useStore.setState({ linkKind: kind })} />
          <LinkGlyph kind={kind} />
          {LINK_KINDS[kind].title}
        </label>
      ))}
    </fieldset>
  );
}
