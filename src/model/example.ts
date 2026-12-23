import { COLORS, connect, emptyDiagram, fitBoxes, makeField, setFieldType, updateField } from './operations';
import type { Diagram, Field, Table } from './types';

const key = () => makeField({ name: 'id', type: 'INTEGER', pk: true, nullable: false });
const col = (name: string, type: string, over: Partial<Field> = {}) => makeField({ name, type, nullable: false, ...over });

/** A small shop schema that shows every kind of field and all the common relationship shapes. */
export function exampleDiagram(): Diagram {
  const table = (name: string, x: number, y: number, color: number, fields: Field[]): Table => ({
    id: crypto.randomUUID(), kind: 'table', query: '', name, x, y, width: 220, height: 200, color: COLORS[color].value, fields,
  });
  const customers = table('customers', 0, 0, 0, [
    key(), col('email', 'STRING(255)', { unique: true }), col('full_name', 'STRING(120)'),
    col('referred_by', 'INTEGER', { nullable: true }), col('created_at', 'DATETIME'),
  ]);
  const profiles = table('profiles', 0, 320, 0, [
    col('customer_id', 'INTEGER', { pk: true }), col('phone', 'STRING(30)', { nullable: true }),
    col('birthday', 'DATE', { nullable: true }),
  ]);
  const orders = table('orders', 400, 40, 1, [
    key(), col('customer_id', 'INTEGER'), col('coupon_id', 'INTEGER', { nullable: true }),
    col('status', 'STRING(20)', { indexed: true }), col('placed_at', 'DATETIME'),
  ]);
  const coupons = table('coupons', 400, 340, 1, [
    key(), col('code', 'STRING(20)', { unique: true }), col('percent_off', 'INTEGER'),
  ]);
  const items = table('order_items', 780, 0, 3, [
    col('order_id', 'INTEGER', { pk: true }), col('product_id', 'INTEGER', { pk: true }), col('quantity', 'INTEGER'),
  ]);
  const products = table('products', 780, 260, 3, [
    key(), col('name', 'STRING(120)', { indexed: true }), col('price', 'DECIMAL(10,2)'),
    col('description', 'TEXT', { nullable: true }),
  ]);

  const status: Table = {
    ...table('order_status', 60, 560, 3, ['pending', 'paid', 'shipped', 'cancelled'].map((name) => makeField({ name, type: '' }))),
    kind: 'enum',
  };
  const sales: Table = {
    ...table('product_sales', 780, 480, 4, [col('product_id', 'INTEGER'), col('units_sold', 'BIGINT'), col('revenue', 'DECIMAL(12,2)')]),
    kind: 'view',
    query: 'SELECT product_id, SUM(quantity) AS units_sold, SUM(quantity * price) AS revenue\nFROM order_items JOIN products ON products.id = product_id\nGROUP BY product_id',
  };

  let doc: Diagram = {
    ...emptyDiagram(), name: 'Example shop', tables: [customers, profiles, orders, coupons, items, products, status, sales],
  };
  const link = (a: Table, af: string, b: Table, bf: string) => {
    const id = (t: Table, name: string) => ({ tableId: t.id, fieldId: t.fields.find((f) => f.name === name)!.id });
    const result = connect(doc, id(a, af), id(b, bf));
    if ('doc' in result) doc = result.doc;
  };
  link(customers, 'id', customers, 'referred_by');
  link(customers, 'id', profiles, 'customer_id');
  link(customers, 'id', orders, 'customer_id');
  link(coupons, 'id', orders, 'coupon_id');
  link(orders, 'id', items, 'order_id');
  link(products, 'id', items, 'product_id');
  doc = setFieldType(doc, orders.id, orders.fields[3].id, status.name, status.id);
  doc = updateField(doc, orders.id, orders.fields[3].id, { defaultValue: 'pending' });
  return fitBoxes(doc);
}
