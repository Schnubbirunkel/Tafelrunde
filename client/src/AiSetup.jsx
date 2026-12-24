import { useEffect, useState } from 'preact/hooks'
import { t } from './i18n.js'
import * as S from './store.js'
import { api } from './api.js'
import { Ic, Btn, Field, Select } from './ui.jsx'

const OPENAI = 'https://api.openai.com/v1'
/** Connection of the AI helper. The key goes to the server and never comes back. */
export function AiSetup() {
  const [d, sd] = useState(null), [key, sk] = useState(''), [busy, sb] = useState(''), [ls, sl] = useState(null), [res, sr] = useState(null), up = (p) => { sd({ ...d, ...p }); sr(null) }
  useEffect(() => { api('/admin/ai').then(sd).catch(S.fail) }, [])
  if (!d) return null
  const body = () => ({ url: d.url, model: d.model, who: d.who, ...(key.trim() ? { key } : {}) })
  const save = async (x) => {
    sb('save'); sr(null)
    try { const r = await api('/admin/ai', 'PUT', { ...body(), ...x }); sk(''); sd(r); sr(r.test); if (r.test.ok) S.toast('Die KI ist verbunden|The AI is connected'); const me = await api('/me'); S.user.value = me.user } catch (e) { sr({ ok: false, error: e.message }) }
    sb('')
  }
  const load = async () => { sb('models'); sr(null); try { sl(await api('/admin/ai/models', 'POST', body())) } catch (e) { sl([]); sr({ ok: false, error: e.message, list: true }) } sb('') }
  return <section class="aiset"><h3>{t('KI-Hilfe für die Spielleitung|AI helper for the GM')}</h3>
    <p class="hint">{t('Beantwortet Regelfragen, entwirft NSCs und stellt Klangszenen zusammen. Geht mit OpenAI und jedem Dienst, der dieselbe Schnittstelle anbietet. An den Dienst gehen nur deine Eingabe, Name und System der Runde, die Buchtitel, bei Regelfragen die passenden Textstellen und bei Klangszenen die Titel deiner Audiodateien.|Answers rules questions, drafts NPCs and puts sound scenes together. Works with OpenAI and any service with the same interface. The service only receives your input, the game’s name and system, the book titles, for rules questions the matching passages and for sound scenes the titles of your audio files.')}</p>
    <form onSubmit={e => { e.preventDefault(); if (!busy) save() }}>
      <Field l="Base-URL|Base URL" hint={d.url === OPENAI ? 'Das ist die Adresse von OpenAI. Für einen anderen Dienst trägst du seine Adresse ein, meist endet sie auf /v1|This is OpenAI’s address. For another service enter its address, it usually ends in /v1' : 'Meist endet die Adresse auf /v1|The address usually ends in /v1'}><input type="text" inputMode="url" spellcheck={false} autoCapitalize="none" placeholder={OPENAI} value={d.url} onInput={e => up({ url: e.currentTarget.value })} /></Field>
      <Field l="API-Key|API key" hint={d.hasKey ? 'Gespeichert. Leer lassen, um ihn zu behalten|Saved. Leave empty to keep it' : 'Der geheime Schlüssel deines Dienstes. Er bleibt auf dem Server|Your service’s secret key. It stays on the server'}><input type="password" autoComplete="off" placeholder={d.hasKey ? '••••••••' : 'sk-…'} value={key} onInput={e => { sk(e.currentTarget.value); sr(null) }} /></Field>
      <Field l="Modell|Model" hint="Name genau wie beim Dienst. Leer: Tafelrunde sucht ein günstiges aus|The name exactly as the service uses it. Empty: Tafelrunde picks a low-cost one"><input type="text" spellcheck={false} autoCapitalize="none" placeholder={t('Automatisch|Automatic')} value={d.model} onInput={e => up({ model: e.currentTarget.value })} /></Field>
      <div class="row wrap"><Btn i="ListFilter" kind="sm" disabled={!!busy} onClick={load}>{busy === 'models' ? t('Wird geladen …|Loading …') : t('Verfügbare Modelle laden|Load available models')}</Btn>{!!ls?.length && <Select v={ls.includes(d.model) ? d.model : ''} on={model => up({ model })} aria-label={t('Verfügbare Modelle|Available models')} opts={[['', t('{n} gefunden, hier wählen|{n} found, choose here', { n: ls.length })], ...ls.map(m => [m, m])]} />}{ls && !ls.length && !res && <span class="hint">{t('Der Dienst nennt keine Modelle. Trag den Namen selbst ein.|The service lists no models. Enter the name yourself.')}</span>}</div>
      <Field l="Wer darf sie nutzen?|Who may use it?" hint="Die Kosten laufen über deinen Zugang|Usage is billed to your account"><Select v={d.who} on={who => up({ who })} opts={[['admin', 'Nur wer den Server verwaltet|Only server administrators'], ['gms', 'Alle Spielleitungen auf diesem Server|All GMs on this server'], ['off', 'Niemand, die KI-Hilfe ist aus|Nobody, the helper is off']]} /></Field>
      {res && (res.ok ? <p class="good" role="status"><Ic n="CircleCheck" s={16} /> {t('Verbunden mit {m}, Antwortzeit {s} s.|Connected to {m}, response time {s} s.', { m: res.model, s: Math.max(1, Math.round(res.ms / 1000)) })}</p> : res.error && <p class="err" role="alert">{t(res.error)}{res.list ? ' ' + t('Den Modellnamen kannst du auch selbst eintragen.|You can also enter the model name yourself.') : ''}</p>)}
      <div class="row wrap"><button class="btn pri" disabled={!!busy}><Ic n="Plug" s={16} /><span>{busy === 'save' ? t('Wird getestet …|Testing …') : t('Speichern und Verbindung testen|Save and test connection')}</span></button>{d.hasKey && <Btn disabled={!!busy} onClick={() => save({ clear: true, key: undefined })}>{t('Key entfernen|Remove key')}</Btn>}</div></form></section>
}
