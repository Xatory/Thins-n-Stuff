import type { Column } from './types';
import classes from './styles.module.scss';

export type BodyProps<Row extends object> = {
  columns: Column<Row>[];
  rows: Row[];
}

export const Body = <Row extends object>({ rows, columns }: BodyProps<Row>) => {

  return rows.flatMap((row, rowIndex) => columns.map((column, colIndex) => (
    <div key={`${rowIndex}:${colIndex}`} className={classes.cell}>
      {column.render
        ? column.render({ row, colIndex, rowIndex })
        : (
          column.key
            ? String(row[column.key])
            : ''
        )
      }
    </div>
  )));
}