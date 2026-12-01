import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import Header from './components/Header'
import TabBar from './components/TabBar'
import Today from './views/Today'
import Umrah from './views/Umrah'
import Count from './views/Count'
import Plan from './views/Plan'
import Pack from './views/Pack'
import Read from './views/Read'
import MapView from './views/Map'

export default function App() {
  return (
    <HashRouter>
      <div className="glow" aria-hidden="true"><i /><i /></div>
      <div className="app">
        <Header />
        <main>
          <Routes>
            <Route path="/today" element={<section className="view" id="v-today"><Today /></section>} />
            <Route path="/umrah" element={<section className="view" id="v-umrah"><Umrah /></section>} />
            <Route path="/count" element={<section className="view" id="v-count"><Count /></section>} />
            <Route path="/plan" element={<section className="view" id="v-plan"><Plan /></section>} />
            <Route path="/pack" element={<section className="view" id="v-pack"><Pack /></section>} />
            <Route path="/read" element={<section className="view" id="v-read"><Read /></section>} />
            <Route path="/map" element={<section className="view" id="v-map"><MapView /></section>} />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
        </main>
      </div>
      <TabBar />
    </HashRouter>
  )
}
