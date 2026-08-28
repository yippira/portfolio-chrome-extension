import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../shared/theme.css'
import './options.css'
import { Options } from './Options'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Options />
    </StrictMode>,
  )
}
