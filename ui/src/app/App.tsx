import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { BatchAdd } from '../features/BatchAdd'
import { ServerDot, SyncStrip } from '../features/SyncStatus'
import { ThingList } from '../features/ThingList'
import { ThingCreate, ThingDetails } from '../features/ThingDetails'
import classes from './app.module.scss'
import './theme.css'

export const App = () => (
  <BrowserRouter>
    <div className={classes.layout}>
      <header className={classes.header}>
        <div className={classes.brand}>
          <Link to="/" className={classes.brandLink}>Things &amp; Stuff</Link>
          <ServerDot />
        </div>
        <div className={classes.headerActions}>
          <Link to="/batch" className={classes.batchButton} title="Пакетное добавление">Пакет</Link>
          <Link to="/things/new" className={classes.addButton} title="Добавить вещь">＋ Добавить</Link>
        </div>
      </header>
      {/* видна, только когда нет связи или есть неотправленные вещи */}
      <SyncStrip />
      <main className={classes.main}>
        <Routes>
          <Route path="/" element={<ThingList />} />
          <Route path="/batch" element={<BatchAdd />} />
          <Route path="/things/new" element={<ThingCreate />} />
          <Route path="/things/:id" element={<ThingDetails />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  </BrowserRouter>
)
