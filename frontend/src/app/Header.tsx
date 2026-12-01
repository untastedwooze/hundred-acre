import { Link } from 'react-router-dom'
import HeaderSearch from './HeaderSearch'
import { useSpendTotal } from '@/features/spend/queries'
import { formatMoney } from '@/kit/formatters'
import ThemeSwitcher from '@/kit/ThemeSwitcher'

export default function Header() {
  const { data: total, isError } = useSpendTotal()

  return (
    <header>
      <strong>hundred-acre</strong>
      <nav aria-label="Main">
        <Link to="/factors">Factor Exposures</Link>
        <Link to="/gallery">Gallery</Link>
      </nav>
      <HeaderSearch />
      <span aria-label="Total Spend">
        {total && (
          <>
            <Link to="/spend">
              Spend to date: <span>{formatMoney(total.dollars)}</span>
            </Link>
            {total.unpriced_messages > 0 && <em> ({total.unpriced_messages} unpriced)</em>}
          </>
        )}
        {isError && 'Spend unavailable'}
      </span>
      <ThemeSwitcher />
    </header>
  )
}
