import { useState, type ClipboardEvent, type PointerEvent } from 'react';
import { KindGlyph } from '../canvas/glyphs';
import { deleteSelected, duplicateSelected } from '../canvas/useShortcuts';
import { inkOn } from '../model/color';
import { deleteBoxes } from '../model/operations';
import { directContents, packageOf, withContents } from '../model/packages';
import {
  addMember, canAddMember, deleteMember, moveMember, paintContents, pasteLiterals, renameClass, setClassKind, swapLink, updateClass, updateLink,
  updateLinkEnd, updateMember, updatePackage, writeMember,
} from '../model/uml';
import { classLayout, sectionsOf } from '../model/umlGeometry';
import { CLASS_KINDS, CLASS_KIND_ORDER, LINK_KINDS, LINK_KIND_ORDER } from '../model/umlKinds';
import type { ClassBox, ClassKind, ClassLink, LinkKind, Member, PackageBox, Section, Visibility } from '../model/umlTypes';
import { useStore } from '../store';
import { createBox, fitSelected } from './actions';
import { ColorPicker } from './ColorPicker';
import { DraftInput, LineShape, TextArea, TextInput } from './controls';
import { Grip } from './Grip';
import { MemberType } from './MemberType';
import { useReorder } from './useReorder';

const VISIBILITIES: { value: Visibility; label: string }[] = [
  { value: '+', label: '+ public' },
  { value: '-', label: '- private' },
  { value: '#', label: '# protected' },
  { value: '~', label: '~ internal' },
];

const VisibilityOptions = () => VISIBILITIES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>);

type Modifier = 'isAbstract' | 'isSealed' | 'isStatic';
const MODIFIERS: Record<Modifier, string> = { isAbstract: 'Abstract', isSealed: 'Sealed', isStatic: 'Static' };

