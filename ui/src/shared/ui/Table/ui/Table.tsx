import type { Column } from './types';
import { Body } from './Body';
import { Header } from './Header';
import classes from './styles.module.scss';
import { useMemo, type CSSProperties } from 'react';

export type TableProps<Row extends object> = {
  columns: Column<Row>[];
  rows: Row[];
}

export const Table = <Row extends object>({ columns, rows }: TableProps<Row>) => {

  const tableStyle = useMemo<CSSProperties>(() => ({
    gridTemplateColumns: columns.map((col) => col.width ? `${col.width}px` : 'auto').join(' '),
  }), [columns]);

  return (
    <div className={classes.table} style={tableStyle}>
      <Header columns={columns} />
      <Body columns={columns} rows={rows} />
    </div>
  );
}