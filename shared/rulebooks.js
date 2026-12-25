// Which game system a rulebook belongs to.

/** Which system a rulebook belongs to, judged by its name; '' if that is not clear. More specific ones first. */
const TITLES = {
  deltagreen: /delta.?green|agent.?s.?handbook|handler.?s.?guide/i, bladerunner: /blade.?runner/i, cyberpunk2020: /cyber.?punk|night.?city/i, dsa5: /\bdsa|schwarze.?auge|aventur/i,
  coc7: /cthul|\bcoc\b|keeper|investigator|arkham/i, dnd5e: /\bd\s?(&|n|and|und)\s?d\b|dungeon|\b5e\b|player.?s.?handbook|spielerhandbuch|monster.?(manual|handbuch)|\b(phb|dmg|srd)\b/i,
}
export const guessSystem = (name = '') => Object.keys(TITLES).find(k => TITLES[k].test(name.replace(/_/g, ' '))) || ''
/** The system of a `book` doc or library entry: what somebody chose, else what the name says. 'all' fits every game, '' is not known yet. */
export const bookSystem = (b) => b.system || guessSystem(b.name)
