import { Route, Routes } from 'react-router-dom'
import FeatureDetailPage from './FeatureDetailPage'
import SpendPage from './SpendPage'

/** The spend feature's routes, mounted at /spend/* so the whole feature loads as one lazy chunk. */
export default function SpendRoutes() {
  return (
    <Routes>
      <Route index element={<SpendPage />} />
      <Route path="features/:issue" element={<FeatureDetailPage />} />
    </Routes>
  )
}
