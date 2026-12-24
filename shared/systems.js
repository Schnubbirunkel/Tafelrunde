// Character sheet definitions. Everything the sheet shows and rolls is data, so
// custom sheets built in the app use exactly the same format.
//
// Labels are "Deutsch|English". Field types: num, text, area, check, select,
// calc, res (current/max), skill (value + optional proficiency steps), track.
// Roll strings are chat commands; {d20}, {bonus} and {mod} are filled in from the
// switch at the top of the sheet, @{key} from the character.
import { calc } from './dice.js'

const F = (k, l, x = {}) => ({ k, l, t: 'num', ...x })
const T = (k, l, x = {}) => ({ k, l, t: 'text', ...x })
const A = (k, l, x = {}) => ({ k, l, t: 'area', ...x })

/* ---------------------------------------------------------------- D&D 5e */
const ab5 = [['str', 'Stärke|Strength'], ['dex', 'Geschicklichkeit|Dexterity'], ['con', 'Konstitution|Constitution'], ['int', 'Intelligenz|Intelligence'], ['wis', 'Weisheit|Wisdom'], ['cha', 'Charisma|Charisma']]
const sk5 = [
  ['acrobatics', 'dex', 'Akrobatik|Acrobatics'], ['arcana', 'int', 'Arkane Kunde|Arcana'], ['athletics', 'str', 'Athletik|Athletics'], ['performance', 'cha', 'Auftreten|Performance'],
  ['intimidation', 'cha', 'Einschüchtern|Intimidation'], ['sleight', 'dex', 'Fingerfertigkeit|Sleight of Hand'], ['history', 'int', 'Geschichte|History'], ['medicine', 'wis', 'Heilkunde|Medicine'],
  ['stealth', 'dex', 'Heimlichkeit|Stealth'], ['animal', 'wis', 'Mit Tieren umgehen|Animal Handling'], ['insight', 'wis', 'Motiv erkennen|Insight'], ['investigation', 'int', 'Nachforschungen|Investigation'],
  ['nature', 'int', 'Naturkunde|Nature'], ['religion', 'int', 'Religion|Religion'], ['deception', 'cha', 'Täuschen|Deception'], ['survival', 'wis', 'Überlebenskunst|Survival'],
  ['persuasion', 'cha', 'Überzeugen|Persuasion'], ['perception', 'wis', 'Wahrnehmung|Perception'],
]
const dnd5e = {
  id: 'dnd5e', name: 'D&D 5e', mode: 'd20', init: '1d20+@{dex_mod}+@{init_bonus}',
  bars: [['hp', 'hp_max', 'TP|HP'], ['ac', '', 'RK|AC'], ['hp_temp', '', 'Temporäre TP|Temp HP']],
  tabs: ['Werte|Stats', 'Kampf|Combat', 'Zauber|Spells', 'Hintergrund|Background'],
  sections: [
    { tab: 0, cols: 4, fields: [T('class', 'Klasse|Class'), F('level', 'Stufe|Level', { def: 1 }), T('race', 'Volk|Species'), T('background', 'Hintergrund|Background'), T('alignment', 'Gesinnung|Alignment'), F('xp', 'EP|XP'), { k: 'pb', l: 'Übungsbonus|Proficiency', t: 'calc', c: 'floor((max(@{level},1)-1)/4)+2', sign: 1 }, { k: 'inspiration', l: 'Inspiration|Inspiration', t: 'check' }] },
    { tab: 0, title: 'Attribute|Abilities', style: 'stats', cols: 6, fields: ab5.map(([k, l]) => ({ k, l, t: 'stat', def: 10, mod: k + '_mod', c: `floor((@{${k}}-10)/2)`, roll: `/r {d20}+@{${k}_mod} # ${l}` })) },
    { tab: 0, title: 'Rettungswürfe|Saving throws', cols: 3, fields: ab5.map(([k, l]) => ({ k: 'sv_' + k, l, t: 'skill', steps: 1, sign: 1, c: `@{${k}_mod}+@{pb}*@{sv_${k}_p}`, roll: `/r {d20}+@{sv_${k}} # ${l.split('|').map((x, i) => (i ? x + ' save' : 'Rettungswurf ' + x)).join('|')}` })) },
    { tab: 0, title: 'Fertigkeiten|Skills', cols: 3, fields: sk5.map(([k, a, l]) => ({ k: 'sk_' + k, l, t: 'skill', steps: 2, sign: 1, c: `@{${a}_mod}+@{pb}*@{sk_${k}_p}`, roll: `/r {d20}+@{sk_${k}} # ${l}` })) },
    { tab: 0, cols: 3, fields: [{ k: 'pp', l: 'Passive Wahrnehmung|Passive Perception', t: 'calc', c: '10+@{sk_perception}' }, T('languages', 'Sprachen|Languages'), T('profs', 'Weitere Übungen|Other proficiencies')] },
    { tab: 1, cols: 4, fields: [F('ac', 'Rüstungsklasse|Armor class', { def: 10 }), { k: 'hp', l: 'Trefferpunkte|Hit points', t: 'res', max: 'hp_max' }, F('hp_temp', 'Temporäre TP|Temp HP'), F('speed', 'Bewegung|Speed', { def: 30 }), T('hd', 'Trefferwürfel|Hit dice', { roll: '/r @{hd} # Trefferwürfel|Hit dice' }), F('init_bonus', 'Initiative-Bonus|Initiative bonus', { roll: '/init' }), { k: 'ds_ok', l: 'Todesrettung: Erfolge|Death saves: successes', t: 'track', n: 3 }, { k: 'ds_bad', l: 'Todesrettung: Fehlschläge|Death saves: failures', t: 'track', n: 3, roll: '/r {d20} # Todesrettungswurf|Death save' }] },
    { tab: 1, title: 'Angriffe|Attacks', list: 'attacks', cols: [T('name', 'Name|Name', { w: 3 }), T('atk', 'Angriff|To hit', { ph: '@{str_mod}+@{pb}', w: 2 }), T('dmg', 'Schaden|Damage', { ph: '1d8+@{str_mod}[Hieb]', w: 2 }), T('note', 'Notiz|Notes', { w: 2 })], roll: '&{card} {{name=@{row.name}}} {{Angriff|Attack=[[{d20}+@{row.atk}]]}} {{Schaden|Damage=[[@{row.dmg}]]}} {{Notiz|Notes=@{row.note}}}' },
    { tab: 1, title: 'Merkmale und Ressourcen|Features and resources', list: 'features', cols: [T('name', 'Merkmal|Feature', { w: 2 }), F('uses', 'Übrig|Left'), F('max', 'Max|Max'), T('desc', 'Beschreibung|Description', { w: 5 })], roll: '&{card} {{name=@{row.name}}} {{desc=@{row.desc}}}' },
    { tab: 1, title: 'Ausrüstung|Equipment', list: 'gear', cols: [T('name', 'Gegenstand|Item', { w: 4 }), F('qty', 'Anzahl|Qty'), F('weight', 'Gewicht|Weight'), T('note', 'Notiz|Notes', { w: 3 })] },
    { tab: 1, cols: 5, fields: [F('cp', 'KM|CP'), F('sp', 'SM|SP'), F('ep', 'EM|EP'), F('gp', 'GM|GP'), F('pp_coin', 'PM|PP')] },
    { tab: 2, cols: 3, fields: [{ k: 'spell_ab', l: 'Zauberattribut|Spell ability', t: 'select', opts: [['', '–'], ...ab5.map(([k, l]) => [k + '_mod', l])] }, { k: 'spell_dc', l: 'Zauber-SG|Spell save DC', t: 'calc', c: '8+@{pb}+@{@{spell_ab}}' }, { k: 'spell_atk', l: 'Zauberangriff|Spell attack', t: 'calc', c: '@{pb}+@{@{spell_ab}}', sign: 1, roll: '/r {d20}+@{spell_atk} # Zauberangriff|Spell attack' }] },
    { tab: 2, title: 'Zauberplätze|Spell slots', cols: 5, fields: Array.from({ length: 9 }, (_, i) => ({ k: 'slot' + (i + 1), l: `Grad ${i + 1}|Level ${i + 1}`, t: 'res', max: `slot${i + 1}_max` })) },
    { tab: 2, title: 'Zauber|Spells', list: 'spells', cols: [F('lvl', 'Grad|Lvl'), T('name', 'Zauber|Spell', { w: 2 }), T('time', 'Zeit, Reichweite|Time, range', { w: 2 }), T('dmg', 'Wurf|Roll', { ph: '8d6[Feuer]' }), T('desc', 'Wirkung|Effect', { w: 4 })], roll: '&{card} {{name=@{row.name}}} {{Zeit, Reichweite|Time, range=@{row.time}}} {{Wurf|Roll=[[@{row.dmg}]]}} {{desc=@{row.desc}}}' },
    { tab: 3, cols: 2, fields: [A('traits', 'Persönlichkeit|Personality'), A('ideals', 'Ideale|Ideals'), A('bonds', 'Bindungen|Bonds'), A('flaws', 'Makel|Flaws')] },
  ],
}

