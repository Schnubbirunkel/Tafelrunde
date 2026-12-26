import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { effect } from '@preact/signals'
import '@fontsource-variable/bricolage-grotesque/index.css'
import '@fontsource-variable/instrument-sans/index.css'
import './styles.css'
import './glass.css'
import './glass.js'
import { t } from './i18n.js'
import * as S from './store.js'
import { api } from './api.js'
import { Auth, Lobby, go } from './Lobby.jsx'
import { Game } from './Game.jsx'
import { Btn } from './ui.jsx'

function App() {
  const [path, sp] = useState(location.pathname), [info, si] = useState(null), [inv, sv] = useState(null), [err, se] = useState('')
  const load = async () => { try { const r = await api('/me'); S.user.value = r.user; si(r) } catch (e) { se(e.message) } }
  useEffect(() => { load(); const f = () => sp(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  const code = /^\/join\/([A-Za-z0-9]+)/.exec(path)?.[1], gid = /^\/game\/(g_[0-9a-f]+)/.exec(path)?.[1]
  useEffect(() => { sv(null); if (!code) return; se(''); api('/join/' + code).then(async r => { const u = (await api('/me')).user; if (u) { await api('/join/' + code, 'POST'); go('/game/' + r.id) } else sv({ ...r, code }) }).catch(e => se(e.message)) }, [code])
  if (err) return <div class="loading"><h2>{t(err)}</h2><Btn kind="pri" onClick={() => { se(''); go('/'); load() }}>{t('Zur Startseite|To the start page')}</Btn></div>
  if (!info || (code && !inv)) return <div class="loading"><img src="/icon.svg" width="72" height="72" alt="" /></div>
  if (!S.user.value) return <Auth key={inv?.code} setup={info.setup} registration={info.registration} invite={inv} https={info.https} onDone={async g => { await load(); go(g ? '/game/' + g : gid ? path : '/') }} />
  if (gid) return <Game id={gid} leave={() => go('/')} />
  return <Lobby refresh={load} https={info.https} />
}
if (import.meta.env.DEV || localStorage.getItem('debug')) window.__S = S
render(<App />, document.getElementById('app'))
