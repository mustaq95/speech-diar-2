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
        <main>{/* keyed so each screen gets its own element: a reused one kept the last screen's scroll position */}
          <Routes>
            <Route path="/today" element={<section key="today" className="view" id="v-today"><Today /></section>} />
            <Route path="/umrah" element={<section key="umrah" className="view" id="v-umrah"><Umrah /></section>} />
            <Route path="/count" element={<section key="count" className="view" id="v-count"><Count /></section>} />
            <Route path="/plan" element={<section key="plan" className="view" id="v-plan"><Plan /></section>} />
            <Route path="/pack" element={<section key="pack" className="view" id="v-pack"><Pack /></section>} />
            <Route path="/read" element={<section key="read" className="view" id="v-read"><Read /></section>} />
            <Route path="/map" element={<section key="map" className="view" id="v-map"><MapView /></section>} />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
        </main>
      </div>
      <TabBar />
    </HashRouter>
  )
}
