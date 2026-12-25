import { src } from './art.js'
import { emit, list } from './store.js'
import { linker } from '../../shared/autolink.js'
// Small markdown renderer. Builds elements, never HTML strings, so nothing a
// player types can run as code.
const INL = /(\*\*(.+?)\*\*)|(\*(.+?)\*)|(~~(.+?)~~)|(`(.+?)`)|(!\[([^\]]*)\]\(([^)\s]+)\))|(\[\[([^\]]+)\]\])|(\[([^\]]+)\]\(([^)]+)\))|(https?:\/\/[^\s<>)]+)/
/** `link` (from linker()) turns names in plain text into links. */
export function inline(s, link) {
  const out = []; let m, k = 0
  const plain = (x) => { if (!link) return void out.push(x); for (const p of link(x)) out.push(p.id ? <button type="button" key={k++} class="lk" onClick={() => emit('openRef', p.id)}>{p.text}</button> : p) }
  while (s && (m = INL.exec(s))) {
    if (m.index) plain(s.slice(0, m.index))
    if (m[1]) out.push(<strong key={k++}>{inline(m[2], link)}</strong>)
    else if (m[3]) out.push(<em key={k++}>{inline(m[4], link)}</em>)
    else if (m[5]) out.push(<s key={k++}>{inline(m[6], link)}</s>)
    else if (m[7]) out.push(<code key={k++}>{m[8]}</code>)
    else if (m[9]) out.push(<img key={k++} class="mdimg" src={src(m[11])} alt={m[10]} loading="lazy" onClick={() => emit('open', { type: 'img', id: m[11], src: m[11], name: m[10] })} />)
    else if (m[12]) { const n = m[13], d = [...list('handout'), ...list('character')].find(x => x.name?.toLowerCase() === n.toLowerCase()); out.push(d ? <button type="button" key={k++} class="lk" onClick={() => emit('openRef', d.id)}>{n}</button> : <span key={k++} class="lk dead">{n}</span>) }
    else if (m[14]) { const cmd = /^[!/]/.test(m[16]) ? m[16].replace(/^!/, '') : null; out.push(cmd ? <button type="button" key={k++} class="cmd" title={cmd} onClick={() => emit('cmd', cmd)}>{m[15]}</button> : /^https?:/.test(m[16]) ? <a key={k++} href={m[16]} target="_blank" rel="noopener noreferrer">{m[15]}</a> : m[14]) }
    else out.push(<a key={k++} href={m[17]} target="_blank" rel="noopener noreferrer">{m[17]}</a>)
    s = s.slice(m.index + m[0].length)
  }
  if (s) plain(s)
  return out
}
/** `self`: id of the document the text belongs to; names of other handouts and characters then become links. */
export function Md({ text, self, link = self && linker([...list('handout'), ...list('character')], self) }) {
  const L = String(text || '').split('\n'), out = []; let i = 0
  while (i < L.length) {
    const l = L[i]; let m
    if (!l.trim()) { i++; continue }
    if ((m = /^(#{1,4})\s+(.*)/.exec(l))) { const H = 'h' + (m[1].length + 2); out.push(<H>{inline(m[2], link)}</H>); i++; continue }
    if (/^---+$/.test(l.trim())) { out.push(<hr />); i++; continue }
    if (/^\s*([-*]|\d+\.)\s/.test(l)) { const o = /^\s*\d/.test(l), it = []; while (i < L.length && /^\s*([-*]|\d+\.)\s/.test(L[i])) it.push(<li>{inline(L[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''), link)}</li>); out.push(o ? <ol>{it}</ol> : <ul>{it}</ul>); continue }
    if (/^>/.test(l)) { const q = []; while (i < L.length && /^>/.test(L[i])) q.push(L[i++].replace(/^>\s?/, '')); out.push(<blockquote><Md text={q.join('\n')} link={link} /></blockquote>); continue }
    if (/^\|.*\|$/.test(l.trim())) { const r = []; while (i < L.length && /^\|.*\|$/.test(L[i].trim())) r.push(L[i++].trim().slice(1, -1).split('|').map(c => c.trim())); const hd = r[1]?.every(c => /^:?-+:?$/.test(c)); out.push(<table>{hd && <thead><tr>{r[0].map(c => <th>{inline(c, link)}</th>)}</tr></thead>}<tbody>{r.slice(hd ? 2 : 0).map(x => <tr>{x.map(c => <td>{inline(c, link)}</td>)}</tr>)}</tbody></table>); continue }
    const p = []; while (i < L.length && L[i].trim() && !/^(#{1,4}\s|>|---|\s*([-*]|\d+\.)\s|\|)/.test(L[i])) p.push(L[i++]); if (!p.length) p.push(L[i++]); out.push(<p>{p.flatMap((x, n) => (n ? [<br />, ...inline(x, link)] : inline(x, link)))}</p>)
  }
  return <div class="md">{out}</div>
}