/* ------------------------------------------------------- Call of Cthulhu 7 */
const cocA = [['str', 'Stärke|Strength'], ['con', 'Konstitution|Constitution'], ['siz', 'Größe|Size'], ['dex', 'Geschick|Dexterity'], ['app', 'Erscheinung|Appearance'], ['int', 'Intelligenz|Intelligence'], ['pow', 'Mana|Power'], ['edu', 'Bildung|Education']]
const cocS = [
  ['anthro', 1, 'Anthropologie|Anthropology'], ['archaeo', 1, 'Archäologie|Archaeology'], ['drive', 20, 'Autofahren|Drive Auto'], ['library', 20, 'Bibliotheksnutzung|Library Use'], ['accounting', 5, 'Buchführung|Accounting'],
  ['charm', 15, 'Charme|Charm'], ['mythos', 0, 'Cthulhu-Mythos|Cthulhu Mythos'], ['intimidate', 15, 'Einschüchtern|Intimidate'], ['elec', 10, 'Elektrische Reparaturen|Electrical Repair'], ['firstaid', 30, 'Erste Hilfe|First Aid'],
  ['credit', 0, 'Finanzkraft|Credit Rating'], ['sleight', 10, 'Fingerfertigkeit|Sleight of Hand'], ['handgun', 20, 'Fernkampf (Faustfeuerwaffe)|Firearms (Handgun)'], ['rifle', 25, 'Fernkampf (Gewehr/Flinte)|Firearms (Rifle/Shotgun)'], ['history', 5, 'Geschichte|History'],
  ['listen', 20, 'Horchen|Listen'], ['art', 5, 'Handwerk/Kunst|Art/Craft'], ['climb', 20, 'Klettern|Climb'], ['mech', 10, 'Mechanische Reparaturen|Mechanical Repair'], ['medicine', 1, 'Medizin|Medicine'],
  ['brawl', 25, 'Nahkampf (Handgemenge)|Fighting (Brawl)'], ['natural', 10, 'Naturkunde|Natural World'], ['science', 1, 'Naturwissenschaft|Science'], ['navigate', 10, 'Orientierung|Navigate'], ['occult', 5, 'Okkultismus|Occult'],
  ['psychoan', 1, 'Psychoanalyse|Psychoanalysis'], ['psych', 10, 'Psychologie|Psychology'], ['law', 5, 'Rechtswesen|Law'], ['ride', 5, 'Reiten|Ride'], ['locksmith', 1, 'Schließtechnik|Locksmith'],
  ['heavy', 1, 'Schweres Gerät|Operate Heavy Machinery'], ['swim', 20, 'Schwimmen|Swim'], ['jump', 20, 'Springen|Jump'], ['track', 10, 'Spurensuche|Track'], ['persuade', 10, 'Überzeugen|Persuade'],
  ['fasttalk', 5, 'Überreden|Fast Talk'], ['disguise', 5, 'Verkleiden|Disguise'], ['stealth', 20, 'Verborgen bleiben|Stealth'], ['spot', 25, 'Verborgenes erkennen|Spot Hidden'], ['appraise', 5, 'Werte schätzen|Appraise'], ['throw', 20, 'Werfen|Throw'],
]
const cocRoll = (k, l) => `/coc @{${k}} {bonus} # ${l}`
const coc7 = {
  id: 'coc7', name: 'Call of Cthulhu 7', mode: 'bonus', init: '@{dex}', initLabel: 'GE|DEX',
  bars: [['hp', 'hp_max', 'TP|HP'], ['san', 'san_max', 'STA|SAN'], ['mp', 'mp_max', 'MP|MP']],
  tabs: ['Werte|Stats', 'Fertigkeiten|Skills', 'Kampf und Besitz|Combat and gear', 'Hintergrund|Background'],
  sections: [
    { tab: 0, cols: 4, fields: [T('occupation', 'Beruf|Occupation'), F('age', 'Alter|Age'), T('residence', 'Wohnort|Residence'), T('birthplace', 'Geburtsort|Birthplace')] },
    { tab: 0, title: 'Attribute|Characteristics', style: 'stats', cols: 4, fields: cocA.map(([k, l]) => ({ k, l, t: 'stat', def: 50, half: 1, roll: cocRoll(k, l) })) },
    { tab: 0, title: 'Zustand|Condition', cols: 4, fields: [{ k: 'hp', l: 'Trefferpunkte|Hit points', t: 'res', max: 'hp_max', maxc: 'floor((@{con}+@{siz})/10)' }, { k: 'san', l: 'Stabilität|Sanity', t: 'res', max: 'san_max', maxc: '99-@{sk_mythos}', roll: '/coc @{san} {bonus} # Stabilitätswurf|Sanity roll' }, { k: 'mp', l: 'Magiepunkte|Magic points', t: 'res', max: 'mp_max', maxc: 'floor(@{pow}/5)' }, F('luck', 'Glück|Luck', { roll: '/coc @{luck} {bonus} # Glückswurf|Luck roll' }),
      { k: 'mov', l: 'Bewegung|Move', t: 'calc', c: '8+if(gt(min(@{str},@{dex}),@{siz}),1,0)-if(gt(@{siz},max(@{str},@{dex})),1,0)' }, { k: 'dodge', l: 'Ausweichen|Dodge', t: 'num', cdef: 'floor(@{dex}/2)', roll: cocRoll('dodge', 'Ausweichen|Dodge') }, { k: 'db', l: 'Schadensbonus|Damage bonus', t: 'text', ph: '0 / 1d4 / 1d6' }, F('build', 'Statur|Build'),
      { k: 'major', l: 'Schwere Wunde|Major wound', t: 'check' }, { k: 'uncon', l: 'Bewusstlos|Unconscious', t: 'check' }, { k: 'tinsane', l: 'Temporär wahnsinnig|Temporarily insane', t: 'check' }, { k: 'iinsane', l: 'Unbestimmt wahnsinnig|Indefinitely insane', t: 'check' }] },
    { tab: 1, title: 'Fertigkeiten|Skills', cols: 3, fields: cocS.map(([k, b, l]) => ({ k: 'sk_' + k, l, t: 'skill', steps: 1, edit: 1, def: b, stepHint: 'Steigerung vorgemerkt|Marked for improvement', roll: cocRoll('sk_' + k, l) })) },
    { tab: 1, title: 'Weitere Fertigkeiten|More skills', list: 'skills', cols: [T('name', 'Fertigkeit|Skill', { w: 4 }), F('v', 'Wert|Value')], roll: '/coc @{row.v} {bonus} # @{row.name}' },
    { tab: 2, title: 'Waffen|Weapons', list: 'attacks', cols: [T('name', 'Waffe|Weapon', { w: 3 }), T('skill', 'Fertigkeitswert|Skill value', { ph: '@{sk_handgun}', w: 2 }), T('dmg', 'Schaden|Damage', { ph: '1d10', w: 2 }), T('range', 'Reichweite|Range'), T('ammo', 'Munition|Ammo')], roll: '/coc @{row.skill} {bonus} # @{row.name}\n/r @{row.dmg} # @{row.name} – Schaden|Damage' },
    { tab: 2, title: 'Besitz|Gear', list: 'gear', cols: [T('name', 'Gegenstand|Item', { w: 3 }), T('note', 'Notiz|Notes', { w: 4 })] },
    { tab: 2, cols: 3, fields: [T('spend', 'Ausgabeniveau|Spending level'), T('cash', 'Bargeld|Cash'), T('assets', 'Vermögen|Assets')] },
    { tab: 3, cols: 2, fields: [A('desc', 'Beschreibung|Description'), A('ideology', 'Glaube und Ideale|Ideology and beliefs'), A('people', 'Wichtige Personen|Significant people'), A('places', 'Bedeutsame Orte|Meaningful locations'), A('possessions', 'Geliebte Besitztümer|Treasured possessions'), A('traits', 'Eigenschaften|Traits'), A('scars', 'Verletzungen und Narben|Injuries and scars'), A('phobias', 'Phobien und Manien|Phobias and manias'), A('tomes', 'Folianten, Zauber, Artefakte|Tomes, spells, artifacts'), A('encounters', 'Begegnungen mit dem Übernatürlichen|Strange encounters')] },
  ],
}

