import { lazy, Suspense, useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import FeatureDetailPage from '@/features/spend/FeatureDetailPage'
import Header from './Header'
import FactorExposuresPage from '@/features/factors/FactorExposuresPage'
import SpendPage from '@/features/spend/SpendPage'

const GalleryPage = lazy(() => import('@/features/gallery/GalleryPage'))

type Health = 'loading' | 'ok' | 'unreachable'

function Home() {
  const [health, setHealth] = useState<Health>('loading')

  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad response'))))
      .then((body) => setHealth(body.status === 'ok' ? 'ok' : 'unreachable'))
      .catch(() => setHealth('unreachable'))
  }, [])

  return <p>API status: {health}</p>
}

/** Rendered inside a Router (BrowserRouter in main.tsx, MemoryRouter in tests). */
function App() {
  return (
    <>
      <Header />
      <main>
        <Suspense fallback={<p>Loading…</p>}>
        <Routes>
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/" element={<Home />} />
          <Route path="/factors" element={<FactorExposuresPage />} />
          <Route path="/spend" element={<SpendPage />} />
          <Route path="/spend/features/:issue" element={<FeatureDetailPage />} />
        </Routes>
        </Suspense>
      </main>
    </>
  )
}

export default App
