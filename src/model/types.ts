import type { Bends } from './bends';
import type { ClassBox, ClassLink, PackageBox } from './umlTypes';

export type Notation = 'crowsfoot' | 'numeric';

/** Views and enums are laid out like tables: a view's rows are columns, an enum's rows are its values. */
export type Kind = 'table' | 'view' | 'enum';

export interface Field {
  id: string;
  name: string;
  /** Always uppercase. For an enum type this mirrors the enum's name, and `enumId` is the real link. */
  type: string;
  enumId: string | null;
  pk: boolean;
  nullable: boolean;
  unique: boolean;
  indexed: boolean;
  defaultValue: string;
  comment: string;
}

export interface Table {
  id: string;
  kind: Kind;
  name: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fields: Field[];
  /** The SELECT behind a view. Unused by tables and enums. */
  query: string;
}

/**
 * A foreign key: `child` holds the key, `parent` is what it points at.
 * Cardinality is mostly derived from the child field (see cardinality.ts), so
 * the line on the canvas can never contradict the diamond on the field.
 */
export interface Relationship {
  id: string;
  name: string;
  parentTableId: string;
  parentFieldId: string;
  childTableId: string;
  childFieldId: string;
  /** Every parent row must have at least one child row. */
  childRequired: boolean;
  /** Set once the line is shaped by hand; null while it finds its own way. */
  bends: Bends | null;
}

export type DiagramType = 'db' | 'class';

/** One file. `type` says which editor it opens in; the lists of the other type stay empty. */
export interface Diagram {
  id: string;
  version: 5;
  type: DiagramType;
  name: string;
  /** In a class diagram, `numeric` writes multiplicities the way UML does. */
  notation: Notation;
  /** Draw dashed lines from fields and attributes to the enums they use. */
  showEnumLinks: boolean;
  /** Paint order: the last table is on top. */
  tables: Table[];
  relationships: Relationship[];
  classes: ClassBox[];
  packages: PackageBox[];
  links: ClassLink[];
}

/** Anything placed on the canvas: a table, view, enum, class or package. */
export type Box = Rect & { id: string };

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}
