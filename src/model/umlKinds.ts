import type { ClassKind, LinkKind } from './umlTypes';

export const CLASS_KINDS: Record<ClassKind, { title: string; plural: string; baseName: string; color: string; stereotype: string }> = {
  class: { title: 'Class', plural: 'Classes', baseName: 'ClassName', color: '#69e4da', stereotype: '' },
  interface: { title: 'Interface', plural: 'Interfaces', baseName: 'InterfaceName', color: '#93ccff', stereotype: 'interface' },
  enumeration: { title: 'Enumeration', plural: 'Enumerations', baseName: 'EnumName', color: '#c4b3ff', stereotype: 'enumeration' },
  struct: { title: 'Struct', plural: 'Structs', baseName: 'StructName', color: '#ffd76e', stereotype: 'struct' },
  delegate: { title: 'Delegate', plural: 'Delegates', baseName: 'DelegateName', color: '#ffa792', stereotype: 'delegate' },
};
export const CLASS_KIND_ORDER: ClassKind[] = ['class', 'interface', 'enumeration', 'struct', 'delegate'];

export const PACKAGE_KIND = { title: 'Package', plural: 'Packages', baseName: 'Package' };

/** `from` and `to` name the two ends in the side panel. */
export const LINK_KINDS: Record<LinkKind, { title: string; from: string; to: string; hint: string; ends: boolean }> = {
  association: { title: 'Association', from: 'From', to: 'To', hint: 'One class knows the other.', ends: true },
  aggregation: { title: 'Aggregation', from: 'Whole', to: 'Part', hint: 'The part can exist without the whole.', ends: true },
  composition: { title: 'Composition', from: 'Whole', to: 'Part', hint: 'The part lives and dies with the whole.', ends: true },
  generalization: { title: 'Generalization', from: 'Child', to: 'Parent', hint: 'The child inherits from the parent.', ends: false },
  realization: { title: 'Realization', from: 'Class', to: 'Interface', hint: 'The class implements the interface.', ends: false },
  dependency: { title: 'Dependency', from: 'User', to: 'Used', hint: 'A change in the used class can affect the user.', ends: false },
};
export const LINK_KIND_ORDER = Object.keys(LINK_KINDS) as LinkKind[];
