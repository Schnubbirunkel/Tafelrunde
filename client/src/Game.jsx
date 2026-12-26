import { Component } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { t } from './i18n.js'
import * as S from './store.js'
import { Ic, IBtn, Avatar, Btn, openWin, Win, Toasts, AskHost, PickHost, loadAssets, assets } from './ui.jsx'
import { BoardView, SceneBar, Toolbar } from './board/BoardUi.jsx'
import { ChatPanel, sendChat } from './panels/Chat.jsx'
import { CharsPanel, JournalPanel, HandoutWin, ImgWin } from './panels/Journal.jsx'
import { AudioPanel, LocalVol } from './panels/Audio.jsx'
import { AssetsPanel, CombatPanel, KitPanel, SettingsPanel, TableWin, DeckWin, KeysWin, BuilderWin } from './panels/More.jsx'
import { RulesPanel, BookWin } from './panels/Rules.jsx'
import { MapsPanel } from './panels/Maps.jsx'
import { MapEditor, drawing, newMap } from './draw/MapEditor.jsx'
import { CharWin } from './sheet/Sheet.jsx'
import { TokenWin } from './sheet/Token.jsx'
import { DiceTray, DiceStage } from './dice/DiceTray.jsx'
import { DiceSkinWin } from './dice/DiceSkins.jsx'
import { DiceKitHost } from './dice/DiceKit.jsx'
import { needClick, unlock } from './audio.js'

const TABS = [['chat', 'MessagesSquare', 'Chat|Chat', ChatPanel], ['chars', 'Users', 'Figuren|Characters', CharsPanel], ['journal', 'BookOpenText', 'Handouts|Handouts', JournalPanel], ['maps', 'DraftingCompass', 'Karten zeichnen|Draw maps', MapsPanel], ['rules', 'LibraryBig', 'Regelwerke|Rulebooks', RulesPanel], ['combat', 'Swords', 'Kampf|Combat', CombatPanel], ['audio', 'Music', 'Musik und Geräusche|Music and sounds', AudioPanel], ['kit', 'Spade', 'Makros, Tabellen, Decks|Macros, tables, decks', KitPanel], ['assets', 'Images', 'Bibliothek|Library', AssetsPanel], ['set', 'Settings', 'Einstellungen|Settings', SettingsPanel]]
const WINS = { char: CharWin, token: TokenWin, handout: HandoutWin, img: ImgWin, table: TableWin, deck: DeckWin, keys: KeysWin, builder: BuilderWin, book: BookWin, dice: DiceSkinWin }
const SIZES = { char: [840, 720], token: [780, 640], handout: [620, 640], img: [700, 620], table: [680, 560], deck: [680, 560], keys: [520, 620], builder: [860, 700], book: [900, 780], dice: [660, 660] }

/** A fault in one window or panel must never take the table down. */
class Guard extends Component {
  state = { e: null }
  static getDerivedStateFromError(e) { return { e } }
  componentDidCatch(e) { console.error(e) }
  render({ children, w }, { e }) { if (!e) return children; const x = <div class="empty"><p>{t('Hier ist etwas schiefgegangen.|Something went wrong here.')}</p><Btn i="RefreshCw" onClick={() => this.setState({ e: null })}>{t('Erneut versuchen|Try again')}</Btn></div>; return w ? <Win w={w} title={t('Fehler|Error')} icon="TriangleAlert">{x}</Win> : x }
}

