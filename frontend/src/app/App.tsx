import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Header from './Header'
import { useHealth } from './queries'

// Each feature's routes load on demand, so visiting one page never downloads another feature.
const FactorExposuresPage = lazy(() => import('@/features/factors/FactorExposuresPage'))
const SecurityPage = lazy(() => import('@/features/security/SecurityPage'))
const SpendRoutes = lazy(() => import('@/features/spend/SpendRoutes'))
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
            <Route path="/securities/:securityId" element={<SecurityPage />} />
            <Route path="/spend/*" element={<SpendRoutes />} />
          </Routes>
        </Suspense>
      </main>
    </>
  )
}

export default App