function Modifiers({ of, show, onChange }: {
  of: Record<Modifier, boolean>; show: Modifier[]; onChange: (patch: Partial<Record<Modifier, boolean>>) => void;
}) {
  return (
    <div className="checks inline">
      {show.map((key) => (
        <label key={key}><input type="checkbox" checked={of[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />{MODIFIERS[key]}</label>
      ))}
    </div>
  );
}

// ---------- one class ----------

export function ClassPanel({ box }: { box: ClassBox }) {
  const { doc, commit, selectTables } = useStore();
  const pack = packageOf(doc, box);
  const nameTaken = doc.classes.some((c) => c.id !== box.id && c.name === box.name && packageOf(doc, c)?.id === pack?.id);
  const { hidden } = classLayout(box);
  const patch = (change: Parameters<typeof updateClass>[2], batch?: string) =>
    commit((d) => updateClass(d, box.id, change), batch && `${batch}:${box.id}`);
  return (
    <>
      <section>
        <label className="field-label" htmlFor="class-name">Name</label>
        <DraftInput id="class-name" className="mono" value={box.name} onCommit={(name) => commit((d) => renameClass(d, box.id, name))} />
        {nameTaken && <p className="warning">Another class {pack ? 'in this package ' : ''}has this name.</p>}
        <div className="pair spaced">
          <label className="field-label">Type
            <select value={box.kind} onChange={(e) => commit((d) => setClassKind(d, box.id, e.target.value as ClassKind))}>
              {CLASS_KIND_ORDER.map((k) => <option key={k} value={k}>{CLASS_KINDS[k].title}</option>)}
            </select>
          </label>
          <label className="field-label">Visibility
            <select value={box.visibility} onChange={(e) => patch({ visibility: e.target.value as Visibility })}><VisibilityOptions /></select>
          </label>
        </div>
        {box.kind === 'class' && <Modifiers of={box} show={['isAbstract', 'isSealed', 'isStatic']} onChange={patch} />}
        <label className="field-label spaced">Definition
          <TextArea
            rows={2} value={box.definition} placeholder="What it is for"
            onCommit={(definition) => patch({ definition }, 'class-definition')}
          />
        </label>
        <ColorPicker value={box.color} onPick={(color, batch) => patch({ color }, batch)} />
        {pack && <p className="quiet">In package <button className="link" onClick={() => selectTables([pack.id])}>{pack.name}</button></p>}
      </section>

      {sectionsOf(box).map((section) => <Members key={section} box={box} section={section} />)}

      {hidden > 0 && (
        <section>
          <p className="quiet flush">{hidden} not shown at this size. <button className="link" onClick={fitSelected}>Fit class</button></p>
        </section>
      )}
      <section className="actions">
        <button onClick={duplicateSelected}>Duplicate</button>
        <button className="danger" onClick={deleteSelected}>Delete</button>
      </section>
    </>
  );
}

function Members({ box, section }: { box: ClassBox; section: Section }) {
  const { commit } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const isLiteral = box.kind === 'enumeration' && section === 'attributes';
  const isSignature = box.kind === 'delegate' && section === 'operations';
  const [title, one] = isLiteral ? ['Values', 'value'] : section === 'attributes' ? ['Attributes', 'attribute'] : ['Methods', 'method'];
  const { list, dragging, grab } = useReorder(
    (id, to) => commit((d) => moveMember(d, box.id, section, id, to), 'reorder'),
    () => setOpen(null),
  );
  const add = (afterId?: string) => {
    const { doc } = useStore.getState();
    if (!canAddMember(doc.classes.find((c) => c.id === box.id)!, section)) return;
    const result = addMember(doc, box.id, section, afterId);
    commit(result.doc);
    setAdded(result.id);
    if (section === 'operations') setOpen(result.id); // a new method usually needs its parameters next
  };
  return (
    <section className="fields">
      <h2>{isSignature ? 'Signature' : title} {!isSignature && <span className="count">{box[section].length}</span>}</h2>
      {!isLiteral && box[section].length > 0 && (
        <div className="columns" aria-hidden><span>Name</span><span>{section === 'operations' ? 'Return type' : 'Data type'}</span></div>
      )}
      <ul ref={list} className={dragging ? 'reordering' : ''}>
        {box[section].map((m, i) => (
          <MemberRow
            key={m.id} box={box} section={section} member={m} index={i} isLiteral={isLiteral}
            focus={added === m.id} open={open === m.id} dragging={dragging === m.id}
            onToggle={() => setOpen(open === m.id ? null : m.id)} onAddBelow={() => add(m.id)} onGrab={(e) => grab(e, m.id)}
          />
        ))}
      </ul>
      {canAddMember(box, section) && <button className="wide" onClick={() => add()}>Add {one}</button>}
      {isLiteral && <p className="quiet">Press Enter for the next value, or paste a list to add them all.</p>}
    </section>
  );
}

interface RowProps {
  box: ClassBox;
  section: Section;
  member: Member;
  index: number;
  isLiteral: boolean;
  focus: boolean;
  open: boolean;
  dragging: boolean;
  onToggle: () => void;
  onAddBelow: () => void;
  onGrab: (e: PointerEvent) => void;
}

function MemberRow({ box, section, member, index, isLiteral, focus, open, dragging, onToggle, onAddBelow, onGrab }: RowProps) {
  const { commit } = useStore();
  const isMethod = section === 'operations';
  const patch = (change: Partial<Member>, batch?: string) =>
    commit((d) => updateMember(d, box.id, member.id, change), batch && `${batch}:${member.id}`);
  const remove = () => commit((d) => deleteMember(d, box.id, member.id));
  /** A whole member typed or pasted as UML, such as "email: string", fills in the other boxes too. */
  const rename = (text: string) => {
    if (isLiteral || /[:(=]/.test(text)) commit((d) => writeMember(d, box.id, member.id, text));
    else patch({ name: text });
  };
  const pasteList = (e: ClipboardEvent) => {
    const values = e.clipboardData.getData('text').split(/[\n,;]+/).filter((v) => v.trim());
    if (!isLiteral || values.length < 2) return;
    e.preventDefault();
    commit((d) => pasteLiterals(d, box.id, member.id, values));
  };
  return (
    <li data-id={member.id} className={`${open ? 'open' : ''} ${dragging ? 'dragging' : ''}`}>
      <div className="field-row">
        <Grip name={member.name} onGrab={onGrab} onNudge={(by) => commit((d) => moveMember(d, box.id, section, member.id, index + by))} />
        {!isLiteral && (
          <select
            className="visibility mono" aria-label={`Visibility of ${member.name}`} value={member.visibility}
            title={VISIBILITIES.find((v) => v.value === member.visibility)!.label.slice(2)}
            onChange={(e) => patch({ visibility: e.target.value as Visibility })}
          ><VisibilityOptions /></select>
        )}
        <DraftInput
          className="mono" aria-label={isLiteral ? 'Value' : 'Name'} title={member.name} value={member.name} focus={focus}
          onEnter={onAddBelow} onCommit={rename} onPaste={pasteList}
        />
        {isLiteral ? (
          <button className="icon" aria-label={`Delete ${member.name}`} title="Delete value" onClick={remove}>×</button>
        ) : (
          <>
            <MemberType
              value={member.type} label={`${isMethod ? 'Return' : 'Data'} type of ${member.name}`} isReturn={isMethod}
              onCommit={(type) => patch({ type })} onEnter={onAddBelow}
            />
            <button className="icon" aria-expanded={open} aria-label={`More settings for ${member.name}`} title="More settings" onClick={onToggle}>
              <svg width={20} height={20} aria-hidden>
                <path d="M5 10h.01M10 10h.01M15 10h.01" stroke="#8b9098" strokeWidth={2.4} strokeLinecap="round" />
              </svg>
            </button>
          </>
        )}
      </div>
      {open && !isLiteral && (
        <div className="field-more">
          {isMethod ? (
            <label>Parameters
              <TextInput
                className="mono" optional value={member.params} placeholder="id: Guid, name: string"
                onCommit={(params) => patch({ params }, 'member-params')}
              />
            </label>
          ) : (
            <label>Default value
              <TextInput
                className="mono" optional value={member.defaultValue} placeholder="None"
                onCommit={(defaultValue) => patch({ defaultValue }, 'member-default')}
              />
            </label>
          )}
          <Modifiers of={member} show={isMethod ? ['isAbstract', 'isSealed', 'isStatic'] : ['isStatic']} onChange={patch} />
          {isMethod && (
            <label>Definition
              <TextArea
                rows={2} value={member.definition} placeholder="What it does"
                onCommit={(definition) => patch({ definition }, 'member-definition')}
              />
            </label>
          )}
          <div className="row-actions"><button className="danger" onClick={remove}>Delete {isMethod ? 'method' : 'attribute'}</button></div>
        </div>
      )}
    </li>
  );
}

// ---------- one package ----------

export function PackagePanel({ box }: { box: PackageBox }) {
  const { doc, commit, selectTables, clearSelection } = useStore();
  const { packages, classes } = directContents(doc, box.id);
  const inside = [...packages.map((p) => ({ ...p, kind: 'package' as const })), ...classes];
  return (
    <>
      <section>
        <label className="field-label" htmlFor="package-name">Package name</label>
        <TextInput
          id="package-name" value={box.name}
          onCommit={(name) => commit((d) => updatePackage(d, box.id, { name }), `package-name:${box.id}`)}
        />
        <ColorPicker value={box.color} onPick={(color, batch) => commit((d) => updatePackage(d, box.id, { color }), batch)} />
        {inside.length > 0 && (
          <button className="wide spaced" onClick={() => commit((d) => paintContents(d, box.id))}>Use this colour on everything inside</button>
        )}
      </section>
      <section>
        <h2>Inside <span className="count">{inside.length}</span></h2>
        <ul className="table-list">
          {inside.map((b) => (
            <li key={b.id}>
              <button onClick={() => selectTables([b.id])}>
                <span className="swatch" style={{ background: b.color }}>
                  <svg width={12} height={12} aria-hidden><KindGlyph kind={b.kind} size={12} color={inkOn(b.color)} /></svg>
                </span>
                <span className="mono grow">{b.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <button className="wide" onClick={() => createBox('class')}>Add class</button>
        <p className="quiet">Drag classes in or out. Moving the package moves what is inside.</p>
      </section>
      <section className="stack">
        <button onClick={fitSelected} disabled={!inside.length}>Fit around what is inside</button>
        <button onClick={duplicateSelected}>Duplicate{inside.length ? ' with contents' : ''}</button>
        <button className="danger" onClick={deleteSelected}>{inside.length ? 'Delete package, keep contents' : 'Delete'}</button>
        {inside.length > 0 && (
          <button
            className="danger"
            onClick={() => {
              commit((d) => deleteBoxes(d, withContents(d, [box.id])));
              clearSelection();
            }}
          >Delete with contents</button>
        )}
      </section>
    </>
  );
}

// ---------- one line ----------

export function ClassLinkPanel({ link }: { link: ClassLink }) {
  const { doc, commit } = useStore();
  const kind = LINK_KINDS[link.kind];
  const nameOf = (id: string) => doc.classes.find((c) => c.id === id)?.name;
  return (
    <>
      <section>
        <h2>Relationship</h2>
        <label className="field-label" htmlFor="link-kind">Kind</label>
        <select id="link-kind" value={link.kind} onChange={(e) => commit((d) => updateLink(d, link.id, { kind: e.target.value as LinkKind }))}>
          {LINK_KIND_ORDER.map((k) => <option key={k} value={k}>{LINK_KINDS[k].title}</option>)}
        </select>
        <p className="quiet">{kind.hint}</p>
        <label className="field-label spaced" htmlFor="link-name">Label on the line</label>
        <TextInput
          id="link-name" optional value={link.name} placeholder="None"
          onCommit={(name) => commit((d) => updateLink(d, link.id, { name }), `link-name:${link.id}`)}
        />
      </section>

      {(['from', 'to'] as const).map((side) => {
        const end = link[side];
        const patch = (change: Partial<typeof end>, batch?: string) =>
          commit((d) => updateLinkEnd(d, link.id, side, change), batch && `${batch}:${side}:${link.id}`);
        // The diamond already fills the whole's end, so an arrow only makes sense at the other one.
        const canNavigate = link.kind === 'association' || (kind.ends && side === 'to');
        return (
          <section key={side}>
            <p className="field-label flush">{kind[side]}</p>
            <h3 className="mono">{nameOf(end.classId)}</h3>
            {kind.ends && (
              <>
                <div className="pair">
                  <label className="field-label">Multiplicity
                    <TextInput className="mono" optional list="multiplicities" value={end.multiplicity} placeholder="None" onCommit={(multiplicity) => patch({ multiplicity }, 'multiplicity')} />
                  </label>
                  <label className="field-label">Role
                    <TextInput className="mono" optional value={end.role} placeholder="None" onCommit={(role) => patch({ role }, 'role')} />
                  </label>
                </div>
                {canNavigate && (
                  <label className="check"><input type="checkbox" checked={end.navigable} onChange={(e) => patch({ navigable: e.target.checked })} />Arrow at this end</label>
                )}
              </>
            )}
          </section>
        );
      })}
      <datalist id="multiplicities">{['1', '0..1', '*', '0..*', '1..*'].map((m) => <option key={m} value={m} />)}</datalist>

      <LineShape id={link.id} isShaped={link.bends !== null} />
      <section className="actions">
        <button onClick={() => commit((d) => swapLink(d, link.id))}>Swap direction</button>
        <button className="danger" onClick={deleteSelected}>Delete</button>
      </section>
    </>
  );
}