/* ------------------------------------------------------------ Delta Green */
const dgA = [['str', 'Stärke|Strength'], ['con', 'Konstitution|Constitution'], ['dex', 'Geschick|Dexterity'], ['int', 'Intelligenz|Intelligence'], ['pow', 'Willenskraft|Power'], ['cha', 'Charisma|Charisma']]
const dgS = [
  ['accounting', 10, 'Buchhaltung|Accounting'], ['alertness', 20, 'Aufmerksamkeit|Alertness'], ['anthro', 0, 'Anthropologie|Anthropology'], ['archeo', 0, 'Archäologie|Archeology'], ['art', 0, 'Kunst|Art'], ['artillery', 0, 'Artillerie|Artillery'],
  ['athletics', 30, 'Athletik|Athletics'], ['bureau', 10, 'Bürokratie|Bureaucracy'], ['cs', 0, 'Informatik|Computer Science'], ['craft', 0, 'Handwerk|Craft'], ['crim', 10, 'Kriminologie|Criminology'], ['demo', 0, 'Sprengstoffe|Demolitions'],
  ['disguise', 10, 'Verkleiden|Disguise'], ['dodge', 30, 'Ausweichen|Dodge'], ['drive', 20, 'Fahren|Drive'], ['firearms', 20, 'Schusswaffen|Firearms'], ['firstaid', 10, 'Erste Hilfe|First Aid'], ['forensics', 0, 'Forensik|Forensics'],
  ['heavymach', 10, 'Schwere Maschinen|Heavy Machinery'], ['heavyw', 0, 'Schwere Waffen|Heavy Weapons'], ['history', 10, 'Geschichte|History'], ['humint', 10, 'Menschenkenntnis|HUMINT'], ['law', 0, 'Recht|Law'], ['medicine', 0, 'Medizin|Medicine'],
  ['melee', 30, 'Nahkampfwaffen|Melee Weapons'], ['milsci', 0, 'Militärwissenschaft|Military Science'], ['navigate', 10, 'Navigation|Navigate'], ['occult', 10, 'Okkultismus|Occult'], ['persuade', 20, 'Überzeugen|Persuade'], ['pharmacy', 0, 'Pharmazie|Pharmacy'],
  ['pilot', 0, 'Pilot|Pilot'], ['psycho', 10, 'Psychotherapie|Psychotherapy'], ['ride', 10, 'Reiten|Ride'], ['science', 0, 'Wissenschaft|Science'], ['search', 20, 'Suchen|Search'], ['sigint', 0, 'Fernmeldeaufklärung|SIGINT'],
  ['stealth', 10, 'Heimlichkeit|Stealth'], ['surgery', 0, 'Chirurgie|Surgery'], ['survival', 10, 'Überleben|Survival'], ['swim', 20, 'Schwimmen|Swim'], ['unarmed', 40, 'Waffenloser Kampf|Unarmed Combat'], ['unnatural', 0, 'Unnatürliches|Unnatural'],
]
const dgRoll = (e, l) => `/dg ${e} {mod} # ${l}`
const deltagreen = {
  id: 'deltagreen', name: 'Delta Green', mode: 'mod', init: '@{dex}', initLabel: 'GE|DEX',
  bars: [['hp', 'hp_max', 'TP|HP'], ['wp', 'wp_max', 'WP|WP'], ['san', 'san_max', 'STA|SAN']],
  tabs: ['Werte|Stats', 'Fertigkeiten|Skills', 'Ausrüstung|Equipment', 'Akte|File'],
  sections: [
    { tab: 0, cols: 4, fields: [T('profession', 'Beruf (Rang)|Profession (rank)'), T('employer', 'Arbeitgeber|Employer'), T('nationality', 'Nationalität|Nationality'), T('age', 'Alter, Geburtsdatum|Age and DOB')] },
    { tab: 0, title: 'Attribute|Statistics', style: 'stats', cols: 6, fields: dgA.map(([k, l]) => ({ k, l, t: 'stat', def: 10, x5: 1, roll: dgRoll(`(@{${k}}*5)`, l + ' ×5') })) },
    { tab: 0, title: 'Zustand|Derived attributes', cols: 4, fields: [{ k: 'hp', l: 'Trefferpunkte|Hit points', t: 'res', max: 'hp_max', maxc: 'ceil((@{str}+@{con})/2)' }, { k: 'wp', l: 'Willenskraftpunkte|Willpower points', t: 'res', max: 'wp_max', maxc: '@{pow}' }, { k: 'san', l: 'Geistige Stabilität|Sanity points', t: 'res', max: 'san_max', maxc: '99-@{sk_unnatural}', roll: '/dg @{san} {mod} # Stabilitätswurf|SAN test' }, { k: 'bp', l: 'Zerrüttungspunkt|Breaking point', t: 'num', cdef: '@{san}-@{pow}' },
      { k: 'ad_violence', l: 'Angepasst: Gewalt|Adapted to violence', t: 'track', n: 3 }, { k: 'ad_helpless', l: 'Angepasst: Hilflosigkeit|Adapted to helplessness', t: 'track', n: 3 }] },
    { tab: 0, title: 'Bindungen|Bonds', list: 'bonds', cols: [T('name', 'Bindung|Bond', { w: 5 }), F('score', 'Wert|Score')] },
    { tab: 0, cols: 1, fields: [A('motivations', 'Motivationen und Störungen|Motivations and mental disorders')] },
    { tab: 1, title: 'Fertigkeiten|Skills', cols: 3, fields: dgS.map(([k, b, l]) => ({ k: 'sk_' + k, l, t: 'skill', steps: 1, edit: 1, def: b, stepHint: 'Fehlgeschlagen, steigert sich|Failed, will improve', roll: dgRoll(`@{sk_${k}}`, l) })) },
    { tab: 1, title: 'Sprachen und Weiteres|Foreign languages and other skills', list: 'skills', cols: [T('name', 'Fertigkeit|Skill', { w: 4 }), F('v', 'Wert|Value')], roll: '/dg @{row.v} {mod} # @{row.name}' },
    { tab: 2, title: 'Waffen|Weapons', list: 'attacks', cols: [T('name', 'Waffe|Weapon', { w: 3 }), T('skill', 'Wert|Skill', { ph: '@{sk_firearms}', w: 2 }), T('dmg', 'Schaden|Damage', { ph: '1d10', w: 2 }), T('range', 'Reichweite|Range'), T('leth', 'Tödlich %|Lethality'), T('ap', 'PB|AP'), T('ammo', 'Munition|Ammo')], roll: '/dg @{row.skill} {mod} # @{row.name}\n/r @{row.dmg} # @{row.name} – Schaden|Damage' },
    { tab: 2, cols: 1, fields: [A('gear', 'Panzerung und Ausrüstung|Armor and gear', { rows: 8 })] },
    { tab: 3, cols: 2, fields: [A('phys', 'Äußere Beschreibung|Physical description'), A('personal', 'Persönliches|Personal details'), A('home', 'Entwicklungen im Privatleben|Developments at home'), A('training', 'Besondere Ausbildung|Special training')] },
  ],
}

