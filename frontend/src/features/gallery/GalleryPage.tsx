import SpendBadge from '@/kit/SpendBadge'
import { sections } from './sections'

export default function GalleryPage() {
  return (
    <>
      <h1>Gallery</h1>
      <SpendBadge surface="gallery" />
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`gallery-${s.id}`} data-gallery-section={s.id}>
          <h2 id={`gallery-${s.id}`}>{s.title}</h2>
          {s.render()}
        </section>
      ))}
    </>
  )
}
