import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import FeatureDetailPage from '@/features/spend/FeatureDetailPage'
import Header from './Header'
import { useHealth } from './queries'
import FactorExposuresPage from '@/features/factors/FactorExposuresPage'
import SpendPage from '@/features/spend/SpendPage'

const GalleryPage = lazy(() => import('@/features/gallery/GalleryPage'))

function Home() {
  const { data, isPending } = useHealth()
  const health = isPending ? 'loading' : data?.status === 'ok' ? 'ok' : 'unreachable'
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