/* ------------------------------------------------------------------ DSA 5 */
const dsaA = [['mu', 'Mut|Courage'], ['kl', 'Klugheit|Sagacity'], ['in', 'Intuition|Intuition'], ['ch', 'Charisma|Charisma'], ['ff', 'Fingerfertigkeit|Dexterity'], ['ge', 'Gewandtheit|Agility'], ['ko', 'Konstitution|Constitution'], ['kk', 'Körperkraft|Strength']]
const dsaT = {
  'Körpertalente|Physical skills': 'Fliegen|Flying:mu/in/ge,Gaukeleien|Performing:mu/ch/ff,Klettern|Climbing:mu/ge/kk,Körperbeherrschung|Body Control:ge/ge/ko,Kraftakt|Feat of Strength:ko/kk/kk,Reiten|Riding:ch/ge/kk,Schwimmen|Swimming:ge/ko/kk,Selbstbeherrschung|Self-Control:mu/mu/ko,Singen|Singing:kl/ch/ko,Sinnesschärfe|Perception:kl/in/in,Tanzen|Dancing:kl/ch/ge,Taschendiebstahl|Pickpocket:mu/ff/ge,Verbergen|Stealth:mu/in/ge,Zechen|Carousing:kl/ko/kk',
  'Gesellschaftstalente|Social skills': 'Bekehren & Überzeugen|Persuasion:mu/kl/ch,Betören|Seduction:mu/ch/ch,Einschüchtern|Intimidation:mu/in/ch,Etikette|Etiquette:kl/in/ch,Gassenwissen|Streetwise:kl/in/ch,Menschenkenntnis|Empathy:kl/in/ch,Überreden|Fast-Talk:mu/in/ch,Verkleiden|Disguise:in/ch/ge,Willenskraft|Willpower:mu/in/ch',
  'Naturtalente|Nature skills': 'Fährtensuchen|Tracking:mu/in/ge,Fesseln|Ropes:kl/ff/kk,Fischen & Angeln|Fishing:ff/ge/ko,Orientierung|Orienting:kl/in/in,Pflanzenkunde|Plant Lore:kl/ff/ko,Tierkunde|Animal Lore:mu/mu/ch,Wildnisleben|Survival:mu/ge/ko',
  'Wissenstalente|Knowledge skills': 'Brett- & Glücksspiel|Gambling:kl/kl/in,Geographie|Geography:kl/kl/in,Geschichtswissen|History:kl/kl/in,Götter & Kulte|Religions:kl/kl/in,Kriegskunst|Warfare:mu/kl/in,Magiekunde|Magical Lore:kl/kl/in,Mechanik|Mechanics:kl/kl/ff,Rechnen|Math:kl/kl/in,Rechtskunde|Law:kl/kl/in,Sagen & Legenden|Myths & Legends:kl/kl/in,Sphärenkunde|Sphere Lore:kl/kl/in,Sternkunde|Astronomy:kl/kl/in',
  'Handwerkstalente|Craft skills': 'Alchimie|Alchemy:mu/kl/ff,Boote & Schiffe|Sailing:ff/ge/kk,Fahrzeuge|Driving:ch/ff/ko,Handel|Commerce:kl/in/ch,Heilkunde Gift|Treat Poison:mu/kl/in,Heilkunde Krankheiten|Treat Disease:mu/in/ko,Heilkunde Seele|Treat Soul:in/ch/ko,Heilkunde Wunden|Treat Wounds:kl/ff/ff,Holzbearbeitung|Woodworking:ff/ge/kk,Lebensmittelbearbeitung|Prepare Food:in/ff/ff,Lederbearbeitung|Leatherworking:ff/ge/ko,Malen & Zeichnen|Artistic Ability:in/ff/ff,Metallbearbeitung|Metalworking:ff/ko/kk,Musizieren|Music:ch/ff/ko,Schlösserknacken|Pick Locks:in/ff/ff,Steinbearbeitung|Earthencraft:ff/ff/kk,Stoffbearbeitung|Clothworking:kl/ff/ff',
}
let dsaN = 0
const dsa5 = {
  id: 'dsa5', name: 'DSA 5', mode: 'mod', init: '@{ini}+1d6',
  bars: [['lep', 'lep_max', 'LeP|LP'], ['asp', 'asp_max', 'AsP|AE'], ['schip', '', 'SchiP|Fate']],
  tabs: ['Werte|Stats', 'Talente|Skills', 'Kampf|Combat', 'Zauber und Liturgien|Spells and chants', 'Hintergrund|Background'],
  sections: [
    { tab: 0, cols: 4, fields: [T('spezies', 'Spezies|Species'), T('kultur', 'Kultur|Culture'), T('profession', 'Profession|Profession'), T('grad', 'Erfahrungsgrad|Experience level'), F('ap_ges', 'AP gesamt|AP total'), F('ap_frei', 'AP verfügbar|AP available')] },
    { tab: 0, title: 'Eigenschaften|Attributes', style: 'stats', cols: 8, fields: dsaA.map(([k, l]) => ({ k, l, t: 'stat', def: 8, roll: `/r 1d20 # ${l.split('|').map(x => `${x} ≤ @{${k}}`).join('|')}` })) },
    { tab: 0, title: 'Energien|Energies', cols: 4, fields: [{ k: 'lep', l: 'Lebensenergie|Life points', t: 'res', max: 'lep_max' }, { k: 'asp', l: 'Astralenergie|Arcane energy', t: 'res', max: 'asp_max' }, { k: 'kap', l: 'Karmaenergie|Karma points', t: 'res', max: 'kap_max' }, F('schip', 'Schicksalspunkte|Fate points', { def: 3 }), F('sk', 'Seelenkraft|Spirit'), F('zk', 'Zähigkeit|Toughness'), F('aw', 'Ausweichen|Dodge', { cdef: 'round(@{ge}/2)', roll: '/r 1d20 # Ausweichen ≤ @{aw}|Dodge ≤ @{aw}' }), F('ini', 'Initiative|Initiative', { cdef: 'round((@{mu}+@{ge})/2)', roll: '/init' }), F('gs', 'Geschwindigkeit|Movement', { def: 8 }), { k: 'schmerz', l: 'Schmerz|Pain', t: 'track', n: 4 }] },
    ...Object.entries(dsaT).map(([title, s]) => ({ tab: 1, title, cols: 3, fields: s.split(',').map(x => { const [l, p] = x.split(':'); const [a, b, c] = p.split('/'); const k = 'ta' + dsaN++; return { k, l, t: 'skill', edit: 1, def: 0, hint: p.toUpperCase(), roll: `/dsa @{${a}}/@{${b}}/@{${c}} @{${k}} {mod} # ${l}` } }) })),
    { tab: 2, title: 'Waffen|Weapons', list: 'attacks', cols: [T('name', 'Waffe|Weapon', { w: 3 }), F('at', 'AT/FK|AT/RC'), F('pa', 'PA|PA'), T('dmg', 'TP|DP', { ph: '1d6+4' }), T('note', 'Notiz|Notes', { w: 2 })], roll: '&{card} {{name=@{row.name}}} {{Attacke (≤ @{row.at})=[[1d20cs1cf20]]}} {{Parade (≤ @{row.pa})=[[1d20cs1cf20]]}} {{Trefferpunkte=[[@{row.dmg}]]}}' },
    { tab: 2, cols: 3, fields: [T('armor', 'Rüstung|Armor'), F('rs', 'RS|PRO'), F('be', 'BE|ENC')] },
    { tab: 2, title: 'Ausrüstung|Equipment', list: 'gear', cols: [T('name', 'Gegenstand|Item', { w: 4 }), F('qty', 'Anzahl|Qty'), T('note', 'Notiz|Notes', { w: 3 })] },
    { tab: 3, title: 'Zauber und Liturgien|Spells and chants', list: 'spells', cols: [T('name', 'Name|Name', { w: 3 }), T('probe', 'Probe|Check', { ph: '@{mu}/@{kl}/@{ch}', w: 3 }), F('fw', 'FW|SR'), T('cost', 'Kosten|Cost'), T('desc', 'Wirkung|Effect', { w: 4 })], roll: '/dsa @{row.probe} @{row.fw} {mod} # @{row.name}' },
    { tab: 4, cols: 2, fields: [A('vorteile', 'Vor- und Nachteile|Advantages and disadvantages'), A('sf', 'Sonderfertigkeiten|Special abilities'), A('aussehen', 'Aussehen|Appearance'), A('geschichte', 'Vorgeschichte|History')] },
  ],
}

