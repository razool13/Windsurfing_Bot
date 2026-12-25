import '@fontsource/assistant/hebrew-400.css'
import '@fontsource/assistant/hebrew-600.css'
import '@fontsource/assistant/hebrew-700.css'
import '@fontsource/assistant/latin-400.css'
import '@fontsource/assistant/latin-600.css'
import '@fontsource/assistant/latin-700.css'
import '@fontsource/secular-one/hebrew-400.css'
import '@fontsource/secular-one/latin-400.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { createDemoApi } from './api/demoApi'
import { createSupabaseApi } from './api/supabaseApi'
import { App } from './ui/App'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = import.meta.env
createRoot(document.getElementById('root')!).render(<App api={url && key ? createSupabaseApi(url, key) : createDemoApi()} />)
