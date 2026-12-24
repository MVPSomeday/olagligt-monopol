// Title deeds and small property chips as HTML.
import { Model, Calc } from '/game.js';
import { BOARD_NAMES, KIND_NAMES, esc, groupName, icon, inkOn, money, squareColor, squareIcon } from '../art.js';

const { sq, groups, RULES } = Model;

const row = (label, value, on) => `<div class="dr${on ? ' on' : ''}"><span>${label}</span><b>${value}</b></div>`;

export function rentRows(id, state) {
  const s = sq[id], pr = state && state.props[id];
  const owner = pr && pr.owner !== null ? pr.owner : null;
  const n = owner === null ? 0 : Calc.countOwned(state, owner, s.kind, s.board);
  if (s.kind === 'street') {
    const l = pr ? pr.lvl : 0, set = owner !== null && Calc.ownsWholeGroup(state, owner, s.group), r = s.rent, live = owner !== null && !pr.mortgaged;
    return [row('Rent', money(r.base), live && !l && !set), row('With the full set', money(r.set), live && !l && set), ...r.houses.map((v, i) => row(`With ${i + 1} house${i ? 's' : ''}`, money(v), live && l === i + 1)), row('With a hotel', money(r.hotel), live && l === 5), row('With a skyscraper', money(r.skyscraper), live && l === 6)].join('')
      + `<div class="dx">House ${money(s.cost.house)} · Hotel ${money(s.cost.hotel)} · Skyscraper ${money(s.cost.skyscraper)}</div>`;
  }
  if (s.kind === 'rail') { const d = owner !== null && Object.keys(state.players[owner].owned).some((x) => sq[x].kind === 'rail' && sq[x].board === s.board && state.props[x].depot); return RULES.rail.rents.map((v, i) => row(`${i + 1}${i === 3 ? ' or more' : ''} on this board`, money(v * (d ? 2 : 1)), Math.min(n, 4) === i + 1)).join('') + `<div class="dx">${d ? 'Rent is doubled by a train depot.' : `A train depot (${money(RULES.rail.depotCost)}) doubles the rent.`}</div>`; }
  if (s.kind === 'utility') return row('1 owned', '4 × dice', n === 1) + row('2 owned', '10 × dice', n === 2) + row('3 owned', '15 × dice', n === 3) + row('Each one more', '+5 ×, up to 50 ×', n > 3);
  if (s.kind === 'cab' || s.kind === 'luxury') { const t = RULES[s.kind]; return Object.entries(t.goPercent).slice(0, 3).map(([k, v]) => row(`${k}${k === '3' && s.kind === 'luxury' ? ' or 4' : ''} owned`, money(t.base) + (v ? ` + ${v}% of GO` : ''), Math.min(n, 3) === Number(k))).join('') + '<div class="dx">Counts the lander\'s GO payout. 60% goes to the owner, 40% to the Free Parking pot.</div>'; }
  if (s.kind === 'transit') return row('Fare per stop', '$50') + row('Full board of 7', '× 2') + row('Two full boards', '× 3') + row('All three', '× 4') + '<div class="dx">Pays when someone rides the train here. No rent for landing.</div>';
  if (s.kind === 'resort') { const up = pr && pr.upgraded; return row('Rent', `${money(up ? 200 : 150)} × (roll + bonus)`, owner !== null) + row('Bonus now', owner === null ? '+1 per resort' : `+${Calc.resortBonus(state, owner)}`) + `<div class="dx">Upgrade ${money(RULES.resort.upgradeCost)}: base $200 and +2 bonus. Resorts are never auctioned.</div>`; }
  return '';
}

const ABOUT = {
  go: 'Land on it or pass it to collect your GO payout.', chance: 'Draw a Chance card.', chest: 'Draw a Community Chest card.', special: 'Draw one of the eleven Special cards.',
  payDay: 'As you pass: $300 on an odd roll, $400 on an even roll.', bonus: '$250 as you pass, $300 if you land here.', birthday: 'Take $250 or a bus ticket.', busTicket: 'Take a bus ticket for later.',
  freeParking: 'Win the whole Free Parking pot.', taxRefund: 'Collect half of the Free Parking pot.', goToJail: 'Go straight to the Jail board. Your turn ends.', auction: 'Pick any unowned property for the Bank to auction.',
  casino: 'Play blackjack or roulette. Two other players may ask to join.', subway: 'Next turn you may travel to any street on boards 1 to 3.', housingMarket: 'Buy houses at half price, on any board.', reverse: 'You move backwards until you reach GO.',
  airport: 'End of the board. Spin and fly to one of the other three boards, and collect a GO payout.', jailEntrance: 'The way in. Nothing happens here.', prisonChance: 'Draw a Prison Chance card.', mugged: 'Pay $150 to another inmate, or to the pot if you are alone.',
};
export function deedHTML(id, state, members, opts = {}) {
  const s = sq[id];
  const c = squareColor(s);
  const pr = state && state.props[id];
  const owner = pr && pr.owner !== null ? members.find((m) => m.pid === pr.owner) : null;
  let body;
  if (Model.isProperty(id)) {
    const set = s.kind === 'street' ? `<div class="dset">${groups[s.group].members.map((m) => { const o = state && state.props[m].owner; const w = o !== null && o !== undefined && members.find((x) => x.pid === o); return `<i class="${m === id ? 'me' : ''}" style="background:${w ? w.color : 'transparent'}" title="${esc(sq[m].name)}"></i>`; }).join('')}<span>${esc(groupName(s.group))} of ${groups[s.group].size}</span></div>` : '';
    body = `<div class="dprice">${money(s.price)}</div>${rentRows(id, state)}${set}
      <div class="downer">${owner ? `<i style="background:${owner.color}"></i>${esc(owner.name)}${pr.mortgaged ? ' · mortgaged' : ''}` : 'Unowned'}<span>Mortgage ${money(Calc.mortgageValue(id))}</span></div>`;
  } else {
    const t = s.kind === 'tax' ? (s.tax.mode === 'flat' ? `Pay ${money(s.tax.amount)} into the Free Parking pot.` : `Pay ${s.tax.percent}% of your GO payout, at least ${money(s.tax.min)}, into the Free Parking pot.`) : ABOUT[s.kind] || '';
    body = `<p class="dabout">${t}</p>`;
  }
  return `<div class="deed${opts.small ? ' small' : ''}"><div class="dhead" style="background:${c};color:${inkOn(c)}"><small>${s.kind === 'street' ? 'Title deed' : KIND_NAMES[s.kind] || ''} · ${BOARD_NAMES[s.board]}</small><strong>${s.kind === 'street' ? '' : icon(squareIcon(s))}${esc(s.name)}</strong></div><div class="dbody">${body}</div></div>`;
}

export function chip(id, state, extra = '') {
  const s = sq[id], pr = state?.props[id];
  const b = pr?.lvl === 6 ? '<em>skyscraper</em>' : pr?.lvl === 5 ? '<em>hotel</em>' : pr?.lvl ? `<em>${pr.lvl} house${pr.lvl > 1 ? 's' : ''}</em>` : pr?.upgraded ? '<em>upgraded</em>' : pr?.depot ? '<em>depot</em>' : '';
  return `<span class="chip${pr?.mortgaged ? ' mort' : ''}" ${extra}><i style="background:${squareColor(s)}"></i>${s.kind === 'street' ? '' : icon(squareIcon(s))}<b>${esc(s.name)}</b>${b}</span>`;
}