/* ----------------------------------------------------------- Blade Runner */
const brDie = [[6, 'D (W6)|D (d6)'], [8, 'C (W8)|C (d8)'], [10, 'B (W10)|B (d10)'], [12, 'A (W12)|A (d12)']]
const brA = [['str', 'Stärke|Strength'], ['agi', 'Geschick|Agility'], ['int', 'Intelligenz|Intelligence'], ['emp', 'Empathie|Empathy']]
const brS = [
  ['force', 'str', 'Kraftakt|Force'], ['closecombat', 'str', 'Nahkampf|Hand-to-Hand Combat'], ['stamina', 'str', 'Ausdauer|Stamina'],
  ['firearms', 'agi', 'Schusswaffen|Firearms'], ['mobility', 'agi', 'Beweglichkeit|Mobility'], ['stealth', 'agi', 'Heimlichkeit|Stealth'],
  ['medicalaid', 'int', 'Erste Hilfe|Medical Aid'], ['observation', 'int', 'Beobachten|Observation'], ['tech', 'int', 'Technik|Tech'],
  ['connections', 'emp', 'Kontakte|Connections'], ['insight', 'emp', 'Menschenkenntnis|Insight'], ['manipulation', 'emp', 'Manipulation|Manipulation'],
]
const bladerunner = {
  id: 'bladerunner', name: 'Blade Runner', mode: 'adv', init: '1d10',
  bars: [['hp', 'hp_max', 'GES|HLT'], ['resolve', 'resolve_max', 'WIL|RES']],
  tabs: ['Werte|Stats', 'Kampf und Besitz|Combat and gear', 'Akte|File'],
  sections: [
    { tab: 0, cols: 4, fields: [T('archetype', 'Archetyp|Archetype'), T('years', 'Dienstjahre|Years on the force'), { k: 'replicant', l: 'Replikant|Replicant', t: 'check' }, T('specialties', 'Spezialisierungen|Specialties')] },
    { tab: 0, title: 'Attribute|Attributes', style: 'stats', cols: 4, fields: brA.map(([k, l]) => ({ k, l, t: 'stat', def: 8, opts: brDie, roll: `/blade @{${k}} {mod} # ${l}` })) },
    { tab: 0, title: 'Zustand|Condition', cols: 4, fields: [{ k: 'hp', l: 'Gesundheit|Health', t: 'res', max: 'hp_max', maxc: 'ceil((@{str}+@{agi})/4)+2*@{replicant}' }, { k: 'resolve', l: 'Willenskraft|Resolve', t: 'res', max: 'resolve_max', maxc: 'max(1,ceil((@{int}+@{emp})/4)-2*@{replicant})' }, F('promotion', 'Beförderungspunkte|Promotion points'), F('humanity', 'Menschlichkeitspunkte|Humanity points')] },
    { tab: 0, title: 'Fertigkeiten|Skills', cols: 3, fields: [...brS.map(([k, a, l]) => ({ k: 'sk_' + k, l, t: 'skill', edit: 1, def: 6, opts: brDie, roll: `/blade @{${a}} @{sk_${k}} {mod} # ${l}` })), { k: 'sk_driving', l: 'Fahren & Fliegen|Driving', t: 'skill', edit: 1, def: 6, opts: brDie, roll: '/blade @{vehicle} @{sk_driving} {mod} # Fahren & Fliegen|Driving' }] },
    { tab: 0, cols: 2, fields: [{ k: 'vehicle', l: 'Manövrierfähigkeit des Fahrzeugs|Vehicle maneuverability', t: 'select', def: 8, opts: brDie }] },
    { tab: 1, title: 'Waffen|Weapons', list: 'attacks', cols: [T('name', 'Waffe|Weapon', { w: 3 }), T('pool', 'Würfel|Dice', { ph: '@{agi} @{sk_firearms}', w: 3 }), T('dmg', 'Schaden|Damage'), T('crit', 'Krit-Würfel|Crit die', { ph: 'W10' }), T('range', 'Reichweite|Range'), T('note', 'Notiz|Notes', { w: 2 })], roll: '/blade @{row.pool} {mod} # @{row.name}' },
    { tab: 1, cols: 3, fields: [T('armor', 'Panzerung|Armor'), { k: 'armor_die', l: 'Rüstungswürfel|Armor die', t: 'select', opts: [['', '–'], ...brDie], roll: '/blade @{armor_die} @{armor_die} # Panzerung|Armor' }, F('chinyen', 'Chinyen-Punkte|Chinyen points')] },
    { tab: 1, title: 'Kritische Verletzungen|Critical injuries', list: 'crits', cols: [T('name', 'Verletzung|Injury', { w: 3 }), T('note', 'Folge, Heilung|Effect, healing', { w: 4 })] },
    { tab: 1, title: 'Ausrüstung|Gear', list: 'gear', cols: [T('name', 'Gegenstand|Item', { w: 3 }), T('note', 'Notiz|Notes', { w: 4 })] },
    { tab: 2, cols: 2, fields: [A('appearance', 'Aussehen|Appearance'), A('memory', 'Schlüsselerinnerung|Key memory'), A('relation', 'Schlüsselbeziehung|Key relationship'), A('signature', 'Lieblingsstück|Signature item'), A('home', 'Wohnung|Home'), A('notes', 'Notizen|Notes')] },
  ],
}

