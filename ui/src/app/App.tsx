import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { BatchAdd } from '../features/BatchAdd'
import { ThingList } from '../features/ThingList'
import { ThingDetails } from '../features/ThingDetails'
import { ThingForm } from '../features/ThingForm'
import classes from './app.module.scss'
import './theme.css'

export const App = () => (
  <BrowserRouter>
    <div className={classes.layout}>
      <header className={classes.header}>
        <Link to="/" className={classes.brand}>Things &amp; Stuff</Link>
        <div className={classes.headerActions}>
          <Link to="/batch" className={classes.batchButton} title="Пакетное добавление">Пакет</Link>
          <Link to="/things/new" className={classes.addButton} title="Добавить вещь">＋ Добавить</Link>
        </div>
      </header>
      <main className={classes.main}>
        <Routes>
          <Route path="/" element={<ThingList />} />
          <Route path="/batch" element={<BatchAdd />} />
          <Route path="/things/new" element={<ThingForm />} />
          <Route path="/things/:id" element={<ThingDetails />} />
          <Route path="/things/:id/edit" element={<ThingForm />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  </BrowserRouter>
)
