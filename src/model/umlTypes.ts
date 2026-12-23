import type { Bends } from './bends';
import type { Rect } from './types';

export type ClassKind = 'class' | 'interface' | 'enumeration' | 'struct' | 'delegate';
export type Visibility = '+' | '-' | '#' | '~';
export type Section = 'attributes' | 'operations';

/** An attribute, an operation, or (in an enumeration) a literal, which only uses the name. */
export interface Member {
  id: string;
  visibility: Visibility;
  name: string;
  /** What is between an operation's brackets, as typed. Unused by attributes. */
  params: string;
  type: string;
  defaultValue: string;
  isStatic: boolean;
  /** Abstract, sealed and the definition are for operations only. */
  isAbstract: boolean;
  isSealed: boolean;
  definition: string;
}

export interface ClassBox extends Rect {
  id: string;
  kind: ClassKind;
  name: string;
  color: string;
  visibility: Visibility;
  /** The three modifiers only mean something when the kind is `class`. */
  isAbstract: boolean;
  isSealed: boolean;
  isStatic: boolean;
  definition: string;
  attributes: Member[];
  operations: Member[];
}

/** A named, coloured area. What is in it follows from position; see packages.ts. */
export interface PackageBox extends Rect {
  id: string;
  name: string;
  color: string;
}

export type LinkKind = 'association' | 'aggregation' | 'composition' | 'generalization' | 'realization' | 'dependency';

export interface LinkEnd {
  classId: string;
  role: string;
  multiplicity: string;
  /** An association can be read towards this end; drawn as an open arrow. */
  navigable: boolean;
}

/**
 * Direction follows the way UML is read. The diamond of a whole is at `from`; the arrow of a
 * generalization, realization or dependency is at `to`.
 */
export interface ClassLink {
  id: string;
  kind: LinkKind;
  name: string;
  from: LinkEnd;
  to: LinkEnd;
  /** Set once the line is shaped by hand; null while it finds its own way. */
  bends: Bends | null;
}