/* --------------------------------------------------------- Cyberpunk 2020 */
const cpA = [['int', 'Intelligenz|Intelligence'], ['ref', 'Reflexe|Reflexes'], ['tech', 'Technik|Technical Ability'], ['cool', 'Coolness|Cool'], ['attr', 'Attraktivität|Attractiveness'], ['luck', 'Glück|Luck'], ['ma', 'Bewegung|Movement'], ['body', 'Körper|Body'], ['emp', 'Empathie|Empathy']]
const cpS = {
  'Spezialfähigkeiten|Special abilities': 'authority:cool:Autorität|Authority,charisma:cool:Charismatische Führung|Charismatic Leadership,combatsense:int:Kampfgespür|Combat Sense,credibility:cool:Glaubwürdigkeit|Credibility,family:cool:Familie|Family,interface:int:Interface|Interface,juryrig:tech:Improvisieren|Jury Rig,medtech:tech:Medizintechnik|Medical Tech,resources:cool:Ressourcen|Resources,streetdeal:cool:Straßengeschäfte|Streetdeal',
  'Attraktivität und Körper|Attractiveness and Body': 'grooming:attr:Körperpflege|Personal Grooming,wardrobe:attr:Garderobe & Stil|Wardrobe & Style,endurance:body:Ausdauer|Endurance,strength:body:Kraftakt|Strength Feat,swimming:body:Schwimmen|Swimming',
  'Coolness und Empathie|Cool and Empathy': 'interrogation:cool:Verhör|Interrogation,intimidate:cool:Einschüchtern|Intimidate,oratory:cool:Redekunst|Oratory,resisttorture:cool:Folter/Drogen widerstehen|Resist Torture/Drugs,streetwise:cool:Straßenwissen|Streetwise,humanperception:emp:Menschenkenntnis|Human Perception,interview:emp:Befragen|Interview,leadership:emp:Führung|Leadership,seduction:emp:Verführen|Seduction,social:emp:Umgangsformen|Social,persuasion:emp:Überreden & Schwatzen|Persuasion & Fast Talk,perform:emp:Auftreten|Perform',
  'Intelligenz|Intelligence': 'accounting:int:Buchhaltung|Accounting,anthropology:int:Anthropologie|Anthropology,awareness:int:Wahrnehmung|Awareness/Notice,biology:int:Biologie|Biology,botany:int:Botanik|Botany,chemistry:int:Chemie|Chemistry,composition:int:Texten & Komponieren|Composition,diagnose:int:Diagnose|Diagnose Illness,education:int:Bildung & Allgemeinwissen|Education & General Knowledge,expert:int:Fachwissen|Expert,gamble:int:Glücksspiel|Gamble,geology:int:Geologie|Geology,hideevade:int:Verstecken/Abhängen|Hide/Evade,history:int:Geschichte|History,language:int:Fremdsprache|Know Language,library:int:Datenbanksuche|Library Search,mathematics:int:Mathematik|Mathematics,physics:int:Physik|Physics,programming:int:Programmieren|Programming,shadow:int:Beschatten/Verfolgen|Shadow/Track,stockmarket:int:Börse|Stock Market,sysknow:int:Netzkenntnis|System Knowledge,teaching:int:Lehren|Teaching,survival:int:Überleben in der Wildnis|Wilderness Survival,zoology:int:Zoologie|Zoology',
  'Reflexe|Reflexes': 'archery:ref:Bogenschießen|Archery,athletics:ref:Athletik|Athletics,brawling:ref:Faustkampf|Brawling,dance:ref:Tanzen|Dance,dodge:ref:Ausweichen & Entkommen|Dodge & Escape,driving:ref:Fahren|Driving,fencing:ref:Fechten|Fencing,handgun:ref:Pistole|Handgun,heavyweapons:ref:Schwere Waffen|Heavy Weapons,martialarts:ref:Kampfsport|Martial Arts,melee:ref:Nahkampfwaffen|Melee,motorcycle:ref:Motorrad|Motorcycle,heavymachinery:ref:Schwere Maschinen|Operate Heavy Machinery,pilotgyro:ref:Pilot (Gyro)|Pilot (Gyro),pilotfixed:ref:Pilot (Flugzeug)|Pilot (Fixed Wing),pilotdirigible:ref:Pilot (Luftschiff)|Pilot (Dirigible),pilotav:ref:Pilot (Schubvektor/AV)|Pilot (Vectored Thrust),rifle:ref:Gewehr|Rifle,stealth:ref:Heimlichkeit|Stealth,smg:ref:Maschinenpistole|Submachinegun',
  'Technik|Technical ability': 'aerotech:tech:Luftfahrttechnik|Aero Tech,avtech:tech:AV-Technik|AV Tech,basictech:tech:Grundlagentechnik|Basic Tech,cryotank:tech:Kryotank bedienen|Cryotank Operation,deckdesign:tech:Cyberdeck-Design|Cyberdeck Design,cybertech:tech:Cybertechnik|CyberTech,demolitions:tech:Sprengstoffe|Demolitions,disguise:tech:Verkleiden|Disguise,electronics:tech:Elektronik|Electronics,elecsecurity:tech:Elektronische Sicherheit|Electronic Security,firstaid:tech:Erste Hilfe|First Aid,forgery:tech:Fälschen|Forgery,gyrotech:tech:Gyro-Technik|Gyro Tech,paint:tech:Malen & Zeichnen|Paint or Draw,photofilm:tech:Foto & Film|Photo & Film,pharma:tech:Pharmazie|Pharmaceuticals,picklock:tech:Schlösser knacken|Pick Lock,pickpocket:tech:Taschendiebstahl|Pick Pocket,instrument:tech:Instrument spielen|Play Instrument,weaponsmith:tech:Waffenschmied|Weaponsmith',
}
// wounds lower the stats: serious REF -2, critical halves and mortal thirds REF, INT and COOL
const cpEff = (k) => (/^(ref|int|cool)$/.test(k) ? `if(gte(@{wound},4),ceil(@{${k}}/3),if(eq(@{wound},3),ceil(@{${k}}/2),${k === 'ref' ? 'if(eq(@{wound},2),max(0,@{ref}-2),@{ref})' : `@{${k}}`}))` : `@{${k}}`)
const cyberpunk = {
  id: 'cyberpunk2020', name: 'Cyberpunk 2020', mode: 'mod', init: '1d10+@{ref_e}+@{sk_combatsense}',
  bars: [['hp', 'hp_max', 'Zustand|Health'], ['luckp', 'luckp_max', 'Glück|Luck'], ['hum', 'hum_max', 'MEN|HUM']],
  tabs: ['Werte|Stats', 'Fertigkeiten|Skills', 'Kampf und Besitz|Combat and gear', 'Lebenslauf|Lifepath'],
  sections: [
    { tab: 0, cols: 4, fields: [T('role', 'Rolle|Role'), T('handle', 'Straßenname|Handle'), F('age', 'Alter|Age'), F('rep', 'Ruf|Reputation')] },
    { tab: 0, title: 'Attribute|Stats', style: 'stats', cols: 5, fields: cpA.map(([k, l]) => ({ k, l, t: 'stat', def: 5, mod: k + '_e', c: cpEff(k), roll: `/cp @{${k}_e} {mod} # ${l}` })) },
    { tab: 0, title: 'Zustand|Condition', cols: 4, fields: [{ k: 'hp', l: 'Schadenskästchen übrig|Damage boxes left', t: 'res', max: 'hp_max', def: 40, maxc: '40' }, { k: 'wound', l: 'Wundstufe (0 bis 10)|Wound level (0 to 10)', t: 'calc', c: 'min(10,max(0,ceil((40-@{hp})/4)))' }, { k: 'stun', l: 'Betäubungswurf höchstens|Stun save at most', t: 'calc', c: '@{body}-max(0,@{wound}-1)', roll: '/r 1d10 # Betäubungswurf ≤ @{stun}|Stun save ≤ @{stun}' }, { k: 'death', l: 'Todeswurf höchstens|Death save at most', t: 'calc', c: '@{body}-max(0,@{wound}-4)', roll: '/r 1d10 # Todeswurf ≤ @{death}|Death save ≤ @{death}' },
      { k: 'luckp', l: 'Glückspunkte|Luck points', t: 'res', max: 'luckp_max', maxc: '@{luck}' }, { k: 'hum', l: 'Menschlichkeit|Humanity', t: 'res', max: 'hum_max', maxc: '@{emp}*10' }, { k: 'btm', l: 'Schadensabzug (BTM)|Body type modifier', t: 'calc', c: 'if(gte(@{body},11),5,if(gte(@{body},10),4,if(gte(@{body},8),3,if(gte(@{body},5),2,if(gte(@{body},3),1,0)))))' }, { k: 'run', l: 'Laufen in m|Run in m', t: 'calc', c: '@{ma}*3' }] },
    ...Object.entries(cpS).map(([title, s]) => ({ tab: 1, title, cols: 3, fields: s.split(',').map(x => { const [k, a, l] = x.split(':'); return { k: 'sk_' + k, l, t: 'skill', edit: 1, def: 0, hint: a.toUpperCase(), roll: `/cp (@{${a}_e}+@{sk_${k}}${k === 'awareness' ? '+@{sk_combatsense}' : ''}) {mod} # ${l}` } }) })),
    { tab: 2, title: 'Panzerung (SP)|Armor (SP)', cols: 6, fields: [F('sp_head', 'Kopf (1)|Head (1)'), F('sp_torso', 'Torso (2–4)|Torso (2–4)'), F('sp_rarm', 'Arm re. (5)|R arm (5)'), F('sp_larm', 'Arm li. (6)|L arm (6)'), F('sp_rleg', 'Bein re. (7–8)|R leg (7–8)'), F('sp_lleg', 'Bein li. (9–10)|L leg (9–10)')] },
    { tab: 2, title: 'Waffen|Weapons', list: 'attacks', cols: [T('name', 'Waffe|Weapon', { w: 3 }), T('skill', 'Wert|Skill', { ph: '@{ref_e}+@{sk_handgun}', w: 3 }), T('wa', 'WA|WA'), T('dmg', 'Schaden|Damage', { ph: '3d6', w: 2 }), T('ammo', 'Munition|Ammo'), T('note', 'Notiz|Notes', { w: 2 })], roll: '/cp (@{row.skill}+0@{row.wa}) {mod} # @{row.name}\n/r @{row.dmg} # @{row.name} – Schaden|Damage\n/r 1d10 # Trefferzone: 1 Kopf, 2–4 Torso, 5/6 Arm, 7–10 Bein|Location: 1 head, 2–4 torso, 5/6 arm, 7–10 leg' },
    { tab: 2, title: 'Cyberware|Cyberware', list: 'cyber', cols: [T('name', 'Implantat|Implant', { w: 3 }), T('hl', 'Menschlichkeitsverlust|Humanity loss', { w: 2 }), T('note', 'Wirkung|Effect', { w: 4 })] },
    { tab: 2, title: 'Ausrüstung|Gear', list: 'gear', cols: [T('name', 'Gegenstand|Item', { w: 3 }), F('qty', 'Anzahl|Qty'), T('note', 'Notiz|Notes', { w: 4 })] },
    { tab: 2, cols: 2, fields: [F('money', 'Eurodollar|Eurobucks'), F('ip', 'Verbesserungspunkte|Improvement points')] },
    { tab: 3, cols: 2, fields: [A('style', 'Stil und Aussehen|Style and looks'), A('familybg', 'Familie|Family background'), A('motives', 'Antrieb|Motivations'), A('events', 'Ereignisse|Life events'), A('friends', 'Freunde und Feinde|Friends and enemies'), A('notes', 'Notizen|Notes')] },
  ],
}

