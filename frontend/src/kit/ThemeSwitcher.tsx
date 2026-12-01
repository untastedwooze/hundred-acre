import { setThemeChoice, themeChoices, useThemeChoice } from './theme'

export default function ThemeSwitcher() {
  const choice = useThemeChoice()
  return (
    <label>
      Theme{' '}
      <select value={choice} onChange={(e) => setThemeChoice(e.target.value)}>
        {themeChoices().map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  )
}