export function Game({ id, leave }) {
  useEffect(() => {
    assets.value = null; S.connect(id); const open = (w) => openWin({ size: SIZES[w.type], ...w }), ref = (r) => { const d = S.get(r); d ? open({ type: d.type === 'character' ? 'char' : 'handout', id: r }) : S.toast('Dieses Handout ist nicht für dich freigegeben|This handout is not shared with you') }
    const off = [S.on('open', open), S.on('openRef', ref), S.on('drawMap', m => (drawing.value = m)), S.on('drawNew', () => (drawing.value = newMap())), S.on('leave', leave), S.on('show', m => setTimeout(() => ref(m.id), 120)), S.on('showImg', m => open({ type: 'img', id: m.src, src: m.src, name: m.name }))]
    const stop = (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }; addEventListener('dragover', stop); addEventListener('drop', stop)
    return () => { off.forEach(f => f()); removeEventListener('dragover', stop); removeEventListener('drop', stop); drawing.value = null; S.disconnect() }
  }, [id])
  const g = S.game.value; useEffect(() => { document.title = g ? `${g.name} – Tafelrunde` : 'Tafelrunde' }, [g?.name])
  if (!g || !S.me.value) return <div class="loading"><img src="/icon.svg" width="72" height="72" alt="" /><p>{t('Der Tisch wird gedeckt …|Setting the table …')}</p><Btn onClick={leave}>{t('Zurück|Back')}</Btn><Toasts /></div>
  const tb = S.tab.value, so = S.sideOpen.value, tabs = TABS.filter(x => x[0] !== 'maps' || S.isGm()), P = (tabs.find(x => x[0] === tb) || tabs[0])[3], macros = S.list('macro').filter(m => m.bar && !m.die).sort(S.cmp), typing = S.isGm()
  const pick = (k) => { if (tb === k && so) S.sideOpen.value = false; else { S.tab.value = k; S.sideOpen.value = true } }
  return <div class={`game ${so ? 'side-on' : ''}`}>
    <main class="table"><BoardView /><DiceStage /><header class="top"><IBtn i="ArrowLeft" title="Zu deinen Runden|Back to your games" onClick={leave} /><SceneBar /></header><Toolbar />
      <div class="players">{S.members.value.filter(m => m.online).map(m => <span class="pl" key={m.id} title={m.name + (m.role === 'gm' ? t(' (Spielleitung)| (GM)') : '')}><Avatar img={m.img} name={m.name} color={m.color} s={34} /><small>{m.name}</small></span>)}</div>
      <footer class="bottom">{!!macros.length && <div class="mbar">{macros.map(m => <button type="button" class="btn sm" key={m.id} title={m.cmd} style={m.color ? { borderColor: m.color, color: m.color } : null} onClick={() => sendChat(m.cmd)}>{m.name}</button>)}</div>}<DiceTray /></footer>
      {needClick.value && <button type="button" class="btn pri snd" onClick={unlock}><Ic n="Volume2" /> {t('Es läuft etwas. Ton einschalten|Sound is playing. Turn it on')}</button>}
      {!S.online.value && <div class="offl" role="alert"><Ic n="WifiOff" />{t('Verbindung weg, ich verbinde neu …|Connection lost, reconnecting …')}</div>}
      {S.preview.value && <button type="button" class="btn pv" onClick={() => (S.preview.value = false)}><Ic n="ScanEye" s={16} />{t('Ansicht der Spielenden beenden|Leave player view')}</button>}
    </main>
    <aside class="side"><nav class="stabs" aria-label={t('Bereiche|Sections')}>{so && <i class="stabp" style={{ '--n': Math.max(0, tabs.findIndex(x => x[0] === tb)) }} />}{tabs.map(([k, i, l]) => <button type="button" key={k} class={tb === k && so ? 'on' : ''} title={t(l)} aria-label={t(l)} aria-current={tb === k} onClick={() => pick(k)}><Ic n={i} s={20} />{k === 'chat' && S.unread.value > 0 && !(tb === 'chat' && so) && <b class="cnt">{Math.min(99, S.unread.value)}</b>}</button>)}</nav>
      {so && <div class="sbody"><h2 class="sh">{t((tabs.find(x => x[0] === tb) || tabs[0])[2])}</h2><Guard key={tb}><P /></Guard></div>}</aside>
    {S.windows.value.map(w => { const C = WINS[w.type]; return C && <Guard key={w.key} w={w}><C w={w} /></Guard> })}
    {drawing.value && S.isGm() && S.get(drawing.value) && <Guard key={drawing.value}><MapEditor id={drawing.value} /></Guard>}
    <Toasts /><DiceKitHost /><PickHost /><AskHost />
  </div>
}