/* ---------------------------------------------------------------- Generic */
const free = {
  id: 'free', name: 'Freier Bogen|Freeform sheet', mode: 'd20', init: '1d20+@{init}',
  bars: [['hp', 'hp_max', 'Leben|Health'], ['res', 'res_max', 'Ressource|Resource'], ['armor', '', 'Rüstung|Armor']],
  tabs: ['Bogen|Sheet'],
  sections: [
    { tab: 0, cols: 4, fields: [T('concept', 'Konzept|Concept'), { k: 'hp', l: 'Leben|Health', t: 'res', max: 'hp_max' }, { k: 'res', l: 'Ressource|Resource', t: 'res', max: 'res_max' }, F('armor', 'Rüstung|Armor'), F('init', 'Initiative|Initiative', { roll: '/init' })] },
    { tab: 0, title: 'Werte|Stats', list: 'stats', cols: [T('name', 'Wert|Stat', { w: 3 }), F('v', 'Wert|Value'), T('roll', 'Wurf|Roll', { ph: '1d20+@{row.v}', w: 3 })], roll: '/r @{row.roll} # @{row.name}' },
    { tab: 0, title: 'Aktionen|Actions', list: 'attacks', cols: [T('name', 'Aktion|Action', { w: 3 }), T('dmg', 'Wurf|Roll', { ph: '2d6+3', w: 3 }), T('note', 'Notiz|Notes', { w: 4 })], roll: '&{card} {{name=@{row.name}}} {{Wurf|Roll=[[@{row.dmg}]]}} {{desc=@{row.note}}}' },
    { tab: 0, title: 'Besitz|Gear', list: 'gear', cols: [T('name', 'Gegenstand|Item', { w: 3 }), F('qty', 'Anzahl|Qty'), T('note', 'Notiz|Notes', { w: 4 })] },
    { tab: 0, cols: 1, fields: [A('notes', 'Notizen|Notes', { rows: 8 })] },
  ],
}

