import type { Column } from './types'
import classes from './styles.module.scss';

export type HeaderProps<Row extends object> = {
  columns: Column<Row>[];
}

export const Header = <Row extends object>({ columns }: HeaderProps<Row>) => {

  return columns.map((column, index) => (
    <div
      key={[index, column.key].filter(Boolean).join('-')}
      className={classes.headerCell}
    >
      {column.title ?? null}
    </div>
  ));
}