import type { Kind } from './types';

/** What differs between the three things you can place on the canvas. */
export const KINDS: Record<
  Kind,
  { title: string; noun: string; plural: string; rows: string; row: string; baseName: string; rowName: string; color: string; width: number }
> = {
  table: {
    title: 'Table', noun: 'table', plural: 'Tables', rows: 'Fields', row: 'field',
    baseName: 'table_name', rowName: 'field', color: '#69e4da', width: 220,
  },
  view: {
    title: 'View', noun: 'view', plural: 'Views', rows: 'Columns', row: 'column',
    baseName: 'view_name', rowName: 'column', color: '#93ccff', width: 220,
  },
  enum: {
    title: 'Enum', noun: 'enum', plural: 'Enums', rows: 'Values', row: 'value',
    baseName: 'enum_name', rowName: 'value', color: '#c4b3ff', width: 180,
  },
};

export const KIND_ORDER: Kind[] = ['table', 'view', 'enum'];
