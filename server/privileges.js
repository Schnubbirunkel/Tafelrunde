// Host folders mounted as /data usually belong to root (ZimaOS, CasaOS). When started
// as root: hand the data folder to the unprivileged user, then give up root for good.
import fs from 'node:fs'
import path from 'node:path'
const ID = 1000 // "node" in the official image
if (process.getuid?.() === 0 && process.env.DROP_ROOT === '1') {
  const dir = path.resolve(process.env.DATA_DIR || './data')
  fs.mkdirSync(dir, { recursive: true })
  const own = (p) => { const s = fs.lstatSync(p); if (s.uid !== ID || s.gid !== ID) fs.lchownSync(p, ID, ID); if (s.isDirectory()) for (const f of fs.readdirSync(p)) own(path.join(p, f)) }
  own(dir)
  process.setgroups([]); process.setgid(ID); process.setuid(ID)
}
