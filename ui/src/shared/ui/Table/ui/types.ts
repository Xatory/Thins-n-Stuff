import type { PropsWithChildren, ReactNode } from 'react';

export type CellRendererProps<Row extends object> = {
  colIndex: number;
  rowIndex: number;
  row: Row;
}

export type CellRenderer<Row extends object> = (props: PropsWithChildren<CellRendererProps<Row>>) => ReactNode;

export type Column<Row extends object> = {
  key?: keyof Row;
  title?: string;
  render?: CellRenderer<Row>;
  width?: number;
}