export const SYSTEMS = { free, dnd5e, coc7, deltagreen, dsa5, bladerunner, cyberpunk2020: cyberpunk }
export const systemOf = (id, custom) => custom?.def || SYSTEMS[id] || free

const maps = new WeakMap()
function fieldMap(def) {
  let m = maps.get(def)
  if (!m) {
    m = {}
    for (const s of def.sections || []) for (const f of s.fields || []) {
      m[f.k] = f
      if (f.mod) m[f.mod] = { t: 'calc', c: f.c }
      if (f.t === 'res' && f.max) m[f.max] ||= { cdef: f.maxc, def: '' }
    }
    maps.set(def, m)
  }
  return m
}

/** Value of an attribute including calculated ones. */
export function attr(def, attrs, key, depth = 0) {
  if (depth > 12) return 0
  const f = fieldMap(def)[key], raw = attrs?.[key]
  if (f && (f.t === 'calc' || (f.t === 'skill' && !f.edit))) return calc(subst(f.c, k => attr(def, attrs, k, depth + 1)))
  if (raw !== undefined && raw !== null && raw !== '') return raw
  if (f?.cdef) return calc(subst(f.cdef, k => attr(def, attrs, k, depth + 1)))
  return f?.def ?? (f ? (f.t === 'text' || f.t === 'area' ? '' : 0) : undefined)
}

/** Replace @{key}; inner references first, so @{@{spell_ab}} works. */
export function subst(str, get) {
  let s = String(str)
  for (let i = 0; i < 20; i++) {
    const n = s.replace(/@\{([^@{}]*)\}/g, (_, k) => { const v = get(k.trim()); return v === undefined || v === '' ? '0' : v === true ? '1' : v === false ? '0' : String(v) })
    if (n === s) break
    s = n
  }
  return s
}
