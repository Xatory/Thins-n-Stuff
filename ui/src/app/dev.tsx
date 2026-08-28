import { Item } from '../features/Item'
import { Table, type Column } from '../shared/ui'
import './theme.css';

type Item = {
  id: number;
  name: string;
  isStore: boolean;
}

export const AppDev = () => {

  const items: Item[] = [
    {
      id: 1,
      name: 'item 1',
      isStore: true,
    }
  ] as const;

  const columns: Column<Item>[] = [
    {
      key: 'id',
      title: 'ID',
    },
    {
      key: 'name',
      title: 'Name',
    },
    {
      title: 'Store?',
      render: ({ row }) => <input type="checkbox" checked={row.isStore} disabled />,
      width: 40,
    }
  ]

  return (
    <>
      <Table columns={columns} rows={items} />
      <Item />
    </>
  )
}