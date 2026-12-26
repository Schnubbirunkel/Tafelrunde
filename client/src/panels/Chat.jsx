import { useEffect, useRef, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { t, lang } from '../i18n.js'
import * as S from '../store.js'
import { Ic, IBtn, Btn, Avatar, Empty, MenuBtn, MI, ask, confirmDel } from '../ui.jsx'
import { inline } from '../md.jsx'
import { src } from '../art.js'
import { chime } from '../audio.js'

/** Messages whose dice are still rolling; their result stays hidden until then. */
export const rolling = signal(new Set())
const TIP = { good: 'good', crit: 'crit', bad: 'bad', fail: 'fail' }

const tint = (c) => (c ? { boxShadow: `inset 0 -3px ${c}` } : null)
const Parts = ({ parts }) => <span class="parts">{parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p.replace(/\*/g, '×')}</span> : p.label ? <em key={i}>{t(p.label)}</em> : p.digits ? <span class="digs" key={i}>{p.rolls.map((r, j) => <span key={j} class="dig"><b style={tint(r.c)}>{r.v}</b>{r.l && <small>{t(r.l)}</small>}</span>)}</span> : <span class="dg" key={i} title={p.d}>{p.rolls.map((r, j) => <span key={j} style={tint(p.c)} class={`d ${r.drop ? 'drop' : ''} ${r.crit === 1 || r.s === 1 ? 'hi' : r.crit === -1 || r.s === -1 ? 'lo' : ''}`}>{r.sub ? <Parts parts={r.sub} /> : r.f ?? r.v}{r.ex ? '!' : ''}</span>)}</span>))}</span>
/** Dice with words on them: "2× Hit, 1× Shield" */
const symText = (r) => Object.entries(r.syms || {}).map(([k, n]) => `${n}× ${k}`).join(', ') || t('Nichts|Nothing')
const Total = ({ r }) => (r.syms ? <>{symText(r)}{r.total ? ` (${r.total})` : ''}</> : r.total)
function Inl({ r }) { const [o, so] = useState(false); return <button type="button" class={`inl ${r.crit === 1 ? 'crit' : r.crit === -1 ? 'bad' : ''}`} title={r.expr} onClick={() => so(!o)}>{o ? <><Parts parts={r.parts} /> = </> : null}<b><Total r={r} /></b></button> }
export const Body = ({ s, rolls }) => <>{String(s).split(/(\u0001\d+\u0001)/).map((x, i) => { const m = /^\u0001(\d+)\u0001$/.exec(x); return m ? <Inl key={i} r={rolls[+m[1]]} /> : <span key={i}>{x.split('\n').flatMap((l, n) => (n ? [<br />, ...inline(l)] : inline(l)))}</span> })}</>
const Wait = () => <span class="wait" aria-label={t('Würfel rollen|Rolling')}><i /><i /><i /></span>
export function RollView({ r, wait }) { return <div class={`roll ${!wait && (r.crit === 1 ? 'crit' : r.crit === -1 ? 'bad' : '')}`}>{r.label && <div class="rlabel">{t(r.label)}</div>}<div class="rrow"><div class="rexp">{!r.parts.some(p => p.digits || p.sides === 'X') && <small>{r.expr}</small>}{!wait && <Parts parts={r.parts} />}</div><b class={`tot ${r.syms ? 'syms' : ''}`}>{wait ? <Wait /> : <Total r={r} />}</b></div>{r.out && !wait && <div class="outc">{r.out}</div>}{r.success && !wait && <small>{t('Erfolge|Successes')}</small>}</div> }

function Msg({ m, prev }) {
  const gm = S.isGm(), wait = rolling.value.has(m.id), me = S.me.value.id, cont = prev && prev.uid === m.uid && prev.name === m.name && prev.kind === 'msg' && m.kind === 'msg' && !m.to && !prev.to && m.ts - prev.ts < 180000
  const who = S.members.value.find(x => x.id === m.uid)
  if (m.kind === 'secret') return <div class="msg note"><Ic n="EyeOff" s={14} /> {t('{n} würfelt verdeckt|{n} rolls in secret', { n: m.name })}</div>
  if (m.kind === 'desc') return <div class="msg desc"><Body s={m.text} rolls={m.rolls} /></div>
  if (m.kind === 'help') return <Help />
  const priv = m.gm || m.to
  return <article class={`msg ${cont ? 'cont' : ''} ${priv ? 'priv' : ''} k-${m.kind}`}>
    {!cont && (m.kind !== 'em' || priv) && <header>{<Avatar img={m.as ? m.as.img : who?.img} name={m.name} color={m.color} s={26} />}<strong style={{ color: m.color }}>{m.name}</strong>{m.as && who && <small>{who.name}</small>}{priv && <span class="tag">{m.toName ? t('an {n}|to {n}', { n: t(m.toName) }) : m.blind ? t('blind an SL|blind to GM') : m.gm ? t('nur SL|GM only') : t('nur du|only you')}</span>}<time>{new Date(m.ts).toLocaleTimeString(lang.value, { hour: '2-digit', minute: '2-digit' })}</time>{typeof m.id === 'number' && (gm || (m.uid === me && !m.rolls && !m.check)) && <IBtn i="X" s={13} class="mdel" title="Nachricht löschen|Delete message" onClick={() => S.send({ t: 'chatDel', id: m.id })} />}</header>}
    {m.kind === 'msg' && <div class="txt"><Body s={m.text} rolls={m.rolls} /></div>}
    {m.kind === 'em' && <div class="txt em">{m.name} <Body s={m.text} rolls={m.rolls} /></div>}
    {m.kind === 'roll' && m.rolls.map((r, i) => <RollView key={i} r={r} wait={wait} />)}
    {m.kind === 'check' && <div class={`roll check ${wait ? '' : TIP[m.check.tone]}`}>{m.check.label && <div class="rlabel">{t(m.check.label)}</div>}<div class="rrow"><div class="rexp"><small>{m.check.target != null ? t('Ziel {n}|Target {n}', { n: m.check.target }) : ''} {t(m.check.sub)}</small>{!wait && m.check.detail && <span class="dg">{m.check.detail.map((d, i) => <span key={i} class={`d ${d.drop ? 'drop' : ''} ${d.of != null ? (d.v <= d.of ? 'hi' : 'lo') : ''}`} title={d.of != null ? '≤ ' + d.of : ''}>{d.v}</span>)}</span>}</div><b class="tot">{wait ? <Wait /> : m.check.sys === 'dsa' ? null : m.check.total}</b></div>{!wait && <div class="outc">{t(m.check.outcome)}</div>}{!wait && m.check.sys === 'br' && m.check.canPush && (gm || m.uid === me) && !S.chat.value.some(x => x.check?.from === m.id) && <Btn i="RefreshCw" kind="sm" onClick={() => sendChat('/blade push ' + m.id)}>{t('Pushen|Push')}</Btn>}</div>}
    {m.kind === 'card' && <div class="card">{m.card.name && <h4><Body s={m.card.name} rolls={m.rolls} /></h4>}{wait ? <Wait /> : <dl>{m.card.rows.map(([k, v], i) => <div key={i}><dt>{t(k)}</dt><dd><Body s={v} rolls={m.rolls} /></dd></div>)}</dl>}{m.card.desc && <p><Body s={m.card.desc} rolls={m.rolls} /></p>}</div>}
    {m.kind === 'table' && <div class="card"><h4>{m.label}</h4>{m.rows.map((r, i) => <div key={i}>{r.img && <img class="mdimg" src={src(r.img)} alt="" />}<p><Body s={r.text} rolls={m.rolls} /></p></div>)}</div>}
    {m.kind === 'cards' && <div class="card"><h4>{m.label}</h4><div class="hand">{m.cards.map((c, i) => <CardFace key={i} c={c} />)}</div></div>}
  </article>
}
export const CardFace = ({ c, back, ...p }) => <button type="button" class="pcard" title={c?.name} onClick={() => c?.img && S.emit('open', { type: 'img', id: c.img, src: c.img, name: c.name })} {...p}>{back ? (c?.back ? <img src={src(c.back, true)} alt="" /> : <span class="cback" />) : c.img ? <img src={src(c.img, true)} alt={c.name} /> : <span class="ctxt"><b>{c.name}</b><small>{c.text}</small></span>}</button>

const HELP = [['/r 1d20+5 # Schleichen|/r 1d20+5 # Sneak', 'Würfeln, mit Beschriftung nach #|Roll, with a label after #'], ['4d6kh3, 2d20kl1, 4d6dl1', 'Höchste oder niedrigste behalten, niedrigste streichen|Keep highest or lowest, drop lowest'], ['3d6!, 3d6!!, 3d6!p', 'Explodierend, aufsummierend, abnehmend|Exploding, compounding, penetrating'], ['2d6r<2, 2d6ro<2', 'Neu würfeln: immer, einmal|Reroll: always, once'], ['6d10>7f1', 'Erfolge zählen, 1 zieht ab|Count successes, 1 subtracts'], ['d66, d666, digits(1d8,1d6)', 'Würfel als Stellen einer Zahl, der erste steht vorn|Dice as digits of a number, the first one leads'], ['3d{A,A,B,-}, d{-1,0,1}', 'Würfel mit eigenen Seiten|Dice with your own faces'], ['/r d66 ?? 11-16=Patzer; 66=Kritisch|/r d66 ?? 11-16=Fumble; 66=Critical', 'Text je nach Ergebnis|Text depending on the result'], ['4dF, d%, 2w6', 'Fudge, Prozent, deutsche Schreibweise|Fudge, percentile, German notation'], ['Text [[2d6+3]] Text|text [[2d6+3]] text', 'Wurf im Satz|Roll inside a sentence'], ['/gr, /blind, /sr', 'Verdeckt für SL, blind, nur für mich|To GM, blind, only me'], ['/coc 55 +1, /dg 40, /dsa 13/12/14 7 -1', 'Proben für Cthulhu, Delta Green, DSA|Checks for Cthulhu, Delta Green, TDE'], ['/blade 10 8 +1, /cp 14 +2 >20', 'Proben für Blade Runner (Würfel, Vorteil) und Cyberpunk (Wert, Schwierigkeit)|Checks for Blade Runner (dice, advantage) and Cyberpunk (value, difficulty)'], ['/w Name Text, /w sl Text|/w name text, /w gm text', 'Flüstern|Whisper'], ['/me, /desc, /as "Name" Text, /ooc|/me, /desc, /as "name" text, /ooc', 'Handlung, Beschreibung, als jemand sprechen, außerhalb der Rolle|Emote, description, speak as, out of character'], ['/table Name, /init', 'Zufallstabelle, Initiative|Random table, initiative'], ['@{dex}, @{Name|hp}, @{selected|bar1}', 'Werte einsetzen|Insert values'], ['?{Bonus|0}', 'Vor dem Wurf nachfragen|Ask before rolling'], ['#Makro, %{Aktion}|#macro, %{ability}', 'Makro oder Aktion ausführen|Run macro or ability']]
const pre = (s) => { const i = s.indexOf('|/'); const j = s.startsWith('Text') ? s.indexOf('|text') : s.startsWith('#') ? s.indexOf('|#') : i; return j > 0 ? (lang.value === 'de' ? s.slice(0, j) : s.slice(j + 1)) : s }
const Help = () => <div class="msg help"><h4>{t('Chat-Befehle|Chat commands')}</h4><dl>{HELP.map(([a, b]) => <div key={a}><dt><code>{pre(a)}</code></dt><dd>{t(b)}</dd></div>)}</dl></div>

/** Fill in ?{Question|default} and ?{Question|A|B|C} before sending. */
export async function sendChat(text, as) {
  let m
  while ((m = /\?\{([^{}|]+)(?:\|([^{}]*))?\}/.exec(text))) {
    const o = m[2]?.split('|') || [], v = await ask({ title: m[1], input: true, value: (o[0] || '').split(',').at(-1), ok: 'Weiter|Continue', ...(o.length > 1 ? { opts: o.map(x => { const [l, ...r] = x.split(','); return [r.length ? r.join(',') : l, l] }) } : {}) })
    if (v === null) return false
    text = text.split(m[0]).join(v)
  }
  S.send({ t: 'chat', text, as: as ?? (S.speakAs.value || null), sel: S.sel.value[0] }); return true
}
S.on('cmd', c => (typeof c === 'string' ? sendChat(c) : sendChat(c.text, c.as)))

