// Live comments: after a landing, the people who got the present (or
// passers-by, for a miss) comment on it in the feed, like a live stream's
// chat. Safe for kids: every line comes from the fixed lists below (nothing is
// generated while playing); sarcasm stays gentle. The mood follows the
// delivery but never changes the score.
import { hash3, mulberry32 } from '../sim/rng';
import type { Home, Scored } from '../sim/presents';

export type { Home };
export interface Comment {
  at: number; // game time it shows up, s
  name: string;
  text: string;
}

const TRICKLE = 3; // seconds over which a landing's comments come in

export const HANDLES: readonly string[] = [
  '@snowflake_77', '@grandma_knits', '@rudolf_fan', '@cocoa_queen', '@sledmaster9', '@gingerbread_jo',
  '@mittens_cat', '@tinsel_tom', '@frosty_paws', '@candycane_kid', '@jingle_jen', '@north_pole_ned',
  '@cookie_crumbs', '@star_gazer_12', '@pudding_pete', '@icicle_ida', '@carol_singer', '@reindeer_rita',
  '@sock_collector', '@hot_cocoa_hal', '@lumi_snow', '@tonttu_tuomas', '@pipari_pia', '@yule_log_lou',
  '@snowball_sam', '@wrapping_wiz', '@nutcracker_ned', '@bauble_bea', '@sleepy_elf', '@mistletoe_max',
];

export const POOLS = {
  delighted: [
    'OMG exactly what I wanted 😍', 'Best. Present. Ever. 🎁✨', 'Santa you legend 🙌',
    'Straight into my stocking! 🧦❤️', 'Is it a puppy?? Please be a puppy 🐶', 'I can hear it jingling 🔔😄',
    'Mom! MOM! Santa came! 🎅', 'Five stars, would receive again ⭐⭐⭐⭐⭐', 'The wrapping alone is a 10/10 🎀',
    'Even the cat is excited 🐱🎉', 'Unwrapping LIVE right now 📦👀', 'Grandpa is doing a happy dance 🕺',
  ],
  sarcastic: [
    'Socks. Again. Wow. 🧦😐', "It's on the ROOF? 🙄 Thanks I guess", 'Who needs a ladder anyway 🪜😑',
    'Oh great, another sweater 🧶🙃', 'Delivery: fast. Aim: questionable 🎯🤔', 'I asked for a pony. This is a box 📦🐴',
    'Love it. Mostly. Kind of. 😬', 'Could have used the door, Santa 🚪😏', 'Batteries not included, right? 🔋🙄',
    'It rattles. That is a bad sign 😅', '10/10 for effort 👏 6/10 for aim',
  ],
  hype: [ // {n}: the streak multiplier
    '×{n} combo!! Santa is cooking 🔥', '×{n} in a row?! The sleigh is ON FIRE 🔥🛷',
    'Chat, he hit ×{n} 😱', '×{n} streak, the reindeer are hyped 🦌🎉',
  ],
  again: [
    'We already got one 😅', 'Two presents? Spoiled rotten 🎁🎁', 'Uh, Santa? Same house 🏠👀',
    'Double delivery! Saving it for next year 📅', 'Is this a refund? 🤔', 'Our chimney is FULL 🧱😂',
    'Sharing with the dog then 🐕🎁', 'Déjà vu 🔁🎅',
  ],
  passerby: [
    'Free present on the sidewalk?? 👀', 'Santa needs glasses 👓', 'Is this... for me? 🥹',
    'A gift for the pigeons 🐦🎁', 'Lost and found has a new item 📦', 'The street says thank you 🛣️🎁',
    'Close! Like, one house away 🏠↔️', 'My dog found a present 🐕✨', 'The snowman got a gift ☃️🎁',
  ],
  // The engine (Day 11): viewers notice it getting cold and remind what boost is for.
  sputter: [
    'OMG Santa is coming down 😱', 'Boost, Santa, BOOST! 🚀', 'The flame went blue, boost to warm it 🔥',
    'Is the engine… coughing? Boost! 🥶', 'Chat, Santa is sinking 📉😬', 'Brrr, boost before it freezes ❄️🚀',
    'Warm it up with a boost! 🔥🛷', 'That engine sounds cold 🥶', 'Hit the boost, Santa! 🚀🎅',
  ],
  stall: [
    'The engine STOPPED 😱', 'Mayday! Boost if you have fuel 🎅📢', 'Santa is gliding down!! 😨',
    'Quick, BOOST it back to life 🔥', 'Boost! BOOST! 🚀🚀', 'Is this the end? Boost, Santa! 😭',
    'The reindeer are worried 🦌😟', 'Boost now or land in the snow ❄️🚀', 'Hold on, Santa! 🙏🛷',
  ],
  empty: [
    'Out of fuel?! Keep delivering for a drop ⛽🎁', 'Three in a row = a fuel drop 👀⛽', 'Catch a fuel canister, Santa! 🪂⛽',
    'No fuel left 😬 streak for a canister!', 'Keep the deliveries flowing, fuel drops! 🎁🔥', 'Fuel tank: empty. Streak time! ⛽🎅',
    'Deliver, deliver, get fuel! 🎁🎁⛽', 'Watch the sky for a fuel canister 🪂👀',
  ],
  snark: [
    'Santa, are you aiming at all? 🎯😂', "It's raining presents 🌧️🎁", 'Carpet bombing the street 🎁🎁🎁',
    'Somebody take the cannon away 🙈', 'Gifts for everyone, on the road 🛣️😅', 'Present storm warning ⚠️🎁',
    'Spray and pray, Santa? 🙏🎁', 'The reindeer are judging you 🦌😑', 'Did a gift just bounce off a bus? 🚌😂',
  ],
  leak: [
    'Is that... fuel on my driveway? ⛽😳', 'Santa is leaking! 🎅💧', 'Smells like rocket fuel out here 👃⛽',
    'Drip, drip, drip from the sky 💧😮', 'A puddle of fuel on my car?! 🚗💧', 'Ouch, that crash sprang a leak 🔧😬',
    'Mind the fuel spill, everyone ⚠️⛽', 'Who ordered a fuel puddle? 🙋💧', 'My snowman smells like fuel now ⛄⛽',
  ],
  // Karjupukki (Day 16): the chat spots the boar sleigh, cheers him being won over, waves him off.
  boss: [
    'Are those... BOARS? 🐗🐗🐗🐗', 'Karjupukki is in town! 🐗🎅', 'Get above him, Santa! ⬆️🎁',
    'Four boars and a sleigh?! 😱🐗', 'Gift him till he smiles 🎁😊', 'Watch out for the coal! ⚫😬',
    'Boss fight, chat!! 🎮🐗', 'Somebody give that man a present 🎁🐗', 'He looks grumpy. Presents fix that 🎁',
  ],
  bossWon: [
    'He SMILED! 😄🐗', 'Karjupukki approves 👍🐗', 'Best present ever, apparently 🎁✨',
    'The boars are dancing 🐗💃', 'That\'s a wrap, Santa! 🎬🎅', 'Santa won him over! 🎅🤝🐗',
    'Even the coal guy is happy now ⚫😊', 'GG, Santa! 🎮🏆',
  ],
  bossLost: [
    'He flew off grumbling 🐗💨', 'Maybe next year, Karjupukki 🎁😅', 'Bye bye, boars 👋🐗',
    'Not enough presents for him 🙈', 'He took his coal with him ⚫💨', 'The boars were too fast 🐗💨',
    'Next time, aim from above! ⬆️🎁', 'He will be back… someday 🐗🌙',
  ],
};

// How many residents comment, by home size: [fewest, most] and where in its
// kind's size range this home is (0 = smallest, 1 = biggest).
function sizeOf(home: Home): { lo: number; hi: number; t: number } {
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  if (home.kind === 'townhouse') return { lo: 1, hi: 8, t: clamp01(((home.storeys ?? 2) - 2) / 2) };
  if (home.kind === 'apartment') return { lo: 4, hi: 20, t: clamp01((home.height - 15) / 20) };
  return { lo: 1, hi: 4, t: clamp01((home.height - 8) / 6) };
}