export function ChatPanel() {
  const box = useRef(), inp = useRef(), stick = useRef(true), hist = useRef([]), hi = useRef(-1), [v, sv] = useState(''), msgs = S.chat.value, last = useRef(0), top = useRef(0)
  useEffect(() => { S.unread.value = 0 })
  // follow new messages, revealed rolls and loading images unless the reader scrolled up
  useEffect(() => { const e = box.current, o = new ResizeObserver(() => { if (stick.current) e.scrollTop = e.scrollHeight }); o.observe(e.firstElementChild); o.observe(e); return () => o.disconnect() }, [])
  const more = () => { const e = box.current, h = e.scrollHeight; stick.current = false; S.send({ t: 'chatMore', before: msgs.find(m => typeof m.id === 'number')?.id }); setTimeout(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight - h }, 250) }
  const go = async () => { const x = v.trim(); if (!x) return; stick.current = true; if (await sendChat(x)) { hist.current = [x, ...hist.current.filter(y => y !== x)].slice(0, 50); hi.current = -1; sv('') } inp.current?.focus() }
  const key = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go() } else if (e.key === 'ArrowUp' && (!v || hi.current >= 0)) { e.preventDefault(); hi.current = Math.min(hist.current.length - 1, hi.current + 1); sv(hist.current[hi.current] ?? v) } else if (e.key === 'ArrowDown' && hi.current >= 0) { e.preventDefault(); hi.current--; sv(hist.current[hi.current] ?? '') } }
  const chars = S.list('character').filter(S.canEditDoc).sort(S.cmp), ty = Object.entries(S.typing.value).filter(([u, a]) => Date.now() - a < 3500 && u !== S.me.value.id).map(([u]) => S.members.value.find(m => m.id === u)?.name).filter(Boolean)
  return <div class="chat">
    <div class="log" ref={box} role="log" onScroll={e => { const x = e.currentTarget, up = x.scrollTop < top.current; top.current = x.scrollTop; if (x.scrollHeight - x.scrollTop - x.clientHeight < 60) stick.current = true; else if (up) stick.current = false }}><div>
      {!S.chatEnd.value && msgs.length > 0 && <Btn kind="ghost sm" onClick={more}>{t('Ältere Nachrichten laden|Load older messages')}</Btn>}
      {!msgs.length && <Empty i="MessagesSquare">{t('Schreib etwas oder würfle mit /r 1d20. /help zeigt alle Befehle.|Write something or roll with /r 1d20. /help lists all commands.')}</Empty>}
      {msgs.map((m, i) => <Msg key={m.id} m={m} prev={msgs[i - 1]} />)}
    </div></div>
    <div class="ty">{ty.length ? t('{n} schreibt …|{n} is typing …', { n: ty.join(', ') }) : ''}</div>
    <div class="cin"><div class="row"><select class="as" value={S.speakAs.value} aria-label={t('Sprechen als|Speak as')} title={t('Sprechen als|Speak as')} onChange={e => (S.speakAs.value = e.currentTarget.value)}><option value="">{S.me.value.name}</option>{chars.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <IBtn i="CircleHelp" title="Alle Befehle|All commands" onClick={() => sendChat('/help')} />{S.isGm() && <MenuBtn><MI i="Trash2" danger onClick={async () => (await confirmDel('Der gesamte Chatverlauf wird für alle gelöscht.|The whole chat history will be deleted for everyone.')) && S.send({ t: 'chatClear' })}>{t('Chat leeren|Clear chat')}</MI></MenuBtn>}</div>
      <div class="row"><textarea ref={inp} rows={2} value={v} placeholder={t('Nachricht oder /r 2d6+3|Message or /r 2d6+3')} aria-label={t('Nachricht|Message')} onInput={e => { sv(e.currentTarget.value); if (Date.now() - last.current > 2000) { last.current = Date.now(); S.send({ t: 'typing' }) } }} onKeyDown={key} /><IBtn i="SendHorizontal" title="Senden|Send" class="pri" onClick={go} /></div></div>
  </div>
}
S.on('chat', m => { if (m.to && m.uid !== S.me.value?.id && m.kind === 'msg') chime() })