// Residents commenting on present `id` landing on `home`: scales with the
// size, give or take one.
export function residents(home: Home, id: number): number {
  const { lo, hi, t } = sizeOf(home);
  const jitter = mulberry32(hash3(id, 0x72657369, 0))() * 2 - 1; // 'resi'
  return Math.min(hi, Math.max(lo, Math.round(lo + (hi - lo) * t + jitter)));
}

export type EngineNews = 'sputter' | 'stall' | 'empty';

// Two viewers on the engine news, trickling in over TRICKLE seconds. Picked
// by the moment it happened, so the same moment always gets the same lines.
export function engineComments(news: EngineNews, now: number): Comment[] {
  const rand = mulberry32(hash3(Math.round(now * 60), 0x656e6769, 0)); // 'engi'
  const lines = [...POOLS[news]];
  const names = [...HANDLES];
  const take = <T>(from: T[]) => from.splice(Math.floor(rand() * from.length), 1)[0]!;
  return [0, 1].map((i) => ({ at: now + (TRICKLE * (i + 1 - rand())) / 2, name: take(names), text: take(lines) }));
}

// A crash leaks fuel: 1–2 people on the street notice, trickling in over
// TRICKLE seconds. Picked by the moment of the crash, like engineComments.
export function leakComments(now: number): Comment[] {
  const rand = mulberry32(hash3(Math.round(now * 60), 0x6c65616b, 0)); // 'leak'
  const lines = [...POOLS.leak];
  const names = [...HANDLES];
  const take = <T>(from: T[]) => from.splice(Math.floor(rand() * from.length), 1)[0]!;
  const count = 1 + Math.floor(rand() * 2);
  return Array.from({ length: count }, (_, i) => ({ at: now + (TRICKLE * (i + 1 - rand())) / count, name: take(names), text: take(lines) }));
}

// Karjupukki's news in the chat (Day 16): two viewers when he's coming, two
// when he's won over, one when he flew off; trickling in like engineComments.
export type BossChat = 'coming' | 'won' | 'lost';
const BOSS_POOLS: Record<BossChat, readonly string[]> = { coming: POOLS.boss, won: POOLS.bossWon, lost: POOLS.bossLost };
export function bossComments(news: BossChat, now: number): Comment[] {
  const rand = mulberry32(hash3(Math.round(now * 60), 0x686f6721, 0)); // 'hog!'
  const lines = [...BOSS_POOLS[news]];
  const names = [...HANDLES];
  const take = <T>(from: T[]) => from.splice(Math.floor(rand() * from.length), 1)[0]!;
  const count = news === 'lost' ? 1 : 2;
  return Array.from({ length: count }, (_, i) => ({ at: now + (TRICKLE * (i + 1 - rand())) / count, name: take(names), text: take(lines) }));
}

export function commentsFor(s: Scored, now: number): Comment[] {
  const rand = mulberry32(hash3(s.id, 0x636f6d6d, 0)); // 'comm'
  // No line twice in one burst, until its list runs out.
  const left = new Map<readonly string[], string[]>();
  const pick = (pool: readonly string[]) => {
    let rest = left.get(pool);
    if (!rest?.length) left.set(pool, (rest = [...pool]));
    return rest.splice(Math.floor(rand() * rest.length), 1)[0]!;
  };
  const texts: string[] = [];
  if (s.outcome === 'miss') {
    const count = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) texts.push(pick(s.autofire ? POOLS.snark : POOLS.passerby));
  } else if (s.outcome === 'again') {
    const count = 1 + Math.floor(rand() * 2);
    for (let i = 0; i < count; i++) texts.push(pick(POOLS.again));
  } else {
    const happy = s.outcome === 'chimney' ? 0.8 : 0.5;
    const count = s.home ? residents(s.home, s.id) : 1;
    for (let i = 0; i < count; i++) texts.push(pick(rand() < happy ? POOLS.delighted : POOLS.sarcastic));
    if (s.multiplier >= 3) texts[0] = pick(POOLS.hype).replace('{n}', String(s.multiplier));
  }
  // Different people, trickling in over TRICKLE seconds.
  const names = [...HANDLES];
  return texts.map((text, i) => {
    const name = names.splice(Math.floor(rand() * names.length), 1)[0]!;
    return { at: now + (TRICKLE * (i + 1 - rand())) / texts.length, name, text };
  });
}
