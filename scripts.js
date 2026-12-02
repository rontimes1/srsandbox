// Define default settings for playerClass
// NTS: Ctrl+F5 if dynamic localhost
const defaultStats = {
    chickens: 0,
    maxChickens: 250,
    eggsDelivered: 0,
    deflectorPercent: 0,
    siabPercent: 0,
    otherDeflectorPercent: 0,
    timeToBoost: 0,
    boostingTime: 0,
    numTach: 0,
    numQuant: 0,
    boostMult: 1,
    btv: 0,
    contributionRatio: 0,
    btvRatio: 0,
    teamwork: 0,
    te: 0,
    spSwapBTV: 0,      // BTV credited for the assumed SP pre-boost set
    spSwapWindow: 0,   // length of the window that credit covers, seconds
    spCreditDeflectorPercent: 0,   // deflector % credited pre-boost (0 = already equipped)
    spCreditSIABPercent: 0,   // SIAB % credited pre-boost (0 = already equipped)
    chickensNeeded: 0, // chickens at which the lay-rate set is shipping-capped (early swap)
    swapTime: 0        // sim time the IHR set was swapped for the lay-rate set
};
const defaultRates = {
    ihr: 0,
    deliveryRate: 0,
    baseShipRate: 0,
    baseLayRate: 0,
    layRate: 0,
    shipRate: 0,
    ihrLaySet: 0,        // IHR once the IHR set is swapped out (no chalice/monocle/life stones)
    maxDeliveryRate: 0,  // best delivery rate the lay-rate set can reach at full habs
}
const defaultFlags = {
    needsMirror: false,
    isSink: false,
    isCreator: false,
    maxHab: false,
    siabActive: false,
    colleggtibles: false,
    spSwap: false,     // standard permit player assumed to swap out of defl/SIAB at boost
    swapped: false     // lay-rate set equipped (at max habs, or early once shipping-capped)
};
const defaultArtifacts = {
    layRateArtifacts: [null, null, null, null], // 4 arti's
};

class PlayerClass {
    constructor({
        name = "Player",
        tokens = 6,
        stats = {},
        rates = {},
        flags = {},
        artifacts = {}
    } = {}) {
        this.name = name;
        this.tokens = tokens;

        this.stats = { ...defaultStats, ...stats };
        this.rates = { ...defaultRates, ...rates };
        this.flags = { ...defaultFlags, ...flags };
        this.artifacts = { ...defaultArtifacts.layRateArtifacts, ...artifacts };
    }
    updateChickens() {
        const increase = this.rates.ihr * 12 * this.stats.boostMult / 60;

        this.stats.chickens = Math.min(
            this.stats.chickens + increase,
            this.stats.maxChickens
        );
        if (this.stats.chickens === this.stats.maxChickens) {
            this.flags.maxHab = true;
        }
    }
    updateDeliveryRate() {
        this.rates.layRate = this.stats.chickens * 332640 * (1 + this.stats.otherDeflectorPercent / 100);
        this.rates.shipRate = this.rates.baseShipRate;
        this.rates.deliveryRate = Math.min(
            this.rates.layRate,
            this.rates.baseShipRate
        );
    }
    updateEggsDelivered(updateRate) {
        this.stats.eggsDelivered += updateRate * this.rates.deliveryRate / 3600;
    }
    updateEggsDeliveredSIAB(updateRate) {
        this.stats.eggsDelivered += updateRate * this.beforeSwap.rates.deliveryRate / 3600;
    }
    updateBTV(updateRate, newRuns) {
        const { deflectorPercent, siabPercent } = this.stats;
        const btvRate = newRuns ?
            12.5 * Math.min(deflectorPercent, 12) + 0.75 * Math.min(siabPercent, 50)
            : 7.5 * (deflectorPercent + siabPercent / 10);
        this.stats.btv += updateRate * btvRate / 100;
    }

    // ── Lay-rate set / early swap helpers ──────────────────────────────────
    // Rates this player would have with the lay-rate set equipped and `chickens`
    // chickens, given the deflector the rest of the coop currently runs (stats.otherDeflectorPercent).
    calcLaySetRates(chickens) {
        let layRate = chickens * this.rates.baseLayRate;
        let shipRate = this.rates.baseShipRate;
        let slots = 0;
        for (let i = 0; i < 4; i++) {
            const a = this.artifacts[i];
            layRate *= a.layRateMult;
            shipRate *= a.shipRateMult;
            slots += a.slots;
        }
        layRate *= (1 + this.stats.otherDeflectorPercent / 100);
        let numTach, numQuant;
        [layRate, shipRate, numTach, numQuant] = optimizeStones(layRate, shipRate, slots);
        return { layRate, shipRate, deliveryRate: Math.min(layRate, shipRate), numTach, numQuant };
    }

    applyRates({ layRate, shipRate, deliveryRate, numTach, numQuant }) {
        this.rates.layRate = layRate;
        this.rates.shipRate = shipRate;
        this.rates.deliveryRate = deliveryRate;
        this.stats.numTach = numTach;
        this.stats.numQuant = numQuant;
    }

    // Works out how many chickens the lay-rate set actually needs. The best delivery rate
    // is what the set reaches at full habs (stones split optimally). If shipping is the
    // bottleneck there, fewer chickens reach the same rate: put as many stones into
    // tachyon as shipping can spare, then solve lay rate = that delivery rate for chickens.
    // Never exceeds habsize. Must be re-run whenever stats.otherDeflectorPercent changes.
    updateSwapTarget() {
        const EPS = 1e-9;
        const maxChickens = this.stats.maxChickens;
        const maxDelivery = this.calcLaySetRates(maxChickens).deliveryRate;

        let layRatePerChicken = this.rates.baseLayRate;
        let shipRate = this.rates.baseShipRate;
        let slots = 0;
        for (let i = 0; i < 4; i++) {
            const a = this.artifacts[i];
            layRatePerChicken *= a.layRateMult;
            shipRate *= a.shipRateMult;
            slots += a.slots;
        }
        layRatePerChicken *= (1 + this.stats.otherDeflectorPercent / 100);

        // Most tachyons possible while the remaining quants still ship maxDelivery
        let tach = 0;
        for (let t = slots; t >= 0; t--) {
            if (shipRate * Math.pow(1.05, slots - t) >= maxDelivery * (1 - EPS)) { tach = t; break; }
        }

        let needed = Math.ceil(maxDelivery / (layRatePerChicken * Math.pow(1.05, tach)));
        if (!isFinite(needed) || needed >= maxChickens * (1 - EPS)) needed = maxChickens;

        this.stats.chickensNeeded = Math.max(0, needed);
        this.rates.maxDeliveryRate = maxDelivery;
    }

    // Habs full, or on the lay-rate set and already delivering its best possible rate.
    // Settled players stop hatching; the sim reaches steady state once everyone is settled.
    isSettled() {
        if (this.flags.maxHab) return true;
        return this.flags.swapped
            && this.rates.deliveryRate >= this.rates.maxDeliveryRate * (1 - 1e-9);
    }

    // Early swap: don't hatch past the chickens needed (only trims within the crossing tick).
    capAtSwapTarget(prevChickens) {
        const target = this.stats.chickensNeeded;
        if (prevChickens < target && this.stats.chickens > target) {
            this.stats.chickens = target;
            this.flags.maxHab = (target >= this.stats.maxChickens);
        }
    }

    // Swap the IHR set for the lay-rate set.
    swapToLaySet(t_elapsed, duration) {
        this.flags.swapped = true;
        this.stats.swapTime = t_elapsed;
        this.stats.boostingTime = this.stats.timeToBoost > 0 && this.stats.timeToBoost < duration
            ? t_elapsed - this.stats.timeToBoost  // boosted before swapping
            : t_elapsed;
        // IHR set is gone; any further hatching uses the bare IHR
        this.rates.ihr = this.rates.ihrLaySet;
        updateArtis(this);
    }

};


const base62 = {
    charset: '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
        .split(''),
    encode: integer => {
        if (integer === 0) {
            return 0;
        }
        let s = [];
        while (integer > 0) {
            s = [base62.charset[integer % 62], ...s];
            integer = Math.floor(integer / 62);
        }
        return s.join('');
    },
    decode: chars => chars.split('').reverse().reduce((prev, curr, i) =>
        prev + (base62.charset.indexOf(curr) * (62 ** i)), 0)
};

const tableColumns = [
    'Player',
    'TE',
    'elr (q/hr)',
    'sr (q/hr)',
    'Population',
    'Contr. Ratio',
    'Pre-Boost/Time Boosting <span class="info-tip info-tip--down" data-tip="Pre-Boost: Time from coop start until the player\'s first boost step. Underlined times: hover or tap to see each boost step. Time Boosting: Time from boost start until the lay-rate set is swapped in, at full habs or once shipping is capped if early swap is on (or time from coop start if the swap came before boosting).">?</span>',
    'BTV / complTime',
    'Teamwork',
    'CS'
];

// ─── ARTIFACTS ───────────────────────────────────────────────────────────
// Every artifact object carries the full set of stats the simulation reads; most
// artifacts change only one of them. The lists below give each artifact's name, its
// stone slots and that one stat, and artifact() fills in the neutral value for the rest.
//
// Each list is one dropdown, in display order. Share links store each slot's position
// in its list, so moving, inserting or removing an entry changes what existing links load.
const EMPTY_ITEM = 'Empty';

const NEUTRAL_STATS = {
    slots: 0,
    layRateMult: 1,          // lay rate
    shipRateMult: 1,           // shipping rate
    ihrMult: 1,          // internal hatchery rate
    habSpaceMult: 1,        // hab capacity
    deflectorPercent: 0, // coop lay-rate bonus, %
    siabPercent: 0       // ship in a bottle, %
};

function artifact(name, slots, stats = {}) {
    return { name, ...NEUTRAL_STATS, slots, ...stats };
}

// A maker per stat: metronome('T4L Metro', 3, 1.35) is a 3-slot artifact with layRateMult 1.35
const withStat = stat => (name, slots, value) => artifact(name, slots, { [stat]: value });
const metronome = withStat('layRateMult');
const compass = withStat('shipRateMult');
const gusset = withStat('habSpaceMult');
const chalice = withStat('ihrMult');
const monocle = withStat('ihrMult');
const deflector = withStat('deflectorPercent');
const siab = withStat('siabPercent');

// Entries several lists share (each list gets its own objects)
const threeSlot = () => artifact('3 Slot', 3);
const twoSlot = () => artifact('2 Slot', 2);
const empty = () => artifact(EMPTY_ITEM, 0);
// SIABs that fit a boosted-set slot (metronome, compass or gusset)
const boostedSIABs = () => [
    siab('T4L SIAB', 2, 100),
    siab('T4E SIAB', 2, 90),
    siab('T4R SIAB', 1, 80)
];
const deflectors = () => [
    deflector('T4L Defl.', 2, 20),
    deflector('T4E Defl.', 2, 19),
    deflector('T4R Defl.', 1, 17),
    deflector('T4C Defl.', 0, 15),
    deflector('T3R Defl.', 1, 13),
    deflector('T3C Defl.', 0, 12),
    deflector('T2C Defl.', 0, 8),
    deflector('T1C Defl.', 0, 5)
];

const itemsMetronome = [
    metronome('T4L Metro', 3, 1.35),
    metronome('T4E Metro', 2, 1.3),
    metronome('T4R Metro', 1, 1.27),
    metronome('T4C Metro', 0, 1.25),
    metronome('T3E Metro', 2, 1.2),
    threeSlot(),
    metronome('T3R Metro', 1, 1.17),
    metronome('T3C Metro', 0, 1.15),
    metronome('T2R Metro', 1, 1.12),
    metronome('T2C Metro', 0, 1.1),
    metronome('T1C Metro', 0, 1.05),
    ...boostedSIABs(),
    empty()
];

const itemsCompass = [
    compass('T4L Compass', 2, 1.5),
    compass('T4E Compass', 2, 1.4),
    compass('T4R Compass', 1, 1.35),
    compass('T4C Compass', 0, 1.3),
    compass('T3R Compass', 1, 1.22),
    compass('T3C Compass', 0, 1.2),
    compass('T2C Compass', 0, 1.1),
    compass('T1C Compass', 0, 1.05),
    threeSlot(),
    ...boostedSIABs(),
    empty()
];

const itemsGusset = [
    gusset('T4L Gusset', 3, 1.25),
    gusset('T4E Gusset', 2, 1.22),
    gusset('T2E Gusset', 2, 1.12),
    threeSlot(),
    gusset('T4C Gusset', 0, 1.2),
    gusset('T3R Gusset', 1, 1.16),
    gusset('T3C Gusset', 0, 1.15),
    gusset('T2C Gusset', 0, 1.1),
    gusset('T1C Gusset', 0, 1.05),
    ...boostedSIABs(),
    empty()
];

const itemsDeflector = [
    ...deflectors(),
    threeSlot(),
    empty()
];

const itemsChalice = [
    chalice('T4L Chalice', 3, 1.4),
    chalice('T4E Chalice', 2, 1.35),
    chalice('T4C Chalice', 0, 1.3),
    chalice('T3E Chalice', 2, 1.25),
    chalice('T3R Chalice', 1, 1.23),
    chalice('T3C Chalice', 0, 1.2),
    chalice('T2E Chalice', 2, 1.15),
    chalice('T2C Chalice', 0, 1.1),
    chalice('T1C Chalice', 0, 1.05),
    empty()
];

const itemsMonocle = [
    monocle('T4L Monocle', 3, 1.3),
    monocle('T4E Monocle', 2, 1.25),
    monocle('T4C Monocle', 0, 1.2),
    monocle('T3C Monocle', 0, 1.15),
    monocle('T2C Monocle', 0, 1.1),
    monocle('T1C Monocle', 0, 1.05),
    empty()
];

const itemsIHRDeflector = [
    ...deflectors(),
    threeSlot(),
    twoSlot(),
    empty()
];

const itemsIHRSIAB = [
    ...boostedSIABs(),
    siab('T4C SIAB', 0, 70),
    siab('T3R SIAB', 1, 60),
    siab('T3C SIAB', 0, 50),
    threeSlot(),
    twoSlot(),
    empty()
];

const SET_HEADINGS = [
    { name: 'Boosted Arti. Set:' },
    { name: 'IHR Arti. Set:' }
];

// Item list for each dropdown, in row order; positions 0 and 5 are the set headings
const itemLists = [null, itemsDeflector, itemsMetronome, itemsCompass, itemsGusset, null, itemsIHRDeflector, itemsIHRSIAB, itemsMonocle, itemsChalice];

const artiQualArray = [[0, 0, 0, 0, 0, 0, 0, 0],
[3, 0, 0, 0, 3, 1, 1, 0],
[3, 1, 1, 1, 3, 3, 2, 1],
[4, 2, 2, 1, 3, 4, 2, 2]];


const deflectorTierLabels = ["T4L", "T4E", "T4R", "T4C"];

// When compass is swapped for "3 Slot", metronome/gusset are the only slots still
// guaranteed to be legendary; otherwise compass joins them in that group.
function legendaryGroupLabel(threeSlotForCompass) {
    return threeSlotForCompass ? "T4L Metro/Gusset" : "T4L Metro/Compass/Gusset";
}

function buildDeflectorTierScenario(deflectorIndex) {
    const deflectorLabel = deflectorTierLabels[deflectorIndex];
    return {
        name: `All ${deflectorLabel} Defl. + Leggies`,
        apply: (players, threeSlotForDeflector = false, threeSlotForCompass = false) => {
            players.forEach(player => {
                player.artifacts[0] = threeSlotForDeflector ? get3SlotItem(1) : itemLists[1][deflectorIndex];
                player.artifacts[1] = itemLists[2][0];
                player.artifacts[2] = threeSlotForCompass ? get3SlotItem(3) : itemLists[3][0];
                player.artifacts[3] = itemLists[4][0];
            });
            handleArtifactChange(players);
        },
        getName: (threeSlotForDeflector, threeSlotForCompass) => {
            if (!threeSlotForDeflector && !threeSlotForCompass) return `All ${deflectorLabel} Defl. + Leggies`;
            const parts = [threeSlotForDeflector ? "3 Slot replacing Defl." : `${deflectorLabel} Defl.`];
            if (threeSlotForCompass) parts.push("3 Slot replacing Compass");
            parts.push(legendaryGroupLabel(threeSlotForCompass));
            return parts.join(", ");
        }
    };
}

const scenarios = [
    buildDeflectorTierScenario(0),
    buildDeflectorTierScenario(1),
    buildDeflectorTierScenario(2),
    buildDeflectorTierScenario(3),
    {
        name: "Mixed Deflectors",
        apply: (players, threeSlotForDeflector = false, threeSlotForCompass = false) => {
            const numPlayers = players.length;
            const b = Math.floor(numPlayers / 4);
            players.forEach((player, i) => {
                const group =
                    i < b ? 0 :
                        i < 2 * b ? 1 :
                            i < 3 * b ? 2 : 3;

                player.artifacts[1] = itemLists[2][0];
                player.artifacts[2] = threeSlotForCompass ? get3SlotItem(3) : itemLists[3][0];
                player.artifacts[3] = itemLists[4][0];

                player.artifacts[0] = threeSlotForDeflector ? get3SlotItem(1) : itemLists[1][group];
            });
            handleArtifactChange(players);
        },
        getName: (threeSlotForDeflector, threeSlotForCompass) => {
            if (!threeSlotForDeflector && !threeSlotForCompass) return "Mixed Deflectors";
            const parts = [threeSlotForDeflector ? "3 Slot replacing Defl." : "Mixed Defl."];
            if (threeSlotForCompass) parts.push("3 Slot replacing Compass");
            parts.push(legendaryGroupLabel(threeSlotForCompass));
            return parts.join(", ");
        }
    }
];





let currentURLEncodeVer = 'v-5';
let coopNameFromURL = null;
let coopNameFromBot = false;
// ─── PLAYERS LIST ─────────────────────────────────────────────────────────
// One entry per player, in boost order, each with a permanent id. Edits go to this
// list; the page, the simulation and the share link all read from it.
//
// Values are stored exactly as the inputs hold them: name/tokens/te are the raw
// strings ("7.0" stays "7.0" in share links), and items[j - 1] is the
// selected index of slot j's dropdown (-1 when nothing valid is selected).
// Per-player link state lives here too:
//   deflectorLinked   — the two deflector slots are linked
//   siabLinked   — the boosted and IHR SIAB slots are linked
//   siabSlotMemo — which boosted slot (2-4) holds the SIAB, so the link survives that
//                  slot being set to 'Empty' (null when none)
// The page is drawn from this list by render(); it holds nothing the list doesn't.
const state = { players: [] };
let nextPlayerId = 1;

// A new player at position i: named "Player i", 6 tokens, colleggtibles on, with the
// given #TE (Generated Player TE) and dropdown indices for slots 1-8 (the artifact
// quality preset)
function makePlayer(i, { te, items }) {
    return {
        id: nextPlayerId++,
        name: `Player ${i}`, tokens: '6', te: sanitizeInputValue('number', te),
        mirror: false, colleggtibles: true, sink: false, creator: false,
        items: items.map((idx, k) => normalizeIndex(idx, slotList(k + 1).length)),
        // A new row starts with its deflector slots linked. The SIAB link buttons show
        // 🔗 but stay hidden and inactive until a boosted slot holds a SIAB.
        deflectorLinked: true, siabLinked: false, siabSlotMemo: null,
        siabButtonLinked: true, // what the SIAB link buttons show (🔗 / 🔓)
        siabVisibleSlot: null   // boosted slot whose SIAB link button is shown, or null
    };
}

// ── Contract settings ──
// state.settings holds every contract setting, stored as its input holds it: number
// boxes as their raw strings (so share links keep "7.0" as typed), toggles as booleans,
// dropdowns as their selected index. A change to an input is written here before its
// own handler runs; share links are read straight into here. The simulation, the share
// link and the page all read settings from here.
const SETTINGS = [
    { key: 'chickenRunsMaxed', id: 'crtToggle', kind: 'check' },     // Chicken Runs maxed
    { key: 'tokenValueMaxed', id: 'tokenToggle', kind: 'check' },    // Token value maxed
    { key: 'generousGifts', id: 'GGToggle', kind: 'check' },         // Generous Gifts
    { key: 'earlySwap', id: 'earlySwapToggle', kind: 'check' },
    { key: 'newRuns', id: 'cxpToggle', kind: 'check' },              // New Runs (after 12/22/2025)
    { key: 'joinDelay', id: 'crttime', kind: 'number' },             // join delay, seconds
    { key: 'minPerTokenGift', id: 'mpft', kind: 'number' },          // min per token gift per player
    { key: 'duration', id: 'duration', kind: 'number' },
    { key: 'durUnit', id: 'durUnit', kind: 'select' },
    { key: 'targetEggs', id: 'targetEggAmount', kind: 'number' },
    { key: 'eggUnit', id: 'eggUnit', kind: 'select' },
    { key: 'tokenTimer', id: 'tokenTimer', kind: 'number' },
    { key: 'modifierMult', id: 'modifiers', kind: 'number' },
    { key: 'modifierType', id: 'mod-name', kind: 'select' },
    { key: 'btvTarget', id: 'btvTarget', kind: 'number' }
];
const SETTING_BY_KEY = Object.fromEntries(SETTINGS.map(d => [d.key, d]));
const SETTING_BY_ID = Object.fromEntries(SETTINGS.map(d => [d.id, d]));
// Each dropdown's option values, from the page's markup
const SETTING_OPTIONS = Object.fromEntries(SETTINGS.filter(d => d.kind === 'select')
    .map(d => [d.key, Array.from(document.getElementById(d.id).options).map(o => o.value)]));

function readSettingInput(def) {
    const el = document.getElementById(def.id);
    if (def.kind === 'check') return el.checked;
    if (def.kind === 'select') return el.selectedIndex;
    return el.value;
}

// Sets a setting as its input would hold it, then the input
function setSetting(key, value) {
    const def = SETTING_BY_KEY[key];
    const el = document.getElementById(def.id);
    if (def.kind === 'check') {
        state.settings[key] = !!value;
        el.checked = value;
    } else if (def.kind === 'select') {
        state.settings[key] = normalizeIndex(value, SETTING_OPTIONS[key].length);
        el.selectedIndex = value;
    } else {
        state.settings[key] = sanitizeInputValue('number', value);
        el.value = value;
    }
}

// The option value a dropdown setting shows ('' when nothing is selected)
function settingValue(key) {
    const idx = state.settings[key];
    return idx >= 0 ? SETTING_OPTIONS[key][idx] : '';
}

state.settings = Object.fromEntries(SETTINGS.map(d => [d.key, readSettingInput(d)]));

// Capture phase: runs before the input's own change handler (which re-runs the sim)
document.addEventListener('change', e => {
    const def = SETTING_BY_ID[e.target.id];
    if (def) state.settings[def.key] = readSettingInput(def);
}, true);

// Item list behind slot j (1-4 boosted set, 5-8 IHR set)
function slotList(j) {
    return itemLists[j <= 4 ? j : j + 1];
}

// ── Drawing the page ──
// Rows are created once per player id and reused; render() puts them in list order and
// writes every value from the list. Inputs are found inside their row by data-field.
const rowById = new Map();

function playerRow(p) { return rowById.get(state.players[p].id); }

const LINK_BUTTON_CSS = `
        position: absolute;
        top: 2px;
        left: 2px;
        font-size: 9px;
        padding: 0px 3px;
        cursor: pointer;
        border-radius: 3px;
        border: 1px solid rgba(255,255,255,0.2);
        background: rgba(0,0,0,0.35);
        color: var(--amber, #f59e0b);
        width: auto;
        line-height: 1.4;
        z-index: 10;
        pointer-events: all;
    `;

function createPlayerRow(player) {
    const playerDiv = document.createElement('div');
    playerDiv.classList.add('player');
    playerDiv.dataset.playerId = player.id;

    const moveLabel = document.createElement('label');
    moveLabel.innerHTML = 'Move boost order:  ';

    // Row controls carry a data-action; one delegated listener on #playersContainer
    // handles them (see PLAYER ROW EVENTS), so nothing here captures a position.
    const upButton = document.createElement("button");
    upButton.textContent = '\u{02191}';
    upButton.dataset.action = 'up';

    const downButton = document.createElement("button");
    downButton.textContent = '\u{02193}';
    downButton.dataset.action = 'down';

    const quickMoveLabel = document.createElement("label");
    quickMoveLabel.textContent = 'Quick Move To Position: ';
    quickMoveLabel.style.paddingLeft = '5px';
    quickMoveLabel.style.paddingRight = '5px';

    const movePosition = document.createElement("input");
    movePosition.type = "number";
    movePosition.min = 1;
    movePosition.style.width = '62px';
    movePosition.dataset.action = 'quick-move';

    playerDiv.appendChild(moveLabel);
    playerDiv.appendChild(upButton);
    playerDiv.appendChild(downButton);
    playerDiv.appendChild(quickMoveLabel);
    playerDiv.appendChild(movePosition);

    // Each input sits inside its own label, so a label can only ever reach its own
    // row's input.
    const playerInfoDiv = document.createElement('div');
    playerInfoDiv.classList.add('player-info');
    playerInfoDiv.innerHTML = `
            <label>Name: <input type="text" data-field="name" style="width:120px"></label>
            <label>Tokens: <input type="number" data-field="tokens" min="0" max="12" data-enforce="int"></label>
            <label>Mirror?: <input type="checkbox" data-field="mirror"></label>
            <label>Colleggtibles?: <input type="checkbox" data-field="colleggtibles"></label>
            <label>Sink?: <input type="checkbox" data-field="sink"></label>
            <label>Creator?: <input type="checkbox" data-field="creator"></label>
            <label>#TE: <input type="number" data-field="te" min="0" max="999" data-enforce="int"></label>
        `;

    const itemsGrid = document.createElement('div');
    itemsGrid.classList.add('itemsGrid');
    let offset = 0;
    itemLists.forEach((itemList, index) => {
        const itemDiv = document.createElement('div');
        if (index === 0 || index === 5) {
            // Set heading ("Boosted Arti. Set:"), not tied to one input
            itemDiv.innerHTML = `
                    <label>${SET_HEADINGS[offset].name}</label>
                `;
            offset += 1;
        } else {
            const j = index + 1 - offset;
            itemDiv.classList.add('item');
            itemDiv.innerHTML = `
                        <select data-field="item${j}">
                        ${itemList.map(item => `<option value="${item.name}">${item.name}</option>`).join('')}
                        
                    </select>
                `;
            const sel = itemDiv.querySelector('select');
            sel.style.backgroundColor = '#fef941';
            sel.style.color = '#333';
            sel.style.borderRadius = '5px';
            sel.style.width = '130px';
            sel.style.textAlign = 'center';
            sel.style.alignSelf = 'center';

            if (j === 1) {
                // Deflector link button over item1
                const btn = document.createElement('button');
                btn.style.cssText = LINK_BUTTON_CSS;
                btn.dataset.action = 'defl-link';
                itemDiv.style.position = 'relative';
                itemDiv.appendChild(btn);
            } else if (j >= 2 && j <= 4) {
                // SIAB link button over each boosted slot that could hold a SIAB, in a
                // wrapper that render() shows only for the slot holding it
                const btn = document.createElement('button');
                btn.style.cssText = LINK_BUTTON_CSS;
                btn.dataset.action = 'siab-link';
                itemDiv.style.position = 'relative';
                const wrapper = document.createElement('div');
                wrapper.classList.add('siab-link-wrap');
                wrapper.dataset.slot = j;
                wrapper.style.cssText = 'display:none; position:absolute; top:0; left:0; z-index:10;';
                wrapper.appendChild(btn);
                itemDiv.appendChild(wrapper);
            }
        }
        itemsGrid.appendChild(itemDiv);
    });

    playerDiv.appendChild(playerInfoDiv);
    playerDiv.appendChild(itemsGrid);
    return playerDiv;
}

// Writes one player into its row. Only values that differ are written, so an input
// being typed in keeps its caret.
function writeRow(row, player, position, newRuns) {
    const field = name => row.querySelector(`[data-field="${name}"]`);
    for (const name of ['name', 'tokens', 'te']) {
        const el = field(name);
        if (el.value !== player[name]) el.value = player[name];
    }
    for (const name of CHECK_FIELDS) field(name).checked = player[name];
    for (let j = 1; j <= 8; j++) {
        const el = field('item' + j);
        if (el.selectedIndex !== player.items[j - 1]) el.selectedIndex = player.items[j - 1];
        setColor(el);
    }
    const movePosition = row.querySelector('[data-action="quick-move"]');
    if (movePosition.value !== String(position + 1)) movePosition.value = position + 1;

    // Sink? only applies to Old Runs
    const sink = field('sink');
    sink.hidden = newRuns;
    sink.closest('label').hidden = newRuns;

    const deflectorButton = row.querySelector('[data-action="defl-link"]');
    deflectorButton.textContent = player.deflectorLinked ? '🔗' : '🔓';
    deflectorButton.title = player.deflectorLinked ? 'Defl. slots linked — click to unlink' : 'Defl. slots unlinked — click to link';
    deflectorButton.style.color = player.deflectorLinked ? 'var(--amber, #f59e0b)' : 'var(--text-muted, #888)';

    const linked = player.siabButtonLinked;
    row.querySelectorAll('.siab-link-wrap').forEach(wrap => {
        wrap.style.display = +wrap.dataset.slot === player.siabVisibleSlot ? '' : 'none';
        const b = wrap.querySelector('button');
        b.textContent = linked ? '🔗' : '🔓';
        b.title = linked ? 'SIAB slots linked — click to unlink' : 'SIAB slots unlinked — click to link';
        b.style.color = linked ? 'var(--amber, #f59e0b)' : 'var(--text-muted, #888)';
        b.style.background = 'rgba(0,0,0,0.35)';
    });
}

// Makes the page match the list: removes rows of players who are gone, creates rows for
// new players, puts rows in list order, and writes every row's values.
function render() {
    const container = document.getElementById('playersContainer');
    const live = new Set(state.players.map(p => p.id));
    for (const [id, row] of rowById) {
        if (!live.has(id)) { row.remove(); rowById.delete(id); }
    }
    const newRuns = state.settings.newRuns;
    state.players.forEach((player, i) => {
        let row = rowById.get(player.id);
        if (!row) { row = createPlayerRow(player); rowById.set(player.id, row); }
        // Move only rows that are out of place (moving a row would blur a focused input)
        if (container.children[i] !== row) container.insertBefore(row, container.children[i] || null);
        writeRow(row, player, i, newRuns);
    });
    // Players card header: how many players there are, visible while collapsed
    const count = document.getElementById('playersCount');
    if (count) count.textContent = state.players.length ? `(${state.players.length})` : '';
}

// The option value (artifact name) slot j shows: '' when nothing valid is selected
function slotValue(player, j) {
    const idx = player.items[j - 1];
    return idx >= 0 ? slotList(j)[idx].name : '';
}

// What a <select> ends up holding when its selectedIndex is set to v
function normalizeIndex(v, length) {
    let n = Math.trunc(Number(v));
    if (Number.isNaN(n)) n = 0;
    return n >= 0 && n < length ? n : -1;
}

// What an <input> ends up holding when its value is set to v (HTML value sanitization)
function sanitizeInputValue(type, v) {
    const str = String(v);
    if (type === 'number') return /^-?(?:\d+|\d*\.\d+)(?:[eE][-+]?\d+)?$/.test(str) ? str : '';
    return str.replace(/[\r\n]/g, '');
}

const NUMBER_FIELDS = new Set(['tokens', 'te']);
const CHECK_FIELDS = new Set(['mirror', 'colleggtibles', 'sink', 'creator']);

// Sets one of player p's fields, stored as its input would hold it (render() draws it)
function setPlayerField(p, field, value) {
    const player = state.players[p];
    if (!player) return;
    player[field] = CHECK_FIELDS.has(field)
        ? !!value
        : sanitizeInputValue(NUMBER_FIELDS.has(field) ? 'number' : 'text', value);
}

// Sets slot j of player p to dropdown index idx, as the select would hold it
function setSlot(p, j, idx) {
    const player = state.players[p];
    if (player) player.items[j - 1] = normalizeIndex(idx, slotList(j).length);
}
// Function to generate player inputs
// run: false skips the final Run(), for callers that run the sim themselves afterwards
// Sets the coop to the size in the coop-size box (or, with artiArray, the total of the
// Quick Deflector counts) and builds empty results tables for it.
// run: false skips the final Run(), for callers that run the sim themselves afterwards
function generatePlayers(artiArray, { run = true } = {}) {
    const deflectorCounts = artiArray === undefined ? null : parseCounts(artiArray);
    const numPlayers = acceptCoopSize(deflectorCounts);
    if (numPlayers === null) return;

    const wasEmpty = state.players.length === 0;
    // New players get Generated Player TE and the artifact quality preset; render() (in
    // Run) drops and creates the rows
    setCoopSize(numPlayers, {
        te: document.getElementById('numTEDefault').value,
        items: artiQualArray[document.getElementById('artiQual').selectedIndex]
    });
    if (wasEmpty) showSectionHeadings();
    if (deflectorCounts) applyDeflectorCounts(deflectorCounts);

    buildCoopTable();
    buildPlayersTable(numPlayers);
    document.getElementById('numPlayers').value = numPlayers;

    if (run) updateResults(); // draws the rows first
}

// "5 0 1" → [5, 0, 1]
function parseCounts(text) {
    return text.split(/\s+/).filter(n => n !== '').map(Number);
}

// The coop size asked for, or null when it's rejected: the coop stays as it is and the
// coop-size box goes back to its size
function acceptCoopSize(deflectorCounts) {
    const coopSizeBox = document.getElementById('numPlayers');
    const numPlayers = deflectorCounts
        ? deflectorCounts.reduce((acc, curr) => acc + curr, 0)
        : parseInt(coopSizeBox.value, 10);
    if (!(numPlayers >= 1)) {
        coopSizeBox.value = state.players.length;
        return null;
    }
    if (numPlayers > 70) {
        document.getElementById('infoContainer').innerHTML = `<h2>CoopSize too large`;
        coopSizeBox.value = state.players.length;
        return null;
    }
    return numPlayers;
}

// "Results" heading, written when the first players appear (the players themselves
// have their own card header)
function showSectionHeadings() {
    const containerInfo = document.getElementById('infoContainer');
    const containerResults = document.getElementById('resultsContainer');
    document.getElementById('playersContainer').innerHTML = '';
    containerInfo.innerHTML = '';
    containerResults.innerHTML = '';

    const resultsHeading = document.createElement('div');
    resultsHeading.innerHTML = `<h1>Results`;
    containerResults.appendChild(resultsHeading);
}

// Quick Deflector Input: each player's deflector (both sets) from the counts, by position
function applyDeflectorCounts(deflectorCounts) {
    for (let i = 0; i < state.players.length; i++) {
        const n = findDeflectorForPlayer(i, deflectorCounts);
        setSlot(i, 1, n);
        setSlot(i, 5, n);
    }
}

// Empty coop results table: a header and one row of six cells
function buildCoopTable() {
    const tableHeaderCoop = `<tr>
        <th>Production Rate (q/hr)</th>
        <th>Completion Time</th>
        <th>max CS</th>
        <th>mean CS <span class="info-tip info-tip--down" data-tip="Mean excludes Sinks, and players without deflectors in boosted set.">?</span></th>
        <th>Deflector Boost</th>
        <th>Unused Deflector %</th>
    </tr>`;
    document.getElementById('coopTable').innerHTML = tableHeaderCoop + '<tr>' + '<td></td>'.repeat(6) + '</tr>';
}

// Empty players results table: a header and one row per player
function buildPlayersTable(numPlayers) {
    const tableHeader = `<tr>${tableColumns.map(col => `<th>${col}</th>`).join('')}</tr>`;

    const tableRows = [];
    for (let i = 0; i < numPlayers; i++) {
        const cells = tableColumns.map((_, index) => {
            if (index === 0) {
                return `<td id="playerNameTable${i}">Player ${i}</td>`;
            }
            if (index === tableColumns.length - 1) {
                return `<td class="final-points"></td>`; // 👈 important
            }
            return `<td></td>`;
        }).join('');
        tableRows.push(`<tr>${cells}</tr>`);
    }

    document.getElementById('playersTable').innerHTML = tableHeader + tableRows.join('');
}

// "More Info & Assumptions" text (static)
function showAssumptions() {
    let assumptionsHTML;
    const optimizerSummaryText = `
        The optimizer follows:
        • Anchoring the first player and sweeps their token count independently
        • Finds a strong uniform baseline for the remaining players
        • Explores front-loaded token distributions
        • Explores back-loaded token distributions
        • Explores symmetric front-and-back token distributions
        • Uses monotonic pruning to stop exploring once CS decreases
        • Avoids duplicate evaluations by tracking previously tested token vectors
        • Records every evaluated scenario along with its Contract Score
        This approach achieves near-optimal results without brute-force search.
        `;

    assumptionsHTML = '<b><u>Valid for cxp-v0.2.0</u></b>' + "<br />" + 'Current Colleggtibles Assumed (If Checked): +5% Shipping, +5% Shipping, +5% IHR, +5% Layrate, +5% Layrate, +5% Hab Capacity' + "<br />"
        + '<b><u>Assumptions:</u></b> 50x tach. boost assumed prior to boost. coopSize = maxCoopSize. All players present for token farming, '
        + 'all players check in immediately when finished boosting and update artis, and check in right at completion. Offline IHR, and token farming always assumed; shiny deflectors are equipped with life stones during boosting, and quant / tach after boosting '
        + '(these will overshoot CS predictions a bit).  ' + "<br />" + '<b><u>Boosting Assumptions: </u></b>'
        + "<br />" + 'Players boost one at a time, in boost order. Each player boosts in steps as their tokens arrive: '
        + "<br />" + '1 token: at 1 · 2 tokens: at 2 · 3 tokens: at 2, then 3 · 4–7 tokens: 4, then every token · 8–11 tokens: 4, 8, then every token · 12 tokens: 4, then 12. '
        + "<br />" + 'The next player starts once the one before has had all their tokens, or has reached max habs (then their leftover tokens go to the next player). '
        + "<br />" + '<b>Example:</b> 6 tokens = 1040x at 4 tokens, 2060x at 5, 4080x at 6.'
        + "<br />" + 'Boost at each token count (no mirror): 0 or > 12 tokens = 50x tach, '
        + '1 token = (40x tach)(2x beacon), 2 token = 140x tach, ' + "<br />" + '3 token = (130x tach) (2x beacon), 4 token = 1040x tach, '
        + "<br />" + '5 token = (1030x tach) (2x beacon), 6 token = (1020x tach) (4x beacon), ' + "<br />" + '7 token = (1010x tach) (6x beacon), 8 token = (1030x tach) (10x beacon), '
        + "<br />" + '9 token = (1020x tach) (12x beacon), 10 token = (1010x tach) (14x beacon), ' + "<br />" + '11 token = (1000x tach) (16x beacon), 12 token = (1030x tach) (50x beacon) '
        + "<br />" + '<b>Mirror:</b> the first token goes to the mirror, then the steps of one token fewer. Example: Mirror checked &amp; tokens=9 → 1040x at 5 tokens, then (1030x tach) (10x beacon) at 9.'
        + "<br />" + '<b><u>Assumptions with SIAB in Boosted Arti Set:</u></b>'
        + "<br />" + 'SIAB is switched at designated time to a legendary in the same slot. This does assume that if gusset is swapped in, chickens are immediately maxed which will overshoot projections a bit. It also assumes there is only 1 swap time. That is, in old runs, if 1 player is using T4L SIAB and another T4E SIAB, the T4E will want to keep theirs in for longer in a real coop, '
        + 'but the simulation will switch theirs when it is optimal for the T4L player'
        + "<br /><b><u>IHR → Lay-Rate Artifact Swap:</b></u>"
        + "<br />With 'Swap once shipping capped?' off, players keep their IHR set until habs are full. With it on, each player swaps as soon as they have enough chickens for their lay-rate set to match its best shipping rate (stones split optimally, never more than habsize), using the coop deflector in place at that moment. "
        + "After swapping they only keep hatching (at bare IHR, no chalice/monocle/life stones) if a deflector change leaves them lay-rate limited again. The Population column shows how full each early-swapped player's habs are. "
        + "<br /><b><u>Estimate CS Ranges — Deflector Drop (↳ lines):</b></u>"
        + "<br />For the all-legendary and 1 SIAB cases, if the coop's unused deflector % covers at least one whole T4L deflector, the last k players swap their deflector for a 3 Slot (k = whole deflectors unused, stepping down until it helps). The ↳ line shows the result when it beats nobody dropping; its low end is usually a dropper. "
        + "<br /><b><u>Standard Permit (SP ⇄) Artifact Swap:</b></u>"
        + "<br />A player with two or fewer artifacts in both the boosted set and the IHR set is treated as a standard permit player, and is assumed to run deflector/SIAB from coop start until their boost, then swap to the IHR pair selected. "
        + "Pre-boost teamwork is credited for whichever of deflector/SIAB is not already equipped in their IHR set; the best available tier of each is assumed. Anything already equipped there is simulated directly for the whole run and is never credited twice, including a low tier, since a standard permit player has no better copy to swap in. "
        + "Neither artifact has a lay rate or shipping bonus, so only BTV changes — eggs delivered, contribution ratio and completion time are unaffected. Under cxp the BTV formula caps at 12% deflector and 50% SIAB, so tier is irrelevant there; the legacy formula is uncapped and assumes the best of each. "
        + "A credited deflector raises only that player's own BTV — it does not feed the coop-wide lay rate bonus or the deflector-drop figures, since those are computed from equipped artifacts. The chalice or monocle given up during that window is treated as worth nothing, which overstates CS very slightly. "
        + "Equipping a deflector and SIAB in the IHR set models them running past boost instead and disables this credit."
        + "<br /><b><u>Creator</b></u><br /> Creators do not get btv penalized during Join Delay time. Additionally, if Join Delay time is very long, and the creator(s) is at the top of the boost list, they could boost before Join Delay time is complete. If everyone is a creator, no one loses btv during Join Delay, and Join Delay time is ignored."
        + "<br /><b><u>Token Optimization</b></u><br /> It is impossible to search through all possible token values for any moderate coopSize. <br /> " + optimizerSummaryText.trim();
    const assumptionsContainer = document.getElementById('info2Container');
    assumptionsContainer.style.whiteSpace = "pre-wrap";
    assumptionsContainer.innerHTML = assumptionsHTML;
}
showAssumptions();


// Saved Ref CS values, keyed by player name (duplicate names keep a value each, in
// row order). Kept here rather than in the table cells so the reference follows a
// player when rows are reordered, and survives a rename-and-rename-back.
const referenceCS = new Map();

// Rewrites the Ref CS column for whoever occupies each row now. Called at the top of
// every table fill. A player with no saved value gets a blank cell and no +/-.
function syncReferenceCS(players) {
    const rows = document.getElementById('playersTable').querySelectorAll('tr:not(:first-child)');
    const cells = Array.from(rows).map(row => row.querySelector('.reference-col'));
    if (!cells.some(Boolean)) return;

    const usedPerName = new Map();
    cells.forEach((cell, i) => {
        if (!cell) return;
        const name = players[i]?.name ?? '';
        const saved = referenceCS.get(name) ?? [];
        const used = usedPerName.get(name) ?? 0;
        usedPerName.set(name, used + 1);
        cell.textContent = saved[used] !== undefined ? saved[used] : '';
    });
}

// Saved CS for this row, or null when this player has no reference value
function getReferenceValue(referenceCell) {
    if (!referenceCell || referenceCell.textContent.trim() === '') return null;
    const value = parseFloat(referenceCell.textContent);
    return isNaN(value) ? null : value;
}

function removeReferenceCS() {
    referenceCS.clear();
    const table = document.getElementById('playersTable');
    const headerRow = table.querySelector('tr');
    const ths = Array.from(headerRow.children);
    const refIndex = ths.findIndex(th => th.classList.contains('reference-col'));

    if (refIndex === -1) return;

    const rows = table.querySelectorAll('tr:not(:first-child)');
    rows.forEach(row => {
        const csCell = row.querySelector('.final-points');
        if (csCell) {
            csCell.classList.remove('increase', 'decrease');
            if (csCell.innerHTML.includes('<br>')) {
                csCell.innerHTML = csCell.innerHTML.split('<br>')[0];
            }
        }
        const cells = row.children;
        if (cells[refIndex]) cells[refIndex].remove();
    });
    ths[refIndex].remove();
}

function hideScenarioOutput() {
    document.getElementById("scenarioOutputContainer")
        .classList.add("hidden");
}


const button = document.getElementById("saveReference");

button.addEventListener("click", () => {
    const table = document.getElementById('playersTable');
    const headerRow = table.querySelector("tr");

    const params = new URLSearchParams(window.location.search);
    const base64Data = params.get('data');
    let url = `${window.location.origin}${window.location.pathname}?data=${base64Data}`;

    if (coopNameFromURL) {
        const coopEncoded = btoa(encodeURIComponent(coopNameFromURL));
        url += `&c=${coopEncoded}`;
    }

    // Check if header exists
    let th = table.querySelector("th.reference-col");

    if (!th) {
        // Create the header
        th = document.createElement("th");
        th.classList.add("reference-col");
        headerRow.appendChild(th);

        // Add remove button
        const removeBtn = document.createElement('span');
        removeBtn.classList.add('remove-ref');
        removeBtn.textContent = '✖';
        removeBtn.style.cursor = 'pointer';
        removeBtn.style.color = 'maroon';
        removeBtn.style.marginLeft = '5px';
        removeBtn.title = 'Remove Reference Column';
        removeBtn.addEventListener('click', removeReferenceCS);
        th.appendChild(removeBtn);
    }

    // Update header content with new URL (link goes before remove button)
    const removeBtn = th.querySelector(".remove-ref");
    th.innerHTML = `Ref CS <a href="${url}" target="_blank">🔗</a>`;
    if (removeBtn) th.appendChild(removeBtn); // reattach remove button

    const rows = table.querySelectorAll("tr:not(:first-child)");

    referenceCS.clear();

    rows.forEach((row, idx) => {
        const finalPointsCell = row.querySelector(".final-points");
        const finalValue = parseFloat(finalPointsCell.textContent) || 0;

        let refCell = row.querySelector(".reference-col");

        if (!refCell) {
            refCell = document.createElement("td");
            refCell.classList.add("reference-col");
            row.appendChild(refCell);
        }

        // Save current final value against the player it belongs to
        const refName = state.players[idx]?.name ?? `Player ${idx}`;
        if (!referenceCS.has(refName)) referenceCS.set(refName, []);
        referenceCS.get(refName).push(finalValue);
        refCell.textContent = finalValue;

        // Reset (+/-) highlights
        finalPointsCell.classList.remove("increase", "decrease");
        finalPointsCell.textContent = finalValue; // remove (+/-) if any
    });

    // Save coop-level max CS and mean CS as reference values
    const coopTable = document.getElementById('coopTable');
    const coopRows = coopTable.getElementsByTagName('tr');
    if (coopRows.length > 1) {
        const coopCells = coopRows[1].getElementsByTagName('td');
        if (coopCells[2] && coopCells[3]) {
            // Read the raw numeric value (text before any <br> ref line)
            const rawMax = parseFloat(coopCells[2].textContent) || 0;
            const rawMean = parseFloat(coopCells[3].textContent) || 0;
            coopCells[2].dataset.refMax = rawMax;
            coopCells[3].dataset.refMean = rawMean;
            // Clear increase/decrease and rewrite to show ref line
            coopCells[2].classList.remove('increase', 'decrease');
            coopCells[2].textContent = rawMax;
            coopCells[3].classList.remove('increase', 'decrease');
            coopCells[3].textContent = rawMean;
        }
    }

    // Run to clear any other displays if needed
    updateResults();
});
// Remove reference column and reset differences

function findDeflectorForPlayer(n, artiNumbers) {
    let total = 0;
    for (let i = 0; i < artiNumbers.length; i++) {
        total += artiNumbers[i];

        if (n + 1 <= total) {
            return i;
        }
    }
}

// Moves the player at position `from` to position `to`. movePlayer(), sortPlayers() and
// setCoopSize() are the only functions that change the list's order or length.
function movePlayer(from, to) {
    const [player] = state.players.splice(from, 1);
    state.players.splice(to, 0, player);
    render();
    updateResults();
}

// Keeps the first n players and adds new ones made by makePlayer() from `defaults`.
function setCoopSize(n, defaults) {
    state.players.splice(n);
    for (let i = state.players.length; i < n; i++) state.players.push(makePlayer(i, defaults));
}

function movePlayerUp(i) {
    if (i > 0) movePlayer(i, i - 1);
}

function movePlayerDown(i) {
    if (i < state.players.length - 1) movePlayer(i, i + 1);
}

function movePlayerQuick(currentIndex) {
    const box = playerRow(currentIndex).querySelector('[data-action="quick-move"]');
    const numPlayers = state.players.length;
    let desiredIndex = parseInt(box.value);
    // Sanitize inputs
    desiredIndex = (desiredIndex < 0) ? 0 : desiredIndex;
    desiredIndex = (desiredIndex > numPlayers) ? (numPlayers) : desiredIndex;
    const to = Math.min(Math.max(desiredIndex - 1, 0), state.players.length - 1);
    if (Number.isNaN(desiredIndex) || to === currentIndex) {
        render(); // nothing to move; put the position box back
        return;
    }
    movePlayer(currentIndex, to);
}

// Everything the simulation needs besides the players, from the list's settings
function buildSimConfig(state) {
    const st = state.settings;
    return {
        numPlayers: state.players.length,
        joinDelay: parseFloat(st.joinDelay),
        chickenRunsMaxed: st.chickenRunsMaxed,
        tokenValueMaxed: st.tokenValueMaxed,
        timeToTokenGift: parseFloat(st.minPerTokenGift) * 60,
        tokenTimer: Math.max(
            parseFloat(st.tokenTimer) * 60,
            1
        ),
        duration: convertUnits(parseFloat(st.duration), settingValue('durUnit')),
        targetEggs: convertUnits(parseFloat(st.targetEggs), settingValue('eggUnit')),
        btvTarget: parseFloat(st.btvTarget),
        newRuns: st.newRuns,
        giftMultiplier: st.generousGifts ? 2 : 1,
        earlySwap: st.earlySwap,
        engine: simEngine,
        // Boost in stages as tokens arrive. The test harness can turn it off
        // (window.stagedBoostsOverride = false) to compare with the baseline exactly.
        stagedBoosts: window.stagedBoostsOverride !== false
    };
}

// Which simulation engine runs: 'event' (event engine, the default) or 'second' (the
// original one-second loop, kept as a reference). Add ?engine=second to the page
// address to use the loop; not part of share links. The test harness sets
// window.simEngineOverride before the page loads.
// TODO (2026-12-30): remove the ?engine=second page option (the URL check below and the
// "&engine=" kept in updateUrlWithBase64). Keep simEngineOverride for the test harness.
const DEFAULT_SIM_ENGINE = 'event';
let simEngine = (() => {
    const pick = value => (value === 'event' || value === 'second') ? value : null;
    try {
        return pick(window.simEngineOverride)
            || pick(new URLSearchParams(location.search).get('engine'))
            || DEFAULT_SIM_ENGINE;
    } catch (e) { return DEFAULT_SIM_ENGINE; }
})();

// The artifact in slot j of a player, looked up by name in that slot's item list
// (null when the slot holds nothing valid)
function getArtifactFromState(player, slotIndex, itemLists) {
    const value = slotValue(player, slotIndex);
    if (!value) return null;

    return itemLists[slotIndex].find(
        item => item.name === value
    ) ?? null;
}

// ─── STANDARD PERMIT ARTIFACT SWAP ────────────────────────────────────────
// A standard permit player only has two artifact slots, so they run deflector/SIAB up
// to their boost and then swap to their IHR pair (chalice, monocle, ...) for the hab
// fill. The sandbox has one IHR set per player and can't represent that swap directly,
// so instead of adding a third artifact set we credit the pre-boost set after the fact.
//
// This is exact as long as an IHR artifact is worth nothing pre-boost: neither the
// deflector nor the SIAB has an layRateMult/shipRateMult, so they reach CS only through
// updateBTV. Crediting BTV therefore leaves eggs delivered, contribution ratio and
// completion time untouched. Two approximations remain:
//   1. The chalice/monocle given up for that window is not debited.
//   2. A credited deflector raises only this player's own BTV. It does not feed
//      `otherDeflectorPercent` (the coop-wide lay rate bonus) or the deflector-drop figures, since
//      those are computed from equipped artifacts before the sim runs.
//
// Trigger: at most two artifacts in BOTH sets, and at least one of deflector/SIAB not
// already equipped in the IHR set. Whatever IS equipped there is simulated directly for
// the whole run and is never credited again. See getStandardPermitCredit().
// ───────────────────────────────────────────────────────────────────
const SP_MAX_ARTIFACTS = 2;          // standard permit slot limit

// Best available deflector/SIAB, read from the tables so they track any future edits.
// The pre-boost set is assumed to be the player's best of each.
//
// Under New Runs (newRuns) updateBTV caps both terms — min(deflectorPercent, 12) and
// min(siabPercent, 50) — and every deflector from T3C up and every SIAB from T3C up
// already exceeds its cap, so the exact values below don't matter there. They only
// matter on the legacy BTV branch, which is uncapped and scales linearly with both.
const SP_ASSUMED_DEFLECTOR_PERCENT = Math.max(...itemsIHRDeflector.map(a => a.deflectorPercent));
const SP_ASSUMED_SIAB_PERCENT = Math.max(...itemsIHRSIAB.map(a => a.siabPercent));

// Counts artifacts actually equipped (non-Empty) in the boosted set and the IHR set.
function getSlotUsage(player) {
    let boosted = 0, ihr = 0;
    for (let j = 1; j <= 4; j++) {
        const value = slotValue(player, j);
        if (value && value !== EMPTY_ITEM) boosted++;
    }
    for (let j = 5; j <= 8; j++) {
        const value = slotValue(player, j);
        if (value && value !== EMPTY_ITEM) ihr++;
    }
    return { boosted, ihr };
}

// Returns { defl, siab } — the artifact percentages to credit for this player's assumed
// pre-boost set — or null if they aren't a standard permit player, or already have both
// equipped in their IHR set.
function getStandardPermitCredit(player) {
    const { boosted, ihr } = getSlotUsage(player);
    // Both sets have to look like a standard permit loadout.
    if (boosted === 0 || ihr === 0) return null;
    if (boosted > SP_MAX_ARTIFACTS || ihr > SP_MAX_ARTIFACTS) return null;

    // Credit only what is missing. Anything equipped in the IHR set is the same physical
    // artifact the player wore pre-boost, is already simulated for the whole run, and
    // would be double counted if credited here — including a weak one, since a standard
    // permit player has no better copy to swap in.
    const deflectorPercent = getDeflectorPercent(player) > 0 ? 0 : SP_ASSUMED_DEFLECTOR_PERCENT;
    const siabPercent = getSIABPercent(player) > 0 ? 0 : SP_ASSUMED_SIAB_PERCENT;

    // Already running defl/SIAB through the fill — nothing to credit, nothing to flag.
    if (deflectorPercent === 0 && siabPercent === 0) return null;

    return { deflectorPercent, siabPercent };
}

// Adds the assumed pre-boost set's BTV for every flagged player. Must run after the
// simulation has finished accumulating BTV and before getCoopCS() turns it into
// teamwork/CS.
function applyStandardPermitCredit(players, simConfig, coopResult) {
    const { duration, newRuns } = simConfig;
    const endTime = coopResult.completionTime > 0
        ? Math.min(coopResult.completionTime, duration)
        : duration;

    players.forEach(player => {
        player.stats.spSwapBTV = 0;
        player.stats.spSwapWindow = 0;
        if (!player.flags.spSwap) return;

        // The pre-boost set comes off when the player boosts. timeToBoost is left at
        // `duration` for anyone who never boosts — they never swap, so the credit runs
        // to completion instead.
        const window = Math.min(player.stats.timeToBoost, endTime);
        if (!(window > 0)) return;

        // Reuse updateBTV rather than reimplementing it, so the credit always matches
        // whichever BTV formula is active. Both branches are separable in deflector and
        // SIAB, so feeding only the missing percentages yields exactly the missing BTV;
        // anything already equipped is passed as 0 and contributes nothing here.
        const savedSIABPercent = player.stats.siabPercent;
        const savedDeflectorPercent = player.stats.deflectorPercent;
        const savedBtv = player.stats.btv;

        player.stats.deflectorPercent = player.stats.spCreditDeflectorPercent;
        player.stats.siabPercent = player.stats.spCreditSIABPercent;
        player.stats.btv = 0;
        player.updateBTV(window, newRuns);
        const credit = player.stats.btv;

        player.stats.siabPercent = savedSIABPercent;
        player.stats.deflectorPercent = savedDeflectorPercent;
        player.stats.btv = savedBtv + credit;
        player.stats.spSwapBTV = credit;
        player.stats.spSwapWindow = window;
        // getTeamwork() clamps btvRatio at 2, so the teamwork cap still applies normally.
    });
}

// Builds the simulation's players from the list and the contract settings.
function buildPlayersFromState(state, simConfig) {
    const players = [];
    let totalDeflectorPercent = 0;

    for (let i = 0; i < simConfig.numPlayers; i++) {
        const p = state.players[i];
        const deflectorPercent = getDeflectorPercent(p);
        totalDeflectorPercent += deflectorPercent;
        const spCredit = getStandardPermitCredit(p);

        // Artifacts from the list
        const layArtifacts = [];

        // Lay-rate artifacts (slots 0–3)
        for (let n = 0; n < 4; n++) {
            layArtifacts.push(
                getArtifactFromState(p, n + 1, itemLists)
            );
        }


        const player = new PlayerClass({
            name: p.name,
            tokens: parseInt(p.tokens, 10),
            stats: {
                boostMult: calcBoostMult(0),
                maxChickens: getMaxChickens(p),
                deflectorPercent: deflectorPercent,
                siabPercent: getSIABPercent(p),
                spCreditDeflectorPercent: spCredit ? spCredit.deflectorPercent : 0,
                spCreditSIABPercent: spCredit ? spCredit.siabPercent : 0,
                timeToBoost: simConfig.duration,
                te: p.te
            },
            rates: {
                ihr: calcIHR(p),
                ihrLaySet: calcIHRLaySet(p),
                baseShipRate:
                    2978359222414.5 * 2400 *
                    getColleggtibleShipRateMult(p) *
                    getShipRateModifier(),
                baseLayRate:
                    332640 *
                    getLayRateModifier() *
                    getColleggtibleLayRateMult(p)
            },
            flags: {
                needsMirror: p.mirror,
                isSink: p.sink,
                isCreator: p.creator,
                colleggtibles: p.colleggtibles,
                spSwap: spCredit !== null
            },
            artifacts: layArtifacts
        });

        players.push(player);
    }

    // Fill otherDeflectorPercent once
    players.forEach(p => {
        p.stats.otherDeflectorPercent = totalDeflectorPercent - p.stats.deflectorPercent;
    });

    return players;
}


// Main simulation
function updateResults() {
    // ===== NEW-COLLEGGTIBLE NOTICE (disabled) =====
    // Template for a temporary notice when a new colleggtible joins the Colleggtibles
    // checkbox. To use it: uncomment this block, the #gatoreggNotice span in index.html
    // and the .gatoregg-popup rules in styles.css, then update the condition and text.
    // Last used 2026-07-30 to 2026-08-13 for the Gatoregg (lay rate) colleggtible.
    // One-time migration nudge: the Colleggtibles checkbox already bundles both lay-rate
    // colleggtibles (Silicon + Gatoregg). Warn users who may still be manually simulating
    // that +5% via the Modifier field. Auto-hides after 9s so it doesn't linger.
    // (function () {
    //     const gatoreggNotice = document.getElementById('gatoreggNotice');
    //     if (!gatoreggNotice) return;
    //     const modIdx = document.getElementById('mod-name').selectedIndex; // 3 = "LayRate"
    //     const modVal = parseFloat(document.getElementById('modifiers').value);
    //     const shouldShow = (modIdx === 3 && Math.abs(modVal - 1.05) < 0.0001);
    //     if (shouldShow) {
    //         if (gatoreggNotice.hidden) {
    //             gatoreggNotice.hidden = false;
    //         }
    //         clearTimeout(window.__gatoreggNoticeTimer);
    //         window.__gatoreggNoticeTimer = setTimeout(() => {
    //             gatoreggNotice.hidden = true;
    //         }, 9000);
    //     } else {
    //         gatoreggNotice.hidden = true;
    //         clearTimeout(window.__gatoreggNoticeTimer);
    //     }
    // })();
    // ===== NEW-COLLEGGTIBLE NOTICE: END =====

    render(); // the page shows the list before the results are drawn
    const simConfig = buildSimConfig(state);
    const players = buildPlayersFromState(state, simConfig);

    const results = runSimulation(players, simConfig);
    document.getElementById('SIABSwapContainer').innerHTML = '';
    document.getElementById('btvTarget').hidden = true;
    document.getElementById('btvTargetLabel').hidden = true;
    displayResults(players, simConfig, results);
}
function displayResults(players, simConfig, results) {
    let unusedDeflectorPercentBeforeSwap, unusedDeflectorPercent;
    let { success, siabActive, siabSwapTime, totalDeflectorPercent } = results;
    // Calculate how much deflector% can be dropped
    [unusedDeflectorPercentBeforeSwap, unusedDeflectorPercent] = getUnusedDeflectorPercents(players, totalDeflectorPercent, siabActive);
    if (!success) {
        fillTablesFailed();
        return;
    }
    fillPlayersTable(players, results, simConfig, siabSwapTime);
    fillCoopTable(results, unusedDeflectorPercent, unusedDeflectorPercentBeforeSwap);
}
function handleArtifactChange(players) {

    let totalDeflectorPercent = 0;
    players.forEach(p => {
        let habSpace = 11340000000;
        let deflectorPercent = 0;
        for (let i = 0; i < 4; i++) {
            const a = p.artifacts[i];
            habSpace *= a.habSpaceMult;
            deflectorPercent += a.deflectorPercent;
        }
        if (p.flags.colleggtibles) {
            habSpace *= 1.05;
        }
        p.stats.maxChickens = habSpace;
        p.stats.deflectorPercent = deflectorPercent;

        totalDeflectorPercent += p.stats.deflectorPercent;
    });

    // Fill otherDeflectorPercent once
    players.forEach(p => {
        p.stats.otherDeflectorPercent = totalDeflectorPercent - p.stats.deflectorPercent;
    });
}


function runSimulation(players, simConfig) {
    let simState, coopResult, rate, siabStatus, rateOld, tRemaining;
    let { joinDelay, duration, targetEggs, newRuns } = simConfig;

    // initialize
    simState = {
        updateRate: 1, // 1/seconds
        eggsDelivered: 0, // Total Eggs delivered by all players
        t_elapsed: 0, // Start sim at t=0
        tokensUsed: 0, // Total coop tokens used
        numBoosting: 0, // Total number of players boosting
        allMaxHabs: false, // flag if all players haven't fill habs
        allBoosting: false, // flag if all players have boosted
        siabSwapTime: 0
    };
    coopResult = {
        success: false,
        coopRateBeforeSwap: 0,
        coopRate: 0,
        siabActive: false,
        siabSwapTime: 0,
        completionTime: 0,
        maxCS: 0,
        meanCS: 0,
        totalDeflectorPercent: 0
    };

    // Early swap: work out how many chickens each player's lay-rate set needs
    if (simConfig.earlySwap) {
        players.forEach(player => player.updateSwapTarget());
    }
    resetBoostPlans(players, simConfig);

    // One-second loop or event engine
    const stepSim = simConfig.engine === 'event' ? simUpdateRateEvent : simUpdateRate;

    // Simulate CRT if first player is creator
    if (players[0].flags.isCreator) {
        if (simState.t_elapsed < joinDelay)
            simState = stepSim(players, simConfig, simState, coopResult, joinDelay, true);
    } else { // else, just update creator's BTV, and propagate t_elapsed to joinDelay
        players.forEach(player => {
            if (player.flags.isCreator) {
                player.updateBTV(joinDelay, newRuns);
            }
        });
        simState.t_elapsed = joinDelay;
    }

    // Simulate token farming stage until steady state is reached (all Max Habs)
    simState = stepSim(players, simConfig, simState, coopResult, duration, false);
    // Unpack simstate for now. todo: refactor renderResults()



    rate = 0;
    players.forEach(player => {
        rate += player.rates.deliveryRate;
    });

    coopResult.coopRate = rate;

    // Propagate steady state to completion.
    if (simState.t_elapsed <= duration) {
        if (simState.eggsDelivered < targetEggs) {
            siabStatus = checkPlayerSIAB(players, newRuns);
            coopResult.siabActive = siabStatus.siabActive;
            // Get Coop rate
            rate = 0;
            players.forEach(player => {
                rate += player.rates.deliveryRate;
            });
        
            coopResult.coopRate = rate;

            rateOld = rate;
            // Handle case where SIAB is active, currently only fixes one player, not all, propagate to swap time, update rate
            if (siabStatus.siabActive) {
                coopResult.coopRateBeforeSwap = rateOld;
                rate = handleSIABActive(players, simConfig, simState, rate, siabStatus);
            }
            coopResult.coopRateBeforeSwap = rateOld;
            coopResult.coopRate = rate;

            // Propagate to end of coop
            tRemaining = (targetEggs - simState.eggsDelivered) / (rate / 60 / 60);
            coopResult.completionTime = simState.t_elapsed + tRemaining;

            // update each players contrib. & BTV
            players.forEach(player => {
                player.updateEggsDelivered(tRemaining);
                player.updateBTV(tRemaining, newRuns);
            });

            if (coopResult.completionTime < duration) {
                coopResult.success = true;
            }
        }
    }

    coopResult.siabSwapTime = simState.siabSwapTime;

    if (simState.t_elapsed <= duration && simState.eggsDelivered >= targetEggs) {
        // Coop completed before everyone boosted
        coopResult.completionTime = simState.t_elapsed;
        coopResult.success = true;
    }
    // Standard permit players: add the assumed pre-boost set's BTV before teamwork/CS.
    applyStandardPermitCredit(players, simConfig, coopResult);

    [coopResult.meanCS, coopResult.maxCS, coopResult.minCS] = getCoopCS(players, simConfig, coopResult);


    // Skipped during token optimization: thousands of history.replaceState calls
    // get throttled/throw on mobile browsers and slow everything else down.
    if (!simConfig.skipUrlUpdate) {
        const [data, data2, repeatedPrefix] = encodeState(state);
        const base64Data = dataToBase64(data, data2);

        let version = currentURLEncodeVer;

        // If compressed names, replace the middle '-' with '_'
        if (repeatedPrefix) {
            version = currentURLEncodeVer.replace('-', '_'); // 'v_4'
        }
        updateUrlWithBase64(version + base64Data);
    }

    return coopResult;
}

function handleSIABActive(players, simConfig, simState, rate, siabStatus) {
    let RN, creatorSIABFactor, T0, R1, num, den, T1, tCompleteAtCurrentRate, rateChange;
    let { joinDelay, targetEggs, newRuns, btvTarget } = simConfig;
    let { t_elapsed, eggsDelivered } = simState;

    let { creatorSIABActive, deflectorBTVRateMax, siabBTVRateMax } = siabStatus;

    // Ratio of time siab needs to be active for maxing teamwork
    RN = 0;
    saveDataBeforeSwap(players);
    calcRateSIABRemoved(players);

    players.forEach(player => {
        RN += player.rates.deliveryRate / 60 / 60;
    });

    creatorSIABFactor = creatorSIABActive ? 1 : 0;

    // Voodoo math for estimating swap time that hits the btvtarget. see: https://discord.com/channels/455380663013736479/1212962842580619285/1349257357733003265
    T0 = t_elapsed - joinDelay * creatorSIABFactor;
    R1 = rate / 60 / 60;
    num = RN * (btvTarget * joinDelay * creatorSIABFactor - T0 * (siabBTVRateMax + deflectorBTVRateMax - btvTarget)) - (deflectorBTVRateMax - btvTarget) * (targetEggs - eggsDelivered);
    den = RN * (siabBTVRateMax + deflectorBTVRateMax - btvTarget) - (deflectorBTVRateMax - btvTarget) * R1;
    T1 = num / den;

    T1 = Math.max(T1, 0);
    tCompleteAtCurrentRate = (targetEggs - eggsDelivered) / (rate / 60 / 60);
    rateChange = false;
    // Check if swapTime (T1) happens before completion time if no swap occurred
    if (T1 < tCompleteAtCurrentRate) {
        rateChange = true;
    }
    T1 = Math.min(T1, tCompleteAtCurrentRate);
    // update each players contrib during T1
    players.forEach(player => {
        player.updateEggsDeliveredSIAB(T1);
        player.updateBTV(T1, newRuns);
    });
    eggsDelivered = players.reduce(
        (sum, player) => sum + player.stats.eggsDelivered,
        0
    );
    players.forEach(player => {
        if (player.stats.siabPercent > 0) {
            player.stats.deliveryRate = Math.min(player.stats.layRate, player.stats.shipRate);
            player.stats.siabPercent = 0;
        }
    });

    if (rateChange) {
        rate = RN * 60 * 60;
    }

    t_elapsed += T1;
    simState.t_elapsed = t_elapsed;
    simState.eggsDelivered = eggsDelivered;
    simState.siabSwapTime = joinDelay + T0 + T1;

    return rate;
}

function checkPlayerSIAB(players, newRuns) {
    let btvRateMax, siabActive, creatorSIABActive, deflectorBTVRateMax, siabBTVRateMax, deflectorBTVRate, siabBTVRate;
    btvRateMax = 0;
    siabActive = false;
    creatorSIABActive = false;
    deflectorBTVRateMax = 0;
    siabBTVRateMax = 0;
    players.forEach((player, index) => {
        if (player.stats.siabPercent > 0) {
            if (index === 0 && player.flags.isCreator) {
                creatorSIABActive = true;
            }
            siabActive = true;
            player.flags.siabActive = true;
            if (newRuns) {
                deflectorBTVRate = 12.5 * Math.min(player.stats.deflectorPercent, 12) / 100;
                siabBTVRate = 0.75 * Math.min(player.stats.siabPercent, 50) / 100;
            } else {
                deflectorBTVRate = 7.5 * player.stats.deflectorPercent / 100;
                siabBTVRate = 0.75 * player.stats.siabPercent / 100;
            }
            if (btvRateMax <= deflectorBTVRate + siabBTVRate) {
                btvRateMax = deflectorBTVRate + siabBTVRate;
                deflectorBTVRateMax = deflectorBTVRate;
                siabBTVRateMax = siabBTVRate;
            }
        }
    });
    return { creatorSIABActive, siabActive, deflectorBTVRateMax, siabBTVRateMax };
}

function simUpdateRate(players, simConfig, simState, coopResult, simTime, inJoinDelay) {
    let updateOtherDeflector, totalTokens;
    let { numPlayers, joinDelay, timeToTokenGift, tokenTimer, duration, targetEggs, giftMultiplier, newRuns } = simConfig;
    let {
        t_elapsed,
        updateRate,
        eggsDelivered,
        tokensUsed,
        numBoosting,
        allBoosting,
        allMaxHabs,
    } = simState;

    eggsDelivered = players.reduce(
        (sum, player) => sum + player.stats.eggsDelivered,
        0
    );

    const earlySwap = !!simConfig.earlySwap;

    // allMaxHabs now means "everyone settled": habs full, or (early swap) on the
    // lay-rate set and shipping-capped. With early swap off the two are identical.
    while (eggsDelivered < targetEggs && t_elapsed < simTime && !allMaxHabs) {
        let numNotMaxHabs = 0;
        coopResult.totalDeflectorPercent = 0;
        updateOtherDeflector = false;
        players.forEach(player => {
            // A non-creator waiting out the join delay isn't settled either: the join-delay
            // phase runs until the delay ends, not until the creators' habs are full
            if (!player.isSettled()) numNotMaxHabs++;
            if (!player.isSettled() && (!inJoinDelay || player.flags.isCreator)) {
                const prevChickens = player.stats.chickens;
                player.updateChickens();
                if (earlySwap) player.capAtSwapTarget(prevChickens);

                if (player.flags.swapped) {
                    // Already on the lay-rate set but not yet shipping-capped
                    // (e.g. coop deflector dropped): keep hatching at the bare IHR.
                    player.applyRates(player.calcLaySetRates(player.stats.chickens));
                } else {
                    player.updateDeliveryRate();
                    const hitSwapTarget = earlySwap
                        && player.stats.chickens >= player.stats.chickensNeeded;
                    if (player.flags.maxHab || hitSwapTarget) {
                        // Habs full, or enough chickens to cap shipping: swap artis
                        player.swapToLaySet(t_elapsed, duration);
                        // Trigger a deflector change to update all rates
                        updateOtherDeflector = true;
                    }
                }
            }
            coopResult.totalDeflectorPercent += player.stats.deflectorPercent;
            player.updateEggsDelivered(updateRate);
            player.updateBTV(updateRate, newRuns);
        });

        if (updateOtherDeflector) {
            players.forEach(player => {
                player.stats.otherDeflectorPercent = coopResult.totalDeflectorPercent - player.stats.deflectorPercent;
            });
            players.forEach((player, index) => {
                if (!inJoinDelay || player.flags.isCreator) {
                    calcRate(index, player.stats.chickens, players);
                    // Todo: continue from here: add .rates, .stats, and .flags to player
                    player.rates.deliveryRate = Math.min(player.rates.layRate, player.rates.shipRate);
                }
            });
            // Coop deflector changed, so everyone's chicken target moves too
            if (earlySwap) {
                players.forEach(player => player.updateSwapTarget());
            }
        }

        // Check if all players have max Habs
        allMaxHabs = (numNotMaxHabs === 0);

        // Assume average drop rate of tokens
        totalTokens = Math.floor(t_elapsed * numPlayers / timeToTokenGift) * giftMultiplier;
        totalTokens += Math.floor(t_elapsed / tokenTimer) + Math.floor(Math.max(t_elapsed - joinDelay, 0) / tokenTimer) * (numPlayers - 1); // Add Timer tokens

        // Boost stages that can go now. With staged boosts off this keeps the loop's
        // original one boost per second, so it matches the baseline exactly.
        if (!allBoosting) {
            const boost = { tokensUsed, numBoosting, allBoosting };
            fireBoostStages(players, boost, t_elapsed, {
                isActive: player => !inJoinDelay || player.flags.isCreator,
                canAfford: cost => cost <= totalTokens - boost.tokensUsed,
                duration,
                maxEvents: simConfig.stagedBoosts === false ? 1 : Infinity
            });
            ({ tokensUsed, numBoosting, allBoosting } = boost);
        }

        // Update eggsDelivered
        eggsDelivered = 0;
        players.forEach(player => {
            if (!inJoinDelay || player.flags.isCreator) {
                eggsDelivered += player.stats.eggsDelivered;
            }
        });


        t_elapsed += updateRate;
    }

    return {
        t_elapsed,
        updateRate,
        eggsDelivered,
        tokensUsed,
        numBoosting,
        allBoosting,
        allMaxHabs
    }
}

// ─── EVENT ENGINE ────────────────────────────────────────────────────────────
// Same model as simUpdateRate, but instead of stepping one second at a time it
// jumps straight to the next thing that happens (a player's habs fill, the next
// player in boost order can afford to boost, or the egg target is reached) and
// works out the eggs in between exactly. With early swap on, reaching the
// swap target is an event too.

// Eggs one hatching player delivers over dt seconds. Lay rate grows linearly
// with chickens (c0 + g·t) until it reaches the shipping rate or habs fill.
//   c0: chickens now, g: chickens/second, maxC: hab space,
//   K: eggs/hour per chicken, baseShip: shipping rate (eggs/hour)
function eggsOverInterval(c0, g, maxC, K, baseShip, dt) {
    if (dt <= 0) return 0;
    if (g <= 0 || c0 >= maxC) return dt * Math.min(c0 * K, baseShip) / 3600;

    const tFull = Math.min((maxC - c0) / g, dt);              // stop growing when habs fill
    const tCapped = baseShip > 0 ? (baseShip / K - c0) / g : Infinity; // lay rate reaches shipping

    if (tCapped <= 0) return dt * baseShip / 3600;            // already shipping-capped
    if (tCapped >= tFull) {                                   // lay-limited while growing
        let eggs = K * (c0 * tFull + 0.5 * g * tFull * tFull) / 3600;
        if (tFull < dt) eggs += (dt - tFull) * Math.min(maxC * K, baseShip) / 3600;
        return eggs;
    }
    // Lay-limited until tCapped, shipping-capped after
    return K * (c0 * tCapped + 0.5 * g * tCapped * tCapped) / 3600 + (dt - tCapped) * baseShip / 3600;
}

// Eggs a player already on the lay-rate set delivers over dt seconds while still
// hatching (early swap, before shipping caps). The stones are re-split for every
// chicken count, so delivery is piecewise linear in chickens; its kinks are where
// lay rate meets shipping rate for some split, i.e. at chickens
// (shipping / lay per chicken) · 1.05^m. Between kinks the trapezoid rule is exact.
function laySetEggsOverInterval(player, g, dt) {
    const c0 = player.stats.chickens;
    const delivery = c => player.calcLaySetRates(c).deliveryRate;
    if (dt <= 0) return 0;
    if (g <= 0) return dt * delivery(c0) / 3600;
    const c1 = c0 + g * dt;

    let layPerChicken = player.rates.baseLayRate * (1 + player.stats.otherDeflectorPercent / 100);
    let shipRate = player.rates.baseShipRate;
    let slots = 0;
    for (let i = 0; i < 4; i++) {
        const a = player.artifacts[i];
        layPerChicken *= a.layRateMult;
        shipRate *= a.shipRateMult;
        slots += a.slots;
    }
    const points = [c0, c1];
    if (layPerChicken > 0) {
        for (let m = -slots; m <= slots; m++) {
            const c = shipRate / layPerChicken * Math.pow(1.05, m);
            if (c > c0 && c < c1) points.push(c);
        }
    }
    points.sort((a, b) => a - b);
    let eggs = 0;
    for (let i = 1; i < points.length; i++) {
        eggs += (points[i] - points[i - 1]) / g * (delivery(points[i - 1]) + delivery(points[i])) / 2 / 3600;
    }
    return eggs;
}

// Time the n-th coop token arrives (n counted from 1), or Infinity if not
// before the deadline. Tokens come from three steady streams, matching the
// one-second loop's formula:
//   gifts:       giftMultiplier tokens every timeToTokenGift / numPlayers
//   timer:       1 token every tokenTimer (the first player)
//   join timer:  numPlayers - 1 tokens every tokenTimer, starting after the join delay
// The arrival times are kept on simConfig and only extended as far as needed,
// so the optimizer's many runs on one simConfig share them.
function tokenArrivalTime(simConfig, n) {
    if (n <= 0) return 0;
    const { numPlayers, timeToTokenGift, giftMultiplier, tokenTimer, joinDelay, duration } = simConfig;
    if (timeToTokenGift === 0) return 0;              // live formula: unlimited gifts
    if (!(timeToTokenGift > 0) || !(tokenTimer > 0)) return Infinity; // NaN etc.: never boost

    const key = [numPlayers, timeToTokenGift, giftMultiplier, tokenTimer, joinDelay, duration].join();
    let table = simConfig.tokenArrivals;
    if (!table || table.key !== key) {
        table = simConfig.tokenArrivals = { key, times: [], gifts: 0, timers: 0, joinTimers: 0, done: false };
    }
    const joinStart = Math.max(joinDelay, 0) || 0;
    while (table.times.length < n && !table.done) {
        const nextGift = (table.gifts + 1) * timeToTokenGift / numPlayers;
        const nextTimer = (table.timers + 1) * tokenTimer;
        const nextJoin = numPlayers > 1 ? joinStart + (table.joinTimers + 1) * tokenTimer : Infinity;
        const t = Math.min(nextGift, nextTimer, nextJoin);
        if (t > duration) { table.done = true; break; }
        let count = 0;
        if (nextGift === t) { table.gifts++; count += giftMultiplier; }
        if (nextTimer === t) { table.timers++; count += 1; }
        if (nextJoin === t) { table.joinTimers++; count += numPlayers - 1; }
        for (let i = 0; i < count; i++) table.times.push(t);
    }
    return n <= table.times.length ? table.times[n - 1] : Infinity;
}

function simUpdateRateEvent(players, simConfig, simState, coopResult, simTime, inJoinDelay) {
    const { duration, targetEggs, newRuns } = simConfig;
    const earlySwap = !!simConfig.earlySwap;
    let { t_elapsed, updateRate, tokensUsed, numBoosting, allBoosting, allMaxHabs } = simState;

    // During the join delay only creators play; everyone else just waits.
    const isActive = player => !inJoinDelay || player.flags.isCreator;
    const hatchRate = player => player.rates.ihr * 12 * player.stats.boostMult / 60; // chickens/s
    const isHatching = player => isActive(player) && !player.isSettled();
    // Eggs a player delivers over the next dt seconds, without changing anything
    const eggsOver = (player, dt) => {
        if (!isHatching(player)) return dt * player.rates.deliveryRate / 3600;
        if (player.flags.swapped) return laySetEggsOverInterval(player, hatchRate(player), dt);
        return eggsOverInterval(player.stats.chickens, hatchRate(player), player.stats.maxChickens,
            332640 * (1 + player.stats.otherDeflectorPercent / 100), player.rates.baseShipRate, dt);
    };
    const coopEggsOver = dt => players.reduce((sum, p) => isActive(p) ? sum + eggsOver(p, dt) : sum, 0);
    const coopEggs = () => players.reduce((sum, p) => isActive(p) ? sum + p.stats.eggsDelivered : sum, 0);
    // Chickens a hatching player is heading for: full habs, or with early swap the
    // swap target (enough chickens for the lay-rate set to cap shipping)
    const targetChickens = player => earlySwap && player.stats.chickens < player.stats.chickensNeeded
        ? Math.min(player.stats.chickensNeeded, player.stats.maxChickens)
        : player.stats.maxChickens;
    const targetTime = player => {
        const g = hatchRate(player);
        return g > 0 ? t_elapsed + (targetChickens(player) - player.stats.chickens) / g : Infinity;
    };
    const sumDeflector = () => players.reduce((sum, p) => sum + p.stats.deflectorPercent, 0);

    // Fire every boost stage that can go now
    function boostWhoCan() {
        if (allBoosting) return;
        const boost = { tokensUsed, numBoosting, allBoosting };
        fireBoostStages(players, boost, t_elapsed, {
            isActive,
            canAfford: cost => tokenArrivalTime(simConfig, boost.tokensUsed + cost) <= t_elapsed,
            duration
        });
        ({ tokensUsed, numBoosting, allBoosting } = boost);
    }

    // Move everyone forward to time tEvent
    function advanceTo(tEvent) {
        const dt = tEvent - t_elapsed;
        players.forEach(player => {
            if (isHatching(player)) {
                const target = targetChickens(player);
                const reached = targetTime(player) <= tEvent + 1e-9;
                player.stats.eggsDelivered += eggsOver(player, dt);
                player.stats.chickens = reached
                    ? target
                    : Math.min(player.stats.chickens + hatchRate(player) * dt, target);
                if (player.stats.chickens >= player.stats.maxChickens) player.flags.maxHab = true;
                if (player.flags.swapped) {
                    // On the lay-rate set but not yet shipping-capped: stones re-split
                    player.applyRates(player.calcLaySetRates(player.stats.chickens));
                } else {
                    player.updateDeliveryRate();
                }
            } else {
                player.updateEggsDelivered(dt);
            }
            player.updateBTV(dt, newRuns);
        });
        t_elapsed = tEvent;

        // Habs full (or swap target reached): swap to the lay-rate set. That changes
        // the coop deflector, so everyone's rates and swap targets move, which can
        // put someone else past their new target: repeat until nothing changes.
        let swapped = true;
        while (swapped) {
            swapped = false;
            players.forEach(player => {
                if (!isActive(player) || player.flags.swapped) return;
                if (player.flags.maxHab || (earlySwap && player.stats.chickens >= player.stats.chickensNeeded)) {
                    player.swapToLaySet(t_elapsed, duration);
                    swapped = true;
                }
            });
            if (!swapped) break;
            coopResult.totalDeflectorPercent = sumDeflector();
            players.forEach(player => {
                player.stats.otherDeflectorPercent = coopResult.totalDeflectorPercent - player.stats.deflectorPercent;
            });
            players.forEach((player, index) => {
                if (isActive(player)) {
                    calcRate(index, player.stats.chickens, players);
                    player.rates.deliveryRate = Math.min(player.rates.layRate, player.rates.shipRate);
                }
                // Still hatching on the IHR set: same delivery formula as while advancing
                if (isActive(player) && !player.flags.swapped) player.updateDeliveryRate();
            });
            if (earlySwap) players.forEach(player => player.updateSwapTarget());
        }
    }

    coopResult.totalDeflectorPercent = sumDeflector();
    let eggsDelivered = coopEggs();
    boostWhoCan();
    allMaxHabs = players.every(p => p.isSettled());

    while (eggsDelivered < targetEggs && t_elapsed < simTime && !allMaxHabs) {
        // Next event: someone's habs fill (or swap target), the next boost stage, or the deadline
        let tEvent = simTime;
        players.forEach(player => {
            if (isHatching(player)) tEvent = Math.min(tEvent, targetTime(player));
        });
        // The soonest any waiting boost stage has its tokens
        if (!allBoosting) {
            boostCandidates(players, isActive).forEach(player => {
                if (player.isSettled()) return;
                const tBoost = tokenArrivalTime(simConfig, tokensUsed + nextStageCost(player));
                if (tBoost > t_elapsed) tEvent = Math.min(tEvent, tBoost);
            });
        }

        // ...unless the egg target comes first: find exactly when (bisection)
        const eggsNeeded = targetEggs - eggsDelivered;
        if (coopEggsOver(tEvent - t_elapsed) >= eggsNeeded) {
            let lo = 0, hi = tEvent - t_elapsed;
            for (let i = 0; i < 52; i++) {
                const mid = (lo + hi) / 2;
                if (coopEggsOver(mid) < eggsNeeded) lo = mid; else hi = mid;
            }
            tEvent = t_elapsed + hi;
        }

        if (!(tEvent > t_elapsed)) break; // nothing left that can move time forward
        advanceTo(tEvent);
        eggsDelivered = coopEggs();
        boostWhoCan();
        allMaxHabs = players.every(p => p.isSettled());
    }

    return {
        t_elapsed,
        updateRate,
        eggsDelivered,
        tokensUsed,
        numBoosting,
        allBoosting,
        allMaxHabs
    }
}

function saveDataBeforeSwap(players) {
    players.forEach((player) => {
        player.beforeSwap = {
            stats: {
                chickens: player.stats.chickens,
                maxChickens: player.stats.maxChickens,
                numTach: player.stats.numTach,
                numQuant: player.stats.numQuant,
                deflectorPercent: player.stats.deflectorPercent
            },
            rates: {
                layRate: player.rates.layRate,
                shipRate: player.rates.shipRate,
                deliveryRate: player.rates.deliveryRate
            },
            // Early-swapped players below habsize: rates they could reach at full habs
            // with this set (used for the unused deflector estimate)
            ratesAtMaxHab: rateAtMaxHab(player)
        };
    });

}

function getShipRateModifier() {
    let mult;
    mult = 1;
    // Get Modifier
    if (settingValue('modifierType') === 'ShipRate') {
        mult *= state.settings.modifierMult;
    }
    return mult;
}
function getLayRateModifier() {
    let mult;
    mult = 1;
    // Get Modifier
    if (settingValue('modifierType') === 'LayRate') {
        mult *= state.settings.modifierMult;
    }
    return mult;
}

function getColleggtibleShipRateMult(player) {
    return player.colleggtibles ? 1.1025 : 1;
}

function getColleggtibleLayRateMult(player) {
    return player.colleggtibles ? 1.1025 : 1;
}

function fillTablesFailed() {
    const table = document.getElementById('playersTable');
    const rows = table.getElementsByTagName('tr');
    for (let i = 1; i < rows.length; i++) {
        const cells = rows[i].getElementsByTagName('td');
        for (let j = 1; j < cells.length; j++) {
            cells[j].textContent = '';
        }
    }
    const cells = rows[1].getElementsByTagName('td');
    cells[1].textContent = 'Mission';
    cells[2].textContent = 'failed,';
    cells[3].textContent = 'we\'ll';
    cells[4].textContent = 'get';
    cells[5].textContent = '\'em';
    cells[6].textContent = 'next';
    cells[7].textContent = 'time!';


    const tableCoop = document.getElementById('coopTable');
    const rowsCoop = tableCoop.getElementsByTagName('tr');
    const cellsCoop = rowsCoop[1].getElementsByTagName('td');
    for (let i = 0; i < cellsCoop.length; i++)
        cellsCoop[i].textContent = '';
}


// Helper: format rate cell (green if rate >= otherRate)
function formatRateCell(rate, otherRate, count, icon) {
    const colorStart = rate <= otherRate ? '<span style="color:#00CC66">' : '';
    const colorEnd = rate <= otherRate ? '</span>' : '';
    const rateText = (Math.round(rate / 1e9) / 1e6).toString();
    // No stone line for a player not on the lay-rate set (count is null)
    const stones = count == null ? '' : `<br>${count} ${icon}`;
    return `${colorStart}${rateText}${colorEnd}${stones}`;
}

// Text from a share link (player names) goes into innerHTML only through this, so a
// name can never add markup or script to the page
function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
}

// A player's boost steps, one per line ("1040x IHR at 26min, 0s"), for players who boosted in
// more than one step or whose habs filled before their last step. '' otherwise.
function boostStepsTip(player) {
    const plan = player.boostPlan;
    if (!plan || plan.fired.length === 0) return '';
    if (plan.fired.length === 1 && plan.skipped.length === 0) return '';
    const lines = plan.fired.map(step => `${step.mult}x IHR at ${secondsToString(step.t)}`);
    if (plan.skipped.length) {
        lines.push(`${plan.stopReason} at ${secondsToString(plan.stoppedAt)}: ${plan.skipped.map(m => m + 'x IHR').join(', ')} skipped`);
    }
    return lines.join('\n');
}

// Icons used in the results table
const ICON_BASE = 'https://staabass.netlify.app/images/';
function icon(file, alt, width = 15) {
    return `<img src="${ICON_BASE}${file}" width="${width}" height="15" alt="${alt}" align="center">`;
}
const ICONS = {
    token: icon('b_icon_token.png', 'Tokens'),
    cr: icon('CR.png', 'CR', 30),
    tachyon: icon('afx_tachyon_stone_4.png', 'Tachyon'),
    quantum: icon('afx_quantum_stone_4.png', 'Quantum')
};

// A rate cell for one rate set, or two stacked (before / after the SIAB swap).
// rateKey / otherKey pick the rate and the one it's compared with; countKey the stones.
function formatRateCells(sets, rateKey, otherKey, countKey, icon) {
    const lines = sets.map(set =>
        formatRateCell(set.rates[rateKey], set.rates[otherKey], set.stats[countKey], icon));
    if (lines.length === 1) return lines[0];
    return `
        ${lines[0]}
        <br>
        ${lines[1]}
    `;
}

// Which assumed pre-boost artifacts a standard-permit player is credited for
function spCreditedText(player) {
    return [
        player.stats.spCreditDeflectorPercent > 0 ? 'deflector' : null,
        player.stats.spCreditSIABPercent > 0 ? 'SIAB' : null
    ].filter(Boolean).join(' + ');
}

// Unified table renderer
// Results table: fills each player's row from the simulation's players
function fillPlayersTable(players, results, simConfig, siabSwapTime = null) {
    const { completionTime } = results;
    if (players.length === 0) return;

    const rows = document.getElementById('playersTable').getElementsByTagName('tr');
    syncReferenceCS(players);

    const siabActive = siabSwapTime !== null;
    if (siabActive) showSIABSwapInfo(siabSwapTime, completionTime);

    for (let i = 1; i < rows.length; i++) { // skip header
        fillPlayerRow(rows[i], players[i - 1], { simConfig, completionTime, siabActive, siabSwapTime });
    }

    updateSPSwapNote(players);
}

// "SIAB swapped after …" under the results, and the BTV target box
function showSIABSwapInfo(siabSwapTime, completionTime) {
    const siabNotice = document.createElement('div');
    if (siabSwapTime < completionTime - 1) {
        siabNotice.innerHTML = `<br><b><u>SIAB swapped after:</b></u> ${secondsToString(siabSwapTime)}`;
    } else {
        siabNotice.innerHTML = `<br><b><u>SIAB active entire contract.</b></u>`;
    }
    document.getElementById('SIABSwapContainer').appendChild(siabNotice);
    document.getElementById('btvTarget').hidden = false;
    document.getElementById('btvTargetLabel').hidden = false;
}

// One player's row, cell by cell (columns as in tableColumns)
function fillPlayerRow(row, player, { simConfig, completionTime, siabActive, siabSwapTime }) {
    const cells = row.getElementsByTagName('td');
    const isSP = !!player.flags?.spSwap;
    // Standard permit swap: highlight the row so the BTV bump is never unexplained.
    row.style.backgroundColor = isSP ? 'rgba(245, 158, 11, 0.10)' : '';
    let cnt = 0;

    // Player name, with SP ⇄ badge and sink info
    cells[cnt++].innerHTML = nameCellHTML(player, isSP, simConfig.newRuns);
    // TE
    cells[cnt++].innerHTML = player.stats.te;

    // Rate sets to show: before and after the SIAB swap for a player whose SIAB was
    // swapped out before completion; otherwise one (before the swap, in a SIAB coop)
    const sets = siabActive && player.flags?.siabActive && siabSwapTime < completionTime - 1
        ? [player.beforeSwap, player]
        : [siabActive ? player.beforeSwap : player];
    // ELR, SR (with stone counts), then population
    cells[cnt++].innerHTML = formatRateCells(sets, 'layRate', 'shipRate', 'numTach', ICONS.tachyon);
    cells[cnt++].innerHTML = formatRateCells(sets, 'shipRate', 'layRate', 'numQuant', ICONS.quantum);
    cells[cnt++].innerHTML = sets.map(set => commafy(Math.floor(set.stats.chickens))).join('<br>') + earlySwapHabNote(player);

    // Contribution ratio
    cells[cnt++].textContent = (Math.round(player.stats.contributionRatio * 1e3) / 1e3).toString();
    // Time to boost (first boost step) / time boosting, with each step on hover or tap
    const boostTimes = (player.stats.timeToBoost === simConfig.duration ? "N/A" : secondsToString(player.stats.timeToBoost))
        + "<br>" + secondsToString(player.stats.boostingTime);
    const stepsTip = boostStepsTip(player);
    cells[cnt++].innerHTML = stepsTip
        ? `<span class="step-tip info-tip--down" data-tip="${escapeHTML(stepsTip)}">${boostTimes}</span>`
        : boostTimes;
    // BTV
    writeBTVCell(cells[cnt++], player, isSP, completionTime);
    // Teamwork
    cells[cnt++].textContent = (Math.round(player.stats.teamwork * 1e6) / 1e6).toString();
    // CS, against the reference column if one is saved
    writeCSCell(cells[cnt++], player.stats.cs, getReferenceValue(row.querySelector(".reference-col")));
}

function nameCellHTML(player, isSP, newRuns) {
    let html = escapeHTML(player.name);
    if (isSP) {
        const spTip = `Standard permit: assumed deflector/SIAB until boost `
            + `(${secondsToString(player.stats.spSwapWindow)}), then swapped to the IHR pair shown. `
            + `Credited pre-boost teamwork for: ${spCreditedText(player)}.`;
        html += ` <span title="${spTip}" style="font-size:10px; padding:0 4px;`
            + ` border:1px solid var(--amber, #f59e0b); border-radius:3px;`
            + ` color:var(--amber, #f59e0b); white-space:nowrap; cursor:help;">SP ⇄</span>`;
    }
    if (player.flags?.isSink && !newRuns) {
        html += `<br> &#x1FAC2;<br>${player.stats.sinkChickenRuns}${ICONS.cr}, ${player.stats.tokenValue}${ICONS.token}`;
    }
    return html;
}

// BTV ratio; for a standard permit player, a tooltip with the assumed pre-boost share
function writeBTVCell(cell, player, isSP, completionTime) {
    cell.textContent = (Math.round(player.stats.btvRatio * 1e3) / 1e3).toString();
    if (isSP && player.stats.spSwapBTV > 0 && completionTime > 0) {
        const spBtvRat = player.stats.spSwapBTV / completionTime;
        cell.title = `Includes +${(Math.round(spBtvRat * 1e3) / 1e3)} from the assumed `
            + `pre-boost ${spCreditedText(player)} (${secondsToString(player.stats.spSwapWindow)}).`;
    } else {
        cell.removeAttribute('title');
    }
}

// CS, with the change from the reference CS (green up / red down) when there is one
function writeCSCell(cell, cs, referenceValue) {
    if (referenceValue !== null) {
        const diff = cs - referenceValue;

        if (diff > 0) {
            cell.innerHTML = `${cs}<br>(+${diff})`;
        } else if (diff < 0) {
            cell.innerHTML = `${cs}<br>(${diff})`;
        } else {
            cell.textContent = cs;
        }

        cell.classList.remove("increase", "decrease");
        if (cs > referenceValue) cell.classList.add("increase");
        else if (cs < referenceValue) cell.classList.add("decrease");
    } else {
        cell.textContent = cs;
    }
}

// Population cell note for players who swapped to the lay-rate set before habs were full.
function earlySwapHabNote(player) {
    const { chickens, maxChickens } = player.stats;
    if (!player.flags?.swapped || !maxChickens || chickens >= maxChickens * (1 - 1e-9)) return '';
    const pct = Math.round(chickens / maxChickens * 1000) / 10;
    const tip = `Swapped to the lay-rate set at ${secondsToString(player.stats.swapTime)}, `
        + `once shipping was capped. Habs ${pct}% full.`;
    return `<br><span title="${tip}" style="font-size:10px; color:var(--text-muted); cursor:help; white-space:nowrap;">${pct}% habs</span>`;
}

// Footnote under the results table, shown only while at least one player is flagged as
// a standard permit swap. Created on demand so index.html needs no new markup.
function updateSPSwapNote(players) {
    const table = document.getElementById('playersTable');
    if (!table) return;

    let note = document.getElementById('spSwapNote');
    const spNames = players.filter(p => p.flags?.spSwap).map(p => p.name);

    if (!spNames.length) {
        if (note) note.remove();
        return;
    }

    if (!note) {
        note = document.createElement('div');
        note.id = 'spSwapNote';
        note.style.cssText = 'margin: 8px 0 4px; padding: 6px 10px; font-size: 12px;'
            + ' line-height: 1.5; border-left: 3px solid var(--amber, #f59e0b);'
            + ' background: rgba(245, 158, 11, 0.08); color: var(--text-secondary, #ccc);';
        table.parentNode.insertBefore(note, table.nextSibling);
    }

    const numWithDeflectorCredit = players.filter(p => p.flags?.spSwap && p.stats.spCreditDeflectorPercent > 0).length;
    const numWithSIABCredit = players.filter(p => p.flags?.spSwap && p.stats.spCreditSIABPercent > 0).length;
    const credited = [
        numWithDeflectorCredit ? 'deflector' : null,
        numWithSIABCredit ? 'SIAB' : null
    ].filter(Boolean).join(' and ');

    note.innerHTML = `<b>SP ⇄ — standard permit swap assumed</b> for: ${spNames.map(escapeHTML).join(', ')}.`
        + ` These players have two artifacts or fewer in both sets, so they are assumed to run`
        + ` <b>deflector/SIAB from coop start until they boost</b>, then swap to the IHR pair shown.`
        + ` Pre-boost teamwork is credited for whichever of those two is <i>not</i> already in their`
        + ` IHR set (here: <b>${credited}</b>); anything that is equipped there is simulated directly`
        + ` for the whole run and is not credited twice. Only BTV changes — lay rate, ship rate,`
        + ` chickens and contribution are unaffected, since neither artifact has a rate bonus.`
        + ` A credited deflector raises only that player's own BTV, not the coop-wide lay rate bonus`
        + ` or the deflector-drop figures. The chalice/monocle given up for that window is not`
        + ` deducted, which overstates CS very slightly. Equip a deflector and SIAB in the IHR set`
        + ` to model them running past boost instead, and this credit turns off.`;
}

function getCoopCS(players, simConfig, coopResult) {
    let maxCS, meanCS, minCS, fair_share, durDays, numWithoutDeflector, contrib, btvRatio, tokenValue, chickenRuns, teamwork, cs;
    let { completionTime } = coopResult;
    let { numPlayers,
        duration
    } = simConfig;
    maxCS = 0;
    meanCS = 0;
    minCS = 1000000;
    fair_share = simConfig.targetEggs / numPlayers;
    durDays = duration / 60 / 60 / 24;
    numWithoutDeflector = 0;
    players.forEach((player) => {
        contrib = player.stats.eggsDelivered / fair_share;
        btvRatio = player.stats.btv / completionTime;
        tokenValue = player.flags.isSink ? 2 : (simConfig.tokenValueMaxed ? 10 : 0);
        tokenValue = (numPlayers === 1) ? 0 : tokenValue;
        chickenRuns = player.flags.isSink ? calcSinkChickenRuns(numPlayers, durDays) : (simConfig.chickenRunsMaxed ? 20 : numPlayers - 1);
        chickenRuns = (numPlayers === 1) ? 0 : chickenRuns;
        // Shown for sinks in the results table
        player.stats.sinkChickenRuns = calcSinkChickenRuns(numPlayers, durDays);
        player.stats.tokenValue = tokenValue;
        teamwork = getTeamwork(btvRatio, numPlayers, durDays, chickenRuns, tokenValue, simConfig.newRuns);
        cs = getCS(contrib, duration, completionTime, teamwork, simConfig.newRuns);
        player.stats.contributionRatio = contrib;
        player.stats.btvRatio = btvRatio;
        player.stats.teamwork = teamwork;
        player.stats.cs = cs;
        if (player.stats.deflectorPercent > 0 && !player.flags.isSink) {
            meanCS += cs;
        } else {
            numWithoutDeflector++;
        }
        if (cs > maxCS)
            maxCS = cs;
        if (cs < minCS)
            minCS = cs;
    });
    if (numPlayers > numWithoutDeflector) {
        meanCS /= (numPlayers - numWithoutDeflector);
    } else {
        meanCS = meanCS / numPlayers;
    }

    return [meanCS, maxCS, minCS]
}

function calcSinkChickenRuns(numPlayers, durDays) {
    let targetChickenRuns, runSessions, sinkRuns;
    // Take care of solo and duo contracts first
    if (numPlayers < 3)
        return (numPlayers - 1);
    // calculate targetChickenRuns
    targetChickenRuns = Math.ceil(durDays * numPlayers / 2)
    if (targetChickenRuns > 20)
        targetChickenRuns = 20;
    // Calculate number of kicks needed for others needed to reach max
    runSessions = Math.ceil((targetChickenRuns - 1) / (numPlayers - 2)); // -1 for removing sink from equation as can only run once / Number of runs per session (no sink, no selfrun)
    sinkRuns = runSessions * (numPlayers - 1);
    return sinkRuns;
}

// totalDeflectorPercent below is the total coop deflector %.
// Rates used for the unused deflector estimate. A player who swapped early stops at
// lay rate = shipping, which would always read as 0% unused; what matters is the lay
// rate they could reach at full habs. Everyone else: their actual rates.
function rateAtMaxHab(player) {
    if (player.flags?.swapped && player.stats.chickens < player.stats.maxChickens) {
        return player.calcLaySetRates(player.stats.maxChickens);
    }
    return player.rates;
}

// Unused deflector % for one set of rates: how much the player closest to shipping-capped
// could lose before dropping below it. view(player) gives the rates and deflector to use.
function calcUnusedDeflectorPercent(players, totalDeflectorPercent, view) {
    let minRatio = Infinity;
    let otherDeflectorMult = (totalDeflectorPercent - view(players[0]).deflectorPercent) / 100 + 1;
    players.forEach(player => {
        const v = view(player);
        const ratio = v.rates.layRate / v.rates.shipRate;
        if (ratio < minRatio) {
            minRatio = ratio;
            otherDeflectorMult = (totalDeflectorPercent - v.deflectorPercent) / 100 + 1;
        }
    });
    // Only if everyone is shipping capped
    return minRatio >= 1 ? (otherDeflectorMult - 1) * 100 - (otherDeflectorMult / minRatio - 1) * 100 : 0;
}

// [before the SIAB swap, after it]; without a SIAB the first is 0
function getUnusedDeflectorPercents(players, totalDeflectorPercent, siabCoop) {
    // Check if solo
    if (players.length < 2) return [totalDeflectorPercent, totalDeflectorPercent];

    const after = calcUnusedDeflectorPercent(players, totalDeflectorPercent, player => ({
        rates: rateAtMaxHab(player),
        deflectorPercent: player.stats.deflectorPercent
    }));
    const before = siabCoop
        ? calcUnusedDeflectorPercent(players, totalDeflectorPercent, player => ({
            rates: player.beforeSwap.ratesAtMaxHab || player.beforeSwap.rates,
            deflectorPercent: player.beforeSwap.stats.deflectorPercent
        }))
        : 0;

    return [Math.min(Math.floor(before), Math.round(totalDeflectorPercent)), Math.min(Math.floor(after), Math.round(totalDeflectorPercent))];
}

// Helper: write max/mean CS cells with optional ref+delta display
function setCoopCSCells(maxCSVal, meanCSVal, cells) {
    const refMax = parseFloat(cells[2].dataset.refMax);
    const refMean = parseFloat(cells[3].dataset.refMean);

    function writeCell(cell, val, ref) {
        if (!isNaN(ref)) {
            const diff = Math.round((val - ref) * 1e2) / 1e2;
            const sign = diff > 0 ? '+' : '';
            const deltaStr = diff !== 0 ? ` <span class="coop-ref-delta">(${sign}${diff})</span>` : '';
            cell.innerHTML = `${val}${deltaStr}<br><span class="coop-ref-line">ref: ${ref}</span>`;
            cell.classList.remove('increase', 'decrease');
            if (diff > 0) cell.classList.add('increase');
            else if (diff < 0) cell.classList.add('decrease');
        } else {
            cell.textContent = val;
            cell.classList.remove('increase', 'decrease');
        }
    }

    writeCell(cells[2], maxCSVal, refMax);
    writeCell(cells[3], meanCSVal, refMean);
}

// Coop results row. When a SIAB was swapped out before completion, the production rate
// and unused-deflector cells show two lines: before the swap, then after.
// unusedDeflectorPercent is after the swap (or the only value), unusedDeflectorPercentBeforeSwap before it.
function fillCoopTable(results, unusedDeflectorPercent, unusedDeflectorPercentBeforeSwap) {
    const table = document.getElementById('coopTable');
    const rows = table.getElementsByTagName('tr');
    const cells = rows[1].getElementsByTagName('td');
    const rate = r => (Math.round((r / 1e9)) / 1e6).toString();
    const stacked = results.siabActive
        && Math.round(results.siabSwapTime) < Math.round(results.completionTime);
    if (stacked) {
        cells[0].innerHTML = rate(results.coopRateBeforeSwap) + "<br>" + rate(results.coopRate);
    } else {
        cells[0].textContent = rate(results.coopRate);
    }
    cells[1].textContent = secondsToString(results.completionTime).toString();
    setCoopCSCells(results.maxCS, Math.round(results.meanCS * 1e2) / 1e2, cells);
    cells[4].textContent = results.totalDeflectorPercent.toString() + '%';
    if (stacked) {
        cells[5].innerHTML = unusedDeflectorPercentBeforeSwap + '%' + "<br>" + unusedDeflectorPercent + '%';
    } else {
        cells[5].textContent = unusedDeflectorPercent + '%';
    }
}

function commafy(num) {
    const str = num.toString().split('.');
    if (str[0].length >= 5) {
        str[0] = str[0].replace(/(\d)(?=(\d{3})+$)/g, '$1,');
    }
    if (str[1] && str[1].length >= 5) {
        str[1] = str[1].replace(/(\d{3})/g, '$1 ');
    }
    return str.join('.');
}

function secondsToString(sec) {
    let days, hours, minutes, seconds, pday, phr, str;
    sec = Math.round(sec); // whole seconds first, so 59.6 s reads "1min, 0s", not "60s"
    days = Math.floor(sec / 3600 / 24);
    sec %= 3600 * 24;
    hours = Math.floor(sec / 3600);
    sec %= 3600;
    minutes = Math.floor(sec / 60);
    sec %= 60;
    seconds = sec % 60;
    pday = days > 1 ? 's' : '';
    phr = hours > 1 ? 's' : '';
    str = days > 0 ? days + 'day' + pday + ', ' : '';
    str = hours > 0 ? str + hours + 'hr' + phr + ', ' : str;
    str = minutes > 0 ? str + minutes + 'min, ' : str;
    str = str + Math.round(seconds) + 's';

    return str;

}

function getCS(contributionRatio, originalLength, completionTime, teamwork, newRuns) {
    let cs, contributionFactor;
    cs = 1 + originalLength / 259200;
    cs *= 7;
    contributionFactor = contributionRatio > 2.5 ? 0.02221 * Math.min(contributionRatio, 12.5) + 4.386486 : 3 * Math.pow(contributionRatio, 0.15) + 1;
    cs *= contributionFactor;
    cs *= 4 * Math.pow((1 - completionTime / originalLength), 3) + 1;
    cs *= (0.19 * teamwork + 1);
    if (newRuns) {
        cs *= 1.05; // Kev Fudge Factor: +5% CS for New Runs (after 12/22/2025)
    }
    cs = Math.ceil(cs * 187.5);
    return cs;
}

function getTeamwork(btvRatio, numPlayers, durDays, chickenRuns, tokenValue, newRuns) {
    let B, CR, fCR;
    B = Math.min(btvRatio, 2);
    chickenRuns = Math.min(chickenRuns, 20);
    fCR = Math.max(12 / numPlayers / durDays, 0.3);
    CR = Math.min(fCR * chickenRuns, 6);
    if (newRuns) {
        if (numPlayers > 1) {
            CR = 5;
        } else {
            CR = 0;
        }
        tokenValue = 0;
    }
    return (5 * B + CR + tokenValue) / 19;
}

function updateArtis(player) {
    let deflectorPercent, siabPercent;
    deflectorPercent = 0;
    siabPercent = 0;
    // Get selected arti's
    for (let i = 0; i <= 3; i++) {
        deflectorPercent += (player.artifacts[i].deflectorPercent);
        siabPercent += (player.artifacts[i].siabPercent);
    }
    player.stats.deflectorPercent = deflectorPercent;
    player.stats.siabPercent = siabPercent;
}

function getMaxChickens(player) {
    let habSpace, slotItem;
    habSpace = 11340000000;
    // Get selected arti's
    for (let i = 1; i <= 4; i++) {
        const name = slotValue(player, i);
        slotItem = itemLists[i].find(item => item.name === name);
        // Multiply chickens
        habSpace *= (slotItem.habSpaceMult);
    }

    // Get Modifier
    if (settingValue('modifierType') === 'Hab Space') {
        habSpace *= state.settings.modifierMult;
    }

    // Get Colleggtibles
    habSpace *= player.colleggtibles ? 1.05 : 1;


    return Math.floor(habSpace);
}

function getDeflectorPercent(player) {
    let deflectorPercent, slotItem;
    deflectorPercent = 0;
    // Get selected arti's
    for (let i = 5; i <= 8; i++) {
        const name = slotValue(player, i);
        slotItem = itemLists[i + 1].find(item => item.name === name);
        // Multiply ihr
        deflectorPercent += (slotItem.deflectorPercent);
    }

    return deflectorPercent;
}

function getSIABPercent(player) {
    let siabPercent, slotItem;
    siabPercent = 0;
    // Get selected arti's
    for (let i = 5; i <= 8; i++) {
        const name = slotValue(player, i);
        slotItem = itemLists[i + 1].find(item => item.name === name);
        // Multiply ihr
        siabPercent += (slotItem.siabPercent);
    }

    return siabPercent;
}

// ─── BOOSTING ───────────────────────────────────────────────────────────────
// A player boosts in stages as their tokens come in, like in a real coop. Each stage
// says how many of the player's tokens are spent once it fires, and the boost
// multiplier from then on (calcBoostMult of the boost tokens so far):
//   1 token:     1
//   2 tokens:    2 (no step at 1)
//   3 tokens:    2, 3
//   4–7 tokens:  4, then every token up to 7
//   8–11 tokens: 4, 8, then every token up to 11
//   12 tokens:   4, 12
// 0 tokens is one stage that spends nothing (the free 50x every player starts with).
// With the mirror, the first token goes to the mirror: the stages are those of one token
// fewer, each spending one extra token.
// With staged boosts off (staged = false) the player boosts once with all their tokens.
function boostStages(player, staged) {
    const total = player.tokens;
    const mirror = player.flags.needsMirror ? Math.min(1, total) : 0;
    const boostTokens = total - mirror;
    let steps;
    if (!staged || !(boostTokens > 0 && boostTokens <= 12)) steps = [boostTokens]; // (also a broken token count: never fires)
    else if (boostTokens <= 2) steps = [boostTokens];
    else if (boostTokens === 3) steps = [2, 3];
    else if (boostTokens <= 7) steps = range(4, boostTokens);
    else if (boostTokens <= 11) steps = [4, ...range(8, boostTokens)];
    else steps = [4, 12];
    return steps.map(k => ({ spent: mirror + k, mult: calcBoostMult(k) }));
}

function range(from, to) {
    const out = [];
    for (let i = from; i <= to; i++) out.push(i);
    return out;
}

// Before a run: every player's stages, none fired yet
function resetBoostPlans(players, simConfig) {
    players.forEach(player => {
        player.boostPlan = {
            stages: boostStages(player, simConfig.stagedBoosts !== false),
            next: 0,
            fired: [],      // { t, mult } for each step that went off, shown in the results table
            skipped: [],    // multipliers of steps dropped because habs filled first
            stoppedAt: null, // when that happened
            stopReason: ''   // 'Habs full', or 'Shipping capped' (early swap)
        };
    });
}

const boostDone = player => player.boostPlan.next >= player.boostPlan.stages.length;

// Tokens the player's next stage still needs
function nextStageCost(player) {
    const { stages, next } = player.boostPlan;
    return stages[next].spent - (next > 0 ? stages[next - 1].spent : 0);
}

// The player whose next stage is up: the first in boost order with stages left.
// Players boost one at a time: the next player starts only once the one before has
// fired all their stages, or reached max habs partway through (which ends their
// stages). During the join delay only creators can act, so a non-creator in line
// holds up everyone after them.
function boostCandidates(players, isActive) {
    const player = players.find(p => !boostDone(p));
    return player && isActive(player) ? [player] : [];
}

// Fires every boost stage that can go now. canAfford(cost) says whether the coop has
// that many unspent tokens. A settled player (habs full) stops: one who hasn't started
// is skipped without spending tokens, one partway through spends no more, and the next
// player takes over. maxEvents limits how many stages fire (the one-second loop allows
// one per second with staged boosts off, as it always did).
function fireBoostStages(players, boost, t, { isActive, canAfford, duration, maxEvents = Infinity }) {
    let fired = 0;
    let again = true;
    while (again && fired < maxEvents) {
        again = false;
        for (const player of boostCandidates(players, isActive)) {
            const plan = player.boostPlan;
            const starting = plan.next === 0;
            if (player.isSettled()) {
                if (!starting) {
                    plan.skipped = plan.stages.slice(plan.next).map(stage => stage.mult);
                    plan.stoppedAt = t;
                    plan.stopReason = player.flags.maxHab ? 'Habs full' : 'Shipping capped';
                }
                plan.next = plan.stages.length;
                if (starting) {
                    player.stats.timeToBoost = duration; // never boosted
                    boost.numBoosting++;
                    fired++;
                }
                // Next player's turn (stopping partway costs no event)
                again = true;
                break;
            }
            const cost = nextStageCost(player);
            if (!canAfford(cost)) continue;
            boost.tokensUsed += cost;
            player.stats.boostMult = plan.stages[plan.next].mult;
            plan.fired.push({ t, mult: plan.stages[plan.next].mult });
            if (starting) {
                player.stats.timeToBoost = t;
                boost.numBoosting++;
            }
            plan.next++;
            fired++;
            again = true;
            break;
        }
    }
    boost.allBoosting = players.every(boostDone);
}

function convertUnits(parameter, units) {
    let mult;
    switch (units) {
        case 'seconds':
            mult = 1;
            break;
        case 'minutes':
            mult = 60;
            break;
        case 'hours':
            mult = 60 * 60;
            break;
        case 'days':
            mult = 60 * 60 * 24;
            break;
        case 'T':
            mult = 1e12;
            break;
        case 'q':
            mult = 1e15;
            break;
        case 'Q':
            mult = 1e18;
            break;
        // Add other cases for different categories if needed
        default:
            mult = 1;
    }

    return parameter * mult;
}

function calcIHR(player) {
    let ihr, slotItem, colleggtibleIHRMult, teMult;
    ihr = 7440;
    // Get selected arti's
    for (let i = 5; i <= 8; i++) {
        const name = slotValue(player, i);
        slotItem = itemLists[i + 1].find(item => item.name === name);
        // Multiply ihr
        ihr *= (slotItem.ihrMult * Math.pow(1.04, slotItem.slots));
    }
    // Get Modifier
    if (settingValue('modifierType') === 'IHR') {
        ihr *= state.settings.modifierMult;
    }
    // add colleggtible
    colleggtibleIHRMult = player.colleggtibles ? 1.05 : 1;
    ihr *= colleggtibleIHRMult;
    // add TE
    teMult = Math.pow(1.01, player.te);
    ihr *= teMult;

    return Math.floor(ihr);
}

// IHR after the IHR set is swapped out: no chalice/monocle/life stones,
// but modifierMult, colleggtible and TE still apply.
function calcIHRLaySet(player) {
    let ihrLay = 7440;
    if (settingValue('modifierType') === 'IHR') {
        ihrLay *= state.settings.modifierMult;
    }
    ihrLay *= player.colleggtibles ? 1.05 : 1;
    ihrLay *= Math.pow(1.01, player.te);
    return Math.floor(ihrLay);
}

function calcRateSIABRemoved(players) {
    let totalDeflectorPercent, layRate, shipRate, totalSlotsAvailable;

    // First, get everyone's deflector total
    totalDeflectorPercent = 0;
    players.forEach(player => {
        totalDeflectorPercent += player.stats.deflectorPercent;
    });

    // Update Rates
    players.forEach(player => {
        layRate = player.stats.chickens * player.rates.baseLayRate;
        shipRate = player.rates.baseShipRate;
        totalSlotsAvailable = 0;
        const atMaxHab = player.stats.maxChickens === player.stats.chickens;
        // Early-swapped player below habsize: tops up to the new set's target (below)
        const topUp = !atMaxHab && player.flags.swapped;
        const onLaySet = atMaxHab || player.flags.swapped;
        let numTach, numQuant;
        if (onLaySet) {
            for (let i = 0; i <= 3; i++) {
                // Remove SIAB
                if (player.artifacts[i].siabPercent > 0) {
                    player.artifacts[i] = itemLists[i + 1][0];
                    // Gusset replaced, Max chickens instantly
                    if (i === 3) {
                        // *= x.habSpaceMult;
                        if (atMaxHab) {
                            player.stats.chickens *= player.artifacts[i].habSpaceMult;
                            layRate *= player.artifacts[i].habSpaceMult;
                        }
                        player.stats.maxChickens *= player.artifacts[i].habSpaceMult;
                    }
                }
                layRate *= player.artifacts[i].layRateMult;
                shipRate *= player.artifacts[i].shipRateMult;
                totalSlotsAvailable += player.artifacts[i].slots;
            }
        }

        layRate *= (1 + (totalDeflectorPercent - player.stats.deflectorPercent) / 100);
        [layRate, shipRate, numTach, numQuant] = optimizeStones(layRate, shipRate, totalSlotsAvailable);

        if (topUp) {
            // Same "chickens appear instantly" assumption as the gusset case above:
            // hatch up to what the new set needs to stay shipping-capped.
            player.stats.otherDeflectorPercent = totalDeflectorPercent - player.stats.deflectorPercent;
            player.updateSwapTarget();
            player.stats.chickens = Math.max(player.stats.chickens, player.stats.chickensNeeded);
            ({ layRate: layRate, shipRate: shipRate, numTach, numQuant } = player.calcLaySetRates(player.stats.chickens));
        }

        player.rates.layRate = layRate;
        player.rates.shipRate = shipRate;
        player.rates.deliveryRate = Math.min(layRate, shipRate);
        // Stones only apply on the lay-rate set; null means the table shows no stone count
        player.stats.numTach = onLaySet ? numTach : null;
        player.stats.numQuant = onLaySet ? numQuant : null;

    });
    // Define base rates


    totalDeflectorPercent = 0;
}



function calcRate(playerIndex, chickens, players) {
    let layRate, shipRate, totalDeflectorPercent, totalSlotsAvailable, numTach, numQuant;
    layRate = chickens * players[playerIndex].rates.baseLayRate; // eggs/hr
    shipRate = players[playerIndex].rates.baseShipRate;
    totalDeflectorPercent = 0;
    totalSlotsAvailable = 0;
    const useLaySet = players[playerIndex].flags.swapped || players[playerIndex].stats.maxChickens === chickens;
    if (useLaySet) {
        for (let i = 0; i <= 3; i++) {
            layRate *= players[playerIndex].artifacts[i].layRateMult;
            shipRate *= players[playerIndex].artifacts[i].shipRateMult;
            totalSlotsAvailable += players[playerIndex].artifacts[i].slots;
        }
    }


    // Get everyones deflectors
    for (let i = 0; i < players.length; i++) {
        if (i !== playerIndex) {
            totalDeflectorPercent += players[i].stats.deflectorPercent;
        }
    }
    layRate *= (1 + totalDeflectorPercent / 100);
    if (useLaySet) {
        [layRate, shipRate, numTach, numQuant] = optimizeStones(layRate, shipRate, totalSlotsAvailable);
    }
    // Update player class
    players[playerIndex].rates.layRate = layRate;
    players[playerIndex].rates.shipRate = shipRate;
    players[playerIndex].rates.deliveryRate = Math.min(layRate, shipRate);
    players[playerIndex].stats.chickens = chickens;
    // Stones only apply on the lay-rate set; null means the table shows no stone count
    players[playerIndex].stats.numTach = useLaySet ? numTach : null;
    players[playerIndex].stats.numQuant = useLaySet ? numQuant : null;
}

function optimizeStones(layRate, shipRate, totalSlots) {
    let numTach = 0;
    let numQuant = 0;
    for (let i = 0; i < totalSlots; i++) {
        if (layRate < shipRate) {
            layRate *= 1.05;
            numTach++;
        }
        else {
            shipRate *= 1.05;
            numQuant++;
        }
    }
    return [layRate, shipRate, numTach, numQuant];
}

function calcBoostMult(tokens) {
    let mult;
    switch (tokens) {
        case 1:
            mult = (4 * 10) * (2);
            break;
        case 2:
            mult = (100 + 4 * 10);
            break;
        case 3:
            mult = (100 + 3 * 10) * (2);
            break;
        case 4:
            mult = (1000 + 4 * 10);
            break;
        case 5:
            mult = (1000 + 3 * 10) * (2);
            break;
        case 6:
            mult = (1000 + 2 * 10) * (2 + 2);
            break;
        case 7:
            mult = (1000 + 10) * (2 + 2 + 2);
            break;
        case 8:
            mult = (1000 + 3 * 10) * (10);
            break;
        case 9:
            mult = (1000 + 2 * 10) * (10 + 2);
            break;
        case 10:
            mult = (1000 + 10) * (10 + 2 + 2);
            break;
        case 11:
            mult = (1000) * (10 + 2 + 2 + 2);
            break;
        case 12:
            mult = (1000 + 3 * 10) * (50);
            break;
        // Add other cases for different categories if needed
        default:
            mult = 50;
    }


    return mult;
}

// Dark/Light Mode Toggle
document.getElementById('modeToggle').addEventListener('change', (event) => {
    if (event.target.checked) {
        document.body.classList.add('dark-mode');
        document.body.classList.remove('light-mode');
    } else {
        document.body.classList.remove('dark-mode');
        document.body.classList.add('light-mode');
    }
});

// Enable dark mode by default on page load
document.addEventListener('DOMContentLoaded', () => {
    document.body.classList.add('dark-mode');
    document.getElementById('modeToggle').checked = true;
});

// singleStr = crtToggle tokenValueMaxed GGToggle eggUnit durUnit mod-name cxpToggle
// singleStr2 = 1 Mirror Collegg Sink Creator artifacts
// data = singleStr crttime minPerTokenGift duration targetEggs tokenTimer modifiers numPlayers btvTarget {name playerTokens TE singleStr2}

// Writes the share link's two data parts from the list (players and settings).
// Returns [data, data2, compressedNames]. `tokens` overrides each player's tokens (the
// optimizer uses it for its best-result link).
function encodeState(state, { tokens: overrideTokens = null } = {}) {

    const SEPARATOR = '-';
    const data = [];
    const data2 = [];
    const singleStr = [];
    const singleStr2 = [];

    const st = state.settings;
    singleStr.push(convertBool(st.chickenRunsMaxed));
    singleStr.push(convertBool(st.tokenValueMaxed));
    singleStr.push(convertBool(st.generousGifts));
    singleStr.push(st.eggUnit);
    singleStr.push(st.durUnit);
    singleStr.push(st.modifierType);
    singleStr.push(convertBool(st.newRuns));

    data.push(singleStr.join(''));

    data.push(convertString(st.joinDelay));
    data.push(convertString(st.minPerTokenGift));
    data.push(convertString(st.duration));
    data.push(convertString(st.targetEggs));
    data.push(convertString(st.tokenTimer));
    data.push(convertString(st.modifierMult));

    const numPlayers = String(state.players.length);
    data.push(numPlayers);

    data.push(convertString(st.btvTarget));

    const orderedPlayers = state.players;

    // -------- detect prefix compression --------

    const names = orderedPlayers.map(p => p.name);

    let useCompressedNames = false;
    let prefix = '';
    let startIndex = 0;

    const match = names[0].match(/^(.+?)\s*(\d+)$/);

    if (match) {

        prefix = match[1];
        startIndex = parseInt(match[2]);

        let valid = true;

        for (let i = 0; i < names.length; i++) {

            const m = names[i].match(/^(.+?)\s*(\d+)$/);

            if (!m || m[1] !== prefix || parseInt(m[2]) !== startIndex + i) {
                valid = false;
                break;
            }
        }

        if (valid) {

            useCompressedNames = true;
            data.unshift(`${prefix}|${startIndex}`);
        }
    }

    // -------- build player structures --------

    const players = [];

    for (let i = 0; i < numPlayers; i++) {

        const p = orderedPlayers[i];

        const tokens = Array.isArray(overrideTokens)
            ? overrideTokens[i]
            : remDash(p.tokens);

        const te = remDash(p.te);

        const bits = [];

        bits.push(convertBool(p.mirror));
        bits.push(convertBool(p.colleggtibles));
        bits.push(convertBool(p.sink));
        bits.push(convertBool(p.creator));

        // Write boosted set in OLD order: Metro(2), Comp(3), Gusset(4), Defl(1)
        // Write IHR set in OLD order: Chal(8), Monocle(7), IHRDefl(5), IHRSIAB(6)
        // This keeps URLs identical to old site for full backwards compatibility.
        for (let j of [2, 3, 4, 1, 8, 7, 5, 6]) {
            const idx = p.items[j - 1];
            bits.push(idx < 10 ? '0' + idx : idx);
        }

        players.push({
            tokens,
            te,
            bits: bits.join('')
        });
    }

    // -------- group identical players --------

    const groups = [];

    let i = 0;

    while (i < players.length) {

        const ref = players[i];
        let count = 1;

        while (
            i + count < players.length &&
            players[i + count].tokens === ref.tokens &&
            players[i + count].te === ref.te &&
            players[i + count].bits === ref.bits
        ) {
            count++;
        }

        groups.push({
            count,
            tokens: ref.tokens,
            te: ref.te,
            bits: ref.bits
        });

        i += count;
    }

    // -------- write grouped tokens/TE --------
    if (useCompressedNames) {
        groups.forEach(g => {
            data.push(g.count);
            data.push(g.tokens);
            data.push(g.te);
        });
    } else {
        for (let i = 0; i < numPlayers; i++) {

            const p = orderedPlayers[i];

            const name = remDash(p.name);

            const tokens = Array.isArray(overrideTokens)
                ? overrideTokens[i]
                : remDash(p.tokens);

            const te = remDash(p.te);

            data.push(name);
            data.push(tokens);
            data.push(te);
        }
    }

    // -------- build grouped bitstream --------

    singleStr2.push('1');

    if (useCompressedNames) {

        groups.forEach(g => {
            singleStr2.push(g.bits);
        });

    } else {

        players.forEach(p => {
            singleStr2.push(p.bits);
        });

    }

    data2.push(chunk16(singleStr2.join('')));

    return [data.join(SEPARATOR), data2.join(SEPARATOR), useCompressedNames];
}
// Function to gather all input data

function chunk16(x) {
    let y, n, tmp;
    y = '';
    if (x.length < 16)
        return base62.encode(parseInt(x));
    else {
        n = Math.floor(x.length / 15);
        for (let i = 0; i < n; i++) {
            // 8 is needed to force all chunks of 16 to length of base64=9
            tmp = '8' + x.slice(i * 15, 15 + i * 15);
            y += base62.encode(parseInt(tmp));
        }
        tmp = x.slice(n * 15);

        y += base62.encode(parseInt('8' + tmp));
    }
    return y;
}

// ─── SLOT ORDER REMAP ────────────────────────────────────────────────────────
// All URLs saved before this change encoded slots in the old display order.
// This function remaps the 8 two-char slot values in a player's bit string so
// that old URLs load with the correct artifacts in the new slot positions.
//
// Boosted set:  old [metronome][comp][gusset][defl]  → new [defl][metronome][comp][gusset]
// IHR set:      old [chal][monocle][ihrDeflector][ihrSIAB] → new [ihrDeflector][ihrSIAB][monocle][chal]
//
// IMPORTANT — VERSION BUMP REMINDER:
// When currentURLEncodeVer is bumped (e.g. to 'v-6'), new URLs will already be
// saved in the new slot order. Add a version guard here so the remap is only
// applied to old versions (v-1 through v-5), e.g.:
//   if (ver === 'v-6') return bits;   ← skip remap for new URLs
//
// Until then, urlWrittenByNewSite (sessionStorage flag) is used to skip the
// remap when the URL was written by this version of the site.
// ─────────────────────────────────────────────────────────────────────────────
function remapSlotOrder(bits, b) {
    // Boosted set (4 slots × 2 chars each, starting at b)
    const metronomeBits = bits.slice(b + 0, b + 2);
    const compassBits = bits.slice(b + 2, b + 4);
    const gussetBits = bits.slice(b + 4, b + 6);
    const deflectorBits = bits.slice(b + 6, b + 8);

    // IHR set (next 4 slots × 2 chars, starting at b+8)
    const chaliceBits = bits.slice(b + 8, b + 10);
    const monocleBits = bits.slice(b + 10, b + 12);
    const ihrDeflectorBits = bits.slice(b + 12, b + 14);
    const ihrSIABBits = bits.slice(b + 14, b + 16);

    return (
        bits.slice(0, b) +
        // Boosted set: new order deflector, metronome, compass, gusset
        deflectorBits + metronomeBits + compassBits + gussetBits +
        // IHR set: new order deflector, SIAB, monocle, chalice
        ihrDeflectorBits + ihrSIABBits + monocleBits + chaliceBits +
        bits.slice(b + 16)
    );
}

function unchunk16(x) {
    let y, len, n, tmp;
    y = '';
    len = 9;
    if (x.length < 10)
        return base62.decode(x).toString();
    else {
        n = Math.floor(x.length / len);
        for (let i = 0; i < n; i++) {
            // Convert back to integer, remove the first '8'
            y += base62.decode(x.slice(i * len, len + i * len)).toString().slice(1);
        }
        tmp = x.slice(n * len, x.length);
        // Convert back to integer, remove the first '8'
        y += base62.decode(tmp).toString().slice(1);
    }
    return y;
}



// Reads a share link's two data parts into the list (players and settings), for every
// link version (v-1 to v-5, v_5). Players are written as they are
// read, so a link that fails part-way keeps the players read up to that point.
function decodeState(data, data2, ver) {

    data2 = unchunk16(data2);
    data = data.split('-');

    const useCompressedNames = (ver[1] === '_');

    let prefix = '';
    let startIndex = 0;

    if (useCompressedNames) {
        const parts = data[0].split('|');
        prefix = parts[0];
        startIndex = parseInt(parts[1]);
    }

    let offset = useCompressedNames ? 1 : 0;


    const singleStr = data[offset].split('');

    setSetting('chickenRunsMaxed', convertBoolBack(singleStr[0]));
    setSetting('tokenValueMaxed', convertBoolBack(singleStr[1]));
    setSetting('generousGifts', convertBoolBack(singleStr[2]));
    setSetting('eggUnit', convertStringBack(singleStr[3]));
    setSetting('durUnit', convertStringBack(singleStr[4]));
    setSetting('modifierType', convertStringBack(singleStr[5]));

    let factor = 60;

    if (ver === 'v-5' || ver === 'v_5') {
        setSetting('newRuns', convertBoolBack(singleStr[6]));
        factor = 1;
    }

    setSetting('joinDelay', convertStringBack(data[offset + 1]) * factor);
    setSetting('minPerTokenGift', convertStringBack(data[offset + 2]));
    setSetting('duration', convertStringBack(data[offset + 3]));
    setSetting('targetEggs', convertStringBack(data[offset + 4]));
    setSetting('tokenTimer', convertStringBack(data[offset + 5]));
    setSetting('modifierMult', convertStringBack(data[offset + 6]));

    const numPlayers = convertStringBack(data[offset + 7]);
    document.getElementById('numPlayers').value = numPlayers;

    let cnt = offset + 8;

    if (ver !== 'v-1') {
        setSetting('btvTarget', convertStringBack(data[cnt]));
        cnt++;
    }

    generatePlayers(undefined, { run: false }); // the caller runs the sim once loading is done

    // ------------------------------------------------
    // Build player groups from DATA
    // ------------------------------------------------

    const playerGroups = [];
    let totalPlayers = 0;

    if (useCompressedNames) {

        while (totalPlayers < numPlayers) {

            const count = parseInt(data[cnt]);
            const tokens = addDash(data[cnt + 1]);
            const te = addDash(data[cnt + 2]);

            playerGroups.push({ count, tokens, te });

            totalPlayers += count;
            cnt += 3;
        }

    } else {

        for (let i = 0; i < numPlayers; i++) {

            const rawName = data[cnt]; cnt++;

            const name = rawName ? addDash(rawName) : "";
            const tokens = addDash(data[cnt]); cnt++;

            let te = '';
            if (ver === 'v-4' || ver === 'v-5') {
                te = addDash(data[cnt]);
                cnt++;
            }

            playerGroups.push({
                count: 1,
                name,
                tokens,
                te
            });
        }
    }

    // ------------------------------------------------
    // Read grouped bit patterns from DATA2
    // ------------------------------------------------

    let bitIndex = 1;
    const bitPatterns = [];

    playerGroups.forEach(() => {

        const bits = data2.slice(bitIndex, bitIndex + 20);
        bitIndex += 20;

        bitPatterns.push(bits);

    });

    // ------------------------------------------------
    // Populate players
    // ------------------------------------------------

    let playerIndex = 0;

    playerGroups.forEach((group, gIndex) => {

        const bits = bitPatterns[gIndex];

        for (let n = 0; n < group.count; n++) {

            const i = playerIndex;
            let b = 0;

            // Player name
            if (useCompressedNames) {
                setPlayerField(i, 'name', prefix + ' ' + (startIndex + i));
            } else {
                setPlayerField(i, 'name', group.name);
            }

            // Tokens
            setPlayerField(i, 'tokens', group.tokens);

            // TE
            if (ver === 'v-4' || ver === 'v-5' || ver === 'v_4' || ver === 'v_5') {
                setPlayerField(i, 'te', group.te);
            }

            // Booleans
            setPlayerField(i, 'mirror', convertBoolBack(bits[b])); b++;
            setPlayerField(i, 'colleggtibles', convertBoolBack(bits[b])); b++;

            if (ver !== 'v-1') {

                setPlayerField(i, 'sink', convertBoolBack(bits[b])); b++;

                if (ver !== 'v-2') {
                    setPlayerField(i, 'creator', convertBoolBack(bits[b])); b++;
                }
            }

            // Items
            // Remap boosted-set slot order for all saved URLs (v-1 through v-5):
            // Old order: Metro, Compass, Gusset, Defl  (bits b..b+7)
            // New order: Defl,  Metro,   Compass, Gusset
            // Also remaps IHR set: old [Chal][Monocle][IHRDefl][IHRSIAB]
            //                      new [IHRDefl][IHRSIAB][Monocle][Chal]
            // See remapSlotOrder() for version bump instructions.
            const remappedBits = remapSlotOrder(bits, b);
            for (let j = 1; j <= 8; j++) {

                setSlot(i, j, parseInt(remappedBits.slice(b, b + 2)));
                b += 2;
            }

            // Players were created before these values were applied, so their link
            // state has to be recomputed from what actually loaded.
            refreshLinkStateFromSelections(i);

            playerIndex++;
        }

    });

    writeResultNames();
}

function writeResultNames() {
    let name;
    const table = document.getElementById('playersTable');
    const rows = table.getElementsByTagName('tr');
    for (let i = 0; i < rows.length - 1; i++) { // Skip header row
        name = state.players[i].name;
        const cells = rows[i + 1].getElementsByTagName('td');
        cells[0].textContent = name; // Update player name in table
    }
}

function convertBool(bool) {
    return bool ? 1 : 0;
}

function convertBoolBack(val) {
    return Number(val) === 1; // val is a link character, '0' or '1'
}
function convertString(data) {
    return data.toString().replace(/\./g, 'p');
}

function convertStringBack(data) {
    return data.replace('p', '.');
}

function remDash(data) {
    return data.toString().replace('-', 'axJEFi');
}

function addDash(data) {
    return data.replace('axJEFi', '-');
}




// Function to convert data to base64 string
function dataToBase64(data, data2) {
    let dataB64, dataEncoded;
    dataB64 = btoa(encodeURIComponent(data));
    // Remove all '=' as they often occur many times
    dataB64 = dataB64.split('=');
    dataEncoded = dataB64[0] + "=" + data2;
    return dataEncoded;
}

// Function to decode base64 string to data
function base64ToData(base64) {
    return decodeURIComponent(atob(base64));
}

// Function to update the URL with the base64 data
function updateUrlWithBase64(base64Data) {
    let newUrl = `${window.location.origin}${window.location.pathname}?data=${base64Data}`;

    if (coopNameFromURL) {
        const coopEncoded = btoa(encodeURIComponent(coopNameFromURL)).replace(/=+$/, '');
        newUrl += `&c=${coopEncoded}`;
    }
    // Keep a non-default engine choice on reload (not part of the share link).
    // TODO (2026-12-30): remove along with the ?engine=second page option (see simEngine).
    if (simEngine !== DEFAULT_SIM_ENGINE && !window.simEngineOverride) newUrl += `&engine=${simEngine}`;

    window.history.replaceState({}, '', newUrl);

}


function resetContractHeader() {

    if (!coopNameFromBot) return;

    const contractInput = document.getElementById("contractNameInput");

    contractInput.value = "";
    coopNameFromBot = false;
    coopNameFromURL = null;

    const params = new URLSearchParams(window.location.search);

    if (params.has("c")) {
        params.delete("c");

        const newUrl =
            window.location.origin +
            window.location.pathname +
            (params.toString() ? "?" + params.toString() : "");

        history.replaceState(null, "", newUrl);
    }
}

document.getElementById("contractNameInput")
    .addEventListener("input", (e) => {

        const name = e.target.value.trim();
        const params = new URLSearchParams(window.location.search);

        if (name) {
            const coopEncoded = btoa(encodeURIComponent(name)).replace(/=+$/, '');
            params.set("c", coopEncoded);
            coopNameFromURL = name;
        } else {

            params.delete("c");

        }
        const newUrl = `${window.location.pathname}?${params.toString()}`;
        history.replaceState(null, "", newUrl);


        coopNameFromBot = false;
    });

const contractInputs = [
    "duration",
    "durUnit",
    "targetEggAmount",
    "eggUnit",
    "tokenTimer",
    "modifiers",
    "mod-name",
    "numPlayers"
];

contractInputs.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;

    el.addEventListener("change", resetContractHeader);
    el.addEventListener("input", resetContractHeader);
});

function loadDataFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const base64Data = params.get('data');
    const coopNameEncoded = params.get('c');

    if (coopNameEncoded) {
        try {
            coopNameFromURL = decodeURIComponent(atob(coopNameEncoded));
        } catch {
            coopNameFromURL = coopNameEncoded;
        }
        const contractInput = document.getElementById("contractNameInput");
        contractInput.value = coopNameFromURL;

        coopNameFromBot = true;
    }


    // Each path below runs the sim once, in applyNewRuns()
    if (!base64Data) {
        generatePlayers(undefined, { run: false });
        applyNewRuns();
        return;
    }

    // Extract version: first 3 chars
    const ver = base64Data.slice(0, 3);
    const supportedVersions = ['v-1', 'v-2', 'v-3', 'v-4', 'v-5', 'v_5'];

    if (!supportedVersions.includes(ver)) {
        document.getElementById('urlErrorBar').style.display = 'block';
        generatePlayers(undefined, { run: false });
        applyNewRuns();
        return;
    }

    // Extract the encoded portion
    const encodedPart = base64Data.slice(3);

    // Split on '=' (your existing delimiter)
    const splitData = encodedPart.split('=');

    let datap, data2p;

    // A link that isn't valid base64 (or doesn't decode) shows the error bar too
    try {
        splitData.forEach((dat, index) => {
            if (index === 0) {
                datap = base64ToData(dat);
            }
            if (index === splitData.length - 1) {
                data2p = dat;
            }
        });

        decodeState(datap, data2p, ver);
    } catch (e) {
        document.getElementById('urlErrorBar').style.display = 'block';
        console.error('URL parse error:', e);
        generatePlayers(undefined, { run: false });
    }

    // Handle any post-load logic. A link with an artifact that doesn't exist only fails
    // here, in the first run, so show the error bar for that too.
    try {
        applyNewRuns();
    } catch (e) {
        document.getElementById('urlErrorBar').style.display = 'block';
        console.error('URL parse error:', e);
    }
}

// Load data from URL if available

// Load data from URL on page load
loadDataFromUrl();


function setColor(element) {
    if (element.value[2] === 'L') {
        element.style.backgroundColor = '#fef941';
        element.style.color = '#333';
        return;
    }
    if (element.value[2] === 'E') {
        element.style.backgroundColor = '#fa40fc';
        element.style.color = '#f4f4f4';
        return;
    }
    if (element.value[2] === 'R') {
        element.style.backgroundColor = '#9de9ff';
        element.style.color = '#333';
        return;
    }
    if (element.value[2] === 'C' || element.value[2] === 'S' || element.value[2] === 'p') {
        element.style.backgroundColor = '#555';
        element.style.color = '#f4f4f4';
        return;
    }
    return;
}


// Returns the item slot (2,3,4) that currently has a SIAB selected, or null
function getBoostedSIABSlot(playerIndex) {
    const player = state.players[playerIndex];
    for (let j = 2; j <= 4; j++) {
        if (slotValue(player, j).includes('SIAB')) return j;
    }
    return null;
}

// Returns the slot the SIAB link applies to. Normally that is whichever boosted
// slot currently holds a SIAB, but if that slot has been set to 'Empty' we fall
// back to the remembered slot so the pair stays linked across an Empty selection.
function getLinkedSIABSlot(playerIndex) {
    const player = state.players[playerIndex];
    const live = getBoostedSIABSlot(playerIndex);
    if (live) {
        player.siabSlotMemo = live;
        return live;
    }
    const memo = player.siabSlotMemo;
    if (memo) {
        if (slotValue(player, memo) === EMPTY_ITEM) return memo;
        player.siabSlotMemo = null;
    }
    return null;
}

function syncSIAB(playerIndex, source) {
    const player = state.players[playerIndex];
    if (!player.siabLinked) return;
    const siabSlot = getLinkedSIABSlot(playerIndex);
    if (!siabSlot) return;

    const fromSlot = source === 'boosted' ? siabSlot : 6;
    const toSlot = source === 'boosted' ? 6 : siabSlot;
    const fromValue = slotValue(player, fromSlot);
    const toOptions = slotList(toSlot);

    // 'Empty' propagates as 'Empty'; anything else matches on grade (T4L → T4L SIAB).
    const match = fromValue === EMPTY_ITEM
        ? toOptions.findIndex(o => o.name === EMPTY_ITEM)
        : toOptions.findIndex(o => o.name.startsWith(fromValue.split(' ')[0]) && o.name.includes('SIAB'));

    // No counterpart in the other list (e.g. a T3C SIAB, or '2 Slot') — leave it alone
    // rather than dragging the other slot to an unrelated entry.
    if (match < 0) return;
    setSlot(playerIndex, toSlot, match);
    if (source === 'ihr') updateSIABLinkVisibility(playerIndex);
}

function updateSIABLinkVisibility(playerIndex) {
    const siabSlot = getLinkedSIABSlot(playerIndex);
    // Only the slot holding the SIAB shows its link button
    state.players[playerIndex].siabVisibleSlot = siabSlot || null;
    // If no SIAB selected (and none remembered), disable syncing
    if (!siabSlot) state.players[playerIndex].siabLinked = false;
}

// Handles a change to one of the boosted slots (items 2-4): keeps the SIAB link
// state, the link button and the IHR SIAB slot in step with the new selection.
function handleBoostedSlotChange(playerIndex, slot) {
    const player = state.players[playerIndex];
    const value = slotValue(player, slot);
    const isSIAB = value.includes('SIAB');
    const isEmpty = value === EMPTY_ITEM;

    if (isSIAB) {
        state.players[playerIndex].siabSlotMemo = slot;
    } else if (!isEmpty && state.players[playerIndex].siabSlotMemo === slot) {
        // The SIAB slot was given some other artifact — the link no longer applies.
        state.players[playerIndex].siabSlotMemo = null;
    }

    // Clearing the SIAB slot to 'Empty' must not silently drop the link: push the
    // Empty through to the IHR SIAB slot and keep the pair linked, so selecting a
    // SIAB again later re-syncs both sides.
    const clearingLinkedSlot = state.players[playerIndex].siabLinked && isEmpty && state.players[playerIndex].siabSlotMemo === slot;

    updateSIABLinkVisibility(playerIndex);

    if (clearingLinkedSlot) {
        state.players[playerIndex].siabLinked = true;
        syncSIAB(playerIndex, 'boosted');
        return;
    }

    if (!isSIAB) return;

    // Only re-enable link if it hasn't been explicitly unlinked by the user.
    // siabLinked is false either because: (a) user clicked unlink, or
    // (b) no SIAB was previously selected (cleared by updateSIABLinkVisibility).
    // We distinguish by the link buttons, which show 🔓 only after an unlink.
    if (!player.siabButtonLinked) return;

    player.siabLinked = true;
    player.siabButtonLinked = true;
    syncSIAB(playerIndex, 'boosted');
}

// SIAB link button clicked (any of the player's three)
function toggleSIABLink(playerIndex) {
    const player = state.players[playerIndex];
    player.siabLinked = !player.siabLinked;
    player.siabButtonLinked = player.siabLinked; // all of the player's SIAB buttons
    if (player.siabLinked) syncSIAB(playerIndex, 'boosted');
}

function syncDeflector(playerIndex, source) {
    const player = state.players[playerIndex];
    if (!player.deflectorLinked) return;

    // Match by option name, NOT index: the two deflector lists are not index-aligned.
    // itemsIHRDeflector carries an extra '2 Slot' entry, so from '3 Slot' onward the indices
    // are off by one ('Empty' is 9 in one list and 10 in the other).
    const toSlot = source === 1 ? 5 : 1;
    const fromValue = slotValue(player, source);
    const match = slotList(toSlot).findIndex(o => o.name === fromValue);
    // '2 Slot' has no counterpart in the boosted list — leave the other slot as it is
    // instead of blanking it out or landing on an unrelated entry.
    if (match < 0) return;
    setSlot(playerIndex, toSlot, match);
}

// Sets what all of a player's SIAB link buttons show (render() paints them).
function setSIABLinkButtonState(playerIndex, linked) {
    state.players[playerIndex].siabButtonLinked = linked;
}

// Recomputes link state from what is actually selected. Needed after a URL load:
// players are created with default link state before the link's artifacts are applied,
// so without this a saved link comes back with stale link state. A saved
// URL may hold deliberately mismatched slots (a '2 Slot' IHR defl next to a T4L
// boosted defl, say), and those must not be silently re-linked and then clobbered
// the first time the user touches a dropdown.
function refreshLinkStateFromSelections(playerIndex) {
    const player = state.players[playerIndex];
    player.deflectorLinked = slotValue(player, 1) === slotValue(player, 5);

    const siabSlot = getBoostedSIABSlot(playerIndex);
    if (siabSlot) {
        player.siabSlotMemo = siabSlot;
        // Linked only if both sides already agree on grade (e.g. T4E / T4E).
        player.siabLinked = slotValue(player, siabSlot).split(' ')[0] === slotValue(player, 6).split(' ')[0];
    } else {
        player.siabSlotMemo = null;
        player.siabLinked = false;
    }
    setSIABLinkButtonState(playerIndex, player.siabLinked);
    updateSIABLinkVisibility(playerIndex);
}

// Deflector link button clicked
function toggleDeflectorLink(playerIndex) {
    const player = state.players[playerIndex];
    player.deflectorLinked = !player.deflectorLinked;
    if (player.deflectorLinked) syncDeflector(playerIndex, 1);
}

// Each contract setting re-runs the sim when it changes (the coop-size box resizes the
// coop; New Runs also shows/hides the Old Runs-only rows)
function wireContractSettings() {
    document.getElementById('crtToggle').onchange = () => updateResults();
    document.getElementById('tokenToggle').onchange = () => updateResults();
    document.getElementById('GGToggle').onchange = () => updateResults();
    document.getElementById('earlySwapToggle').onchange = () => updateResults();
    document.getElementById('crttime').onchange = () => updateResults();
    document.getElementById('mpft').onchange = () => updateResults();
    document.getElementById('duration').onchange = () => updateResults();
    document.getElementById('durUnit').onchange = () => updateResults();
    document.getElementById('targetEggAmount').onchange = () => updateResults();
    document.getElementById('eggUnit').onchange = () => updateResults();
    document.getElementById('tokenTimer').onchange = () => updateResults();
    document.getElementById('modifiers').onchange = () => updateResults();
    document.getElementById('mod-name').onchange = () => updateResults();
    document.getElementById('numPlayers').onchange = () => generatePlayers();
    document.getElementById('btvTarget').onchange = () => updateResults();
    document.getElementById('cxpToggle').onchange = () => applyNewRuns();
}
wireContractSettings();

// ─── PLAYER ROW EVENTS ────────────────────────────────────────────────────
// One listener per event type on #playersContainer. Each finds the player the event
// came from through its row's data-player-id, writes the change to the list, and
// redraws and re-runs as needed.
const playersContainerEl = document.getElementById('playersContainer');

function rowPosition(el) {
    const row = el.closest('.player');
    if (!row || row.parentNode !== playersContainerEl) return -1;
    const id = +row.dataset.playerId;
    return state.players.findIndex(p => p.id === id);
}

playersContainerEl.addEventListener('click', e => {
    const ctl = e.target.closest('[data-action]');
    if (!ctl || !playersContainerEl.contains(ctl)) return;
    const p = rowPosition(ctl);
    if (p < 0) return;
    switch (ctl.dataset.action) {
        case 'up': movePlayerUp(p); break;
        case 'down': movePlayerDown(p); break;
        // Linking can change the other slot, so re-run the sim
        case 'defl-link':
            e.preventDefault();
            e.stopPropagation();
            toggleDeflectorLink(p);
            updateResults();
            break;
        case 'siab-link':
            e.preventDefault();
            toggleSIABLink(p);
            updateResults();
            break;
    }
});

playersContainerEl.addEventListener('change', e => {
    const el = e.target;
    const p = rowPosition(el);
    if (p < 0) return;
    if (el.dataset.action === 'quick-move') {
        movePlayerQuick(p);
        return;
    }
    const slot = /^item([1-8])$/.exec(el.dataset.field || '');
    if (el.tagName === 'SELECT' && slot) {
        const j = +slot[1];
        state.players[p].items[j - 1] = el.selectedIndex;
        if (j === 1) syncDeflector(p, 1);
        // Any boosted slot change may affect SIAB link state/visibility
        if (j >= 2 && j <= 4) handleBoostedSlotChange(p, j);
        if (j === 5) syncDeflector(p, 5);
        if (j === 6) syncSIAB(p, 'ihr');
        updateResults();
        return;
    }
    // Name, tokens, TE and the four checkboxes
    if (el.closest('.player-info')) {
        const field = el.dataset.field;
        if (field) state.players[p][field] = CHECK_FIELDS.has(field) ? el.checked : el.value;
        updateResults();
    }
});

// Tab from a Name / Tokens / #TE box jumps to the same box in the next row (rows are in
// boost order). From the last row, Tab moves on normally.
const TAB_JUMP_FIELDS = ['name', 'te', 'tokens'];
function tabJumpPrefix(el) {
    return el.tagName === 'INPUT' && TAB_JUMP_FIELDS.includes(el.dataset.field) ? el.dataset.field : undefined;
}

function nextInputByClass(currentEl, field) {
    const all = Array.from(playersContainerEl.querySelectorAll(`[data-field="${field}"]`));
    const idx = all.indexOf(currentEl);
    return idx >= 0 && idx + 1 < all.length ? all[idx + 1] : null;
}

function showTabTip(anchorEl) {
    if (document.getElementById('tabTip')) return; // already showing
    const tip = document.createElement('div');
    tip.id = 'tabTip';
    tip.textContent = 'Tip: press Tab to jump to the next name, tokens or TE input';
    tip.style.cssText = `
        position: absolute;
        background: var(--surface);
        color: var(--text-secondary);
        border: 1px solid var(--amber);
        border-radius: 6px;
        padding: 6px 12px;
        font-size: 12px;
        font-family: 'DM Sans', sans-serif;
        box-shadow: 0 4px 16px rgba(0,0,0,0.4);
        z-index: 1000;
        pointer-events: none;
        white-space: nowrap;
        opacity: 0;
        transition: opacity 0.2s ease;
    `;
    document.body.appendChild(tip);

    // Position below the input
    const rect = anchorEl.getBoundingClientRect();
    const scrollY = window.scrollY || document.documentElement.scrollTop;
    const scrollX = window.scrollX || document.documentElement.scrollLeft;
    tip.style.top = (rect.bottom + scrollY + 6) + 'px';
    tip.style.left = (rect.left + scrollX) + 'px';

    requestAnimationFrame(() => { tip.style.opacity = '1'; });

    function dismiss() {
        tip.style.opacity = '0';
        setTimeout(() => tip.remove(), 250);
    }

    const autoHide = setTimeout(dismiss, 6000);

    anchorEl.addEventListener('blur', () => {
        clearTimeout(autoHide);
        dismiss();
    }, { once: true });
}

playersContainerEl.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.shiftKey) return;
    const prefix = tabJumpPrefix(e.target);
    if (!prefix) return;
    const next = nextInputByClass(e.target, prefix);
    if (next) { e.preventDefault(); next.focus(); next.select(); }
});

// First focus on a name / tokens / TE box in a coop of 2+ shows the Tab tip once
playersContainerEl.addEventListener('focusin', e => {
    if (!tabJumpPrefix(e.target)) return;
    if (state.players.length > 1 && !window._tabTipShown) {
        window._tabTipShown = true;
        showTabTip(e.target);
    }
});

function applyNewRuns() {
    const newRuns = state.settings.newRuns;
    if (newRuns) {
        document.getElementById('tokenToggle').closest(".controls").classList.add("hidden");
        document.getElementById('tokenToggleLabel').closest(".controls").classList.add("hidden");
        document.getElementById('crtToggle').closest(".controls").classList.add("hidden");
        document.getElementById('crtToggleLbl').closest(".controls").classList.add("hidden");
    } else {
        document.getElementById('tokenToggle').closest(".controls").classList.remove("hidden");
        document.getElementById('tokenToggleLabel').closest(".controls").classList.remove("hidden");
        document.getElementById('crtToggle').closest(".controls").classList.remove("hidden");
        document.getElementById('crtToggleLbl').closest(".controls").classList.remove("hidden");
    }

    updateResults(); // render() shows/hides every row's Sink? for newRuns
}

function applyQuickDeflectorInput() {
    let artiNumbers;
    const artiArray = document.getElementById("QPlayerInput").value.trim();
    artiNumbers = artiArray;
    artiNumbers = artiArray.split(/\s+/).filter(n => n !== '').map(Number)
    const coopSize = artiNumbers.reduce((acc, curr) => acc + curr, 0);
    if (state.players.length !== coopSize) {
        document.getElementById('numPlayers').value = coopSize;
        resetContractHeader();
    }

    generatePlayers(undefined, { run: false }); // rows for the new coop size
    generatePlayers(artiArray);                   // then the deflectors, and one run
}

// ─── QUICK SIAB INPUT ─────────────────────────────────────────────────────
// "2 1 1" = 2×T4L, 1×T4E, 1×T4R SIAB, given to the first players in boost
// order (best quality first) in the boosted-set slot chosen in #QSIABSlot
// (Metronome, Compass or Gusset).
// The input describes the whole boosted-set SIAB layout: any boosted SIAB not covered
// by it (a later player, or a different slot from a previous run) is reverted.
const QUICK_SIAB_NAMES = ['T4L SIAB', 'T4E SIAB', 'T4R SIAB'];

// Puts a boosted slot (2-4) back to what it would hold without the SIAB.
function revertBoostedSlot(playerIndex, slot, artiQual) {
    const player = state.players[playerIndex];
    if (!player) return;
    // If the IHR SIAB was linked to this one, it was synced to its quality —
    // put it back to the default too, so no stale quality is left behind.
    const wasLinked = player.siabLinked && getLinkedSIABSlot(playerIndex) === slot;
    setSlot(playerIndex, slot, artiQualArray[artiQual][slot - 1]);
    handleBoostedSlotChange(playerIndex, slot);
    if (wasLinked) setSlot(playerIndex, 6, artiQualArray[artiQual][5]);
}

function setBoostedSIAB(playerIndex, slot, siabName) {
    if (!state.players[playerIndex]) return;
    const idx = slotList(slot).findIndex(o => o.name === siabName);
    if (idx < 0) return;
    setSlot(playerIndex, slot, idx);
    // Same path as a manual pick: keeps the IHR SIAB slot linked/synced
    handleBoostedSlotChange(playerIndex, slot);
}

function applyQuickSIABInput() {
    const raw = document.getElementById('QSIABInput').value.trim();
    const warn = document.getElementById('QSIABErrorMsg');
    if (raw === '') { warn.style.display = 'none'; return; }

    const counts = raw.split(/\s+/).filter(n => n !== '').map(Number).slice(0, 3);
    const slot = parseInt(document.getElementById('QSIABSlot').value, 10);
    const n = state.players.length;
    const artiQual = document.getElementById('artiQual').selectedIndex;

    // One quality per player, best first
    const qualities = [];
    counts.forEach((c, q) => { for (let k = 0; k < c; k++) qualities.push(q); });

    if (qualities.length > n) {
        warn.textContent = `⚠ ${qualities.length} SIABs for ${n} players — only the first ${n} applied.`;
        warn.style.display = 'inline';
    } else {
        warn.style.display = 'none';
    }

    for (let i = 0; i < n; i++) {
        const getsSIAB = i < qualities.length;
        // Clear boosted SIABs left over from earlier (other slots, or players past N).
        // Revert before setting so the SIAB link state moves cleanly between slots.
        for (let j = 2; j <= 4; j++) {
            if (!state.players[i] || !slotValue(state.players[i], j).includes('SIAB')) continue;
            if (getsSIAB && j === slot) continue;
            revertBoostedSlot(i, j, artiQual);
        }
        if (getsSIAB) setBoostedSIAB(i, slot, QUICK_SIAB_NAMES[qualities[i]]);
    }

    updateResults();
}

// ─── PASTE PLAYER LIST ───────────────────────────────────────────────────────
// Reads a player list as it is usually written in Discord, one player per line, and
// fills in the players. Each line is: an optional list number ("1." / "1)"), the name,
// and in any order:
//   a number up to 12        tokens ("staabmia 5"; "4+" counts as 4)
//   a number of 13 or more   #TE ("staabmia 114 :epic:")
//   0 next to a token count  0 #TE ("newbie 0 6" = 0 TE, 6 tokens; a 0 on its own is tokens)
//   #TE with a rarity letter #TE and that deflector ("staabmia 144L" = 144 TE, T4L defl.;
//                            "staab 122E" = 122 TE, T4E defl.)
//   one 4-letter code        boosted set rarities: deflector, metronome, compass, gusset
//                            ("CCRE" = T4C defl., T4C metro, T4R compass, T4E gusset)
//   two 4-letter codes       IHR set (deflector, SIAB, monocle, chalice), then boosted set
//   :emoji:                  :legendary…: / :epic…: / :rare…: / :common…: = deflector T4L/E/R/C,
//                            :…scrub…: or :react_no: = 3 Slot instead of a deflector,
//                            :…siab…: (:siabT4L:, :LegSIAB:, :EpicSIAB:) = that SIAB in place
//                            of the gusset (T4L when no grade is given);
//                            any other :emoji: is ignored (and the reader is told so)
// The name is one run of words (before or after the numbers and codes, not split by them);
// a name with a number in it goes in quotes ("staabmia 3"), or its number is read as tokens
// or #TE. Separators between the parts ("Ren — 4", "Ren | 4", "Ren: 4") are skipped (a
// hyphen inside a word, as in Jean-Luc, is kept). Brackets are ignored ("staabmia (144 LLLL)" reads as
// "staabmia 144 LLLL"). '@' and ordinary emoji (🪑 🦋 🏴‍☠️) are ignored. Anything a line doesn't give is
// left as it is on the page (new rows get Generated Player TE and the artifact quality
// preset). If any line can't be read, nothing is changed and the problems are listed.

const PASTE_RARITIES = 'LERC';
const PASTE_MAX_TOKENS = 12;   // a number up to this is tokens; above it, #TE
const BOOSTED_SET_NAMES = ['Defl.', 'Metro', 'Compass', 'Gusset'];   // slots 1-4
const IHR_SET_NAMES = ['Defl.', 'SIAB', 'Monocle', 'Chalice'];        // slots 5-8
const DEFLECTOR_WORDS = { legendary: 'L', epic: 'E', rare: 'R', common: 'C' };
// Rarity words in a SIAB emoji (:LegSIAB:); first match wins, so 'leg' covers 'legendary'
const SIAB_RARITY_WORDS = { leg: 'L', epic: 'E', rare: 'R', common: 'C' };

// Dropdown index of `name` in slot j's list, or -1
const slotIndexOf = (j, name) => slotList(j).findIndex(o => o.name === name);

// What a Discord emoji (:name:) says about the player: { deflector }, { gussetSIAB },
// { problem }, or {} when the parser doesn't know it
function readPasteEmoji(emoji) {
    const lower = emoji.toLowerCase();
    if (lower.includes('scrub') || lower === 'react_no') return { deflector: '3 Slot' };
    if (lower.includes('siab') || lower.startsWith('sia')) {
        // :siabT4L:, :siat4l:, :LegSIAB:, :EpicSIAB: … The grade is "T4L"-style text, or a
        // rarity word; none given: T4L
        const grade = lower.replace('siab', ' ').match(/t?([1-4])([lerc])\b|t?([1-4])([lerc])$/);
        const word = Object.entries(SIAB_RARITY_WORDS).find(([w]) => lower.includes(w));
        const siabName = grade ? `T${grade[1] || grade[3]}${(grade[2] || grade[4]).toUpperCase()} SIAB`
            : word ? `T4${word[1]} SIAB` : 'T4L SIAB';
        if (slotIndexOf(4, siabName) < 0) return { problem: `there is no ${siabName} for the gusset slot` };
        return { gussetSIAB: siabName };
    }
    for (const [word, rarity] of Object.entries(DEFLECTOR_WORDS)) {
        if (lower.includes(word)) return { deflector: `T4${rarity} Defl.` };
    }
    return {};
}

// A rarity code ("CCRE") as dropdown indices for slots first..first+3, or a problem
function readSetCode(code, names, firstSlot) {
    const indices = [];
    for (let k = 0; k < 4; k++) {
        const itemName = `T4${code[k]} ${names[k]}`;
        const idx = slotIndexOf(firstSlot + k, itemName);
        if (idx < 0) return { problem: `"${code}" asks for a ${itemName}, which doesn't exist` };
        indices.push(idx);
    }
    return { indices };
}

// One line → { name, tokens, te, boostedCode, boosted, ihrCode, ihr, deflector,
// gussetSIAB, ignoredEmojis } or { problem }
function readPasteLine(line) {
    let text = line
        .replace(/^\s*(?:\d+\s*[.)\]:-]|[-*•>])\s*/, '')       // list number or bullet
        .replace(/\*\*|__|~~|`|\|\|/g, '')                       // Discord formatting
        .replace(/\d\ufe0f?\u20e3/g, '')                        // keycap emoji (1️⃣)
        .replace(/[()]/g, ' ');                                  // brackets: "staabmia (144 LLLL)"

    // A quoted name ("…" or “…”) is taken as it is, numbers and all
    let quotedName = null;
    text = text.replace(/["“”]([^"“”]*)["“”]/, (m, inner) => { quotedName = inner; return ' '; });
    if (/["“”]/.test(text)) return { problem: 'a quote (") without its closing quote' };

    const emojis = [];
    const stripEmoji = t => t
        .replace(/<a?:([\w~-]+):\d+>|:([\w~+-]+):/g, (m, raw, plain) => { emojis.push(raw || plain); return ' '; })
        .replace(/[@\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f]/gu, ' ');
    text = stripEmoji(text).replace(/[—–]/g, ' ');   // em/en dashes only ever separate parts

    const entry = { name: '', tokens: null, te: null, boostedCode: null, boosted: null, ihrCode: null, ihr: null,
        deflector: null, gussetSIAB: null, ignoredEmojis: [] };
    const codes = [];
    const small = [], large = [];   // numbers up to PASTE_MAX_TOKENS, and above it
    const nameRuns = [];            // runs of name words, split by numbers and codes
    const teDeflectors = [];        // "144L": #TE with a deflector rarity
    let inName = false;
    const words = text.split(/\s+/)
        .filter(w => !/^[-|/·•,;:]+$/.test(w))   // separators standing on their own
        .map(w => w.replace(/[,;:|]+$/, ''))      // and stuck to the end of a word
        .filter(Boolean)
        .map(w => /^\d+\+$/.test(w) ? w.slice(0, -1) : w);   // "4+" tokens: 4
    for (const word of words) {
        const isNumber = /^\d+$/.test(word);
        const isCode = !isNumber && new RegExp(`^[${PASTE_RARITIES}]{4}$`).test(word);
        const teDeflector = new RegExp(`^(\\d+)([${PASTE_RARITIES}])$`, 'i').exec(word);
        if (isNumber) (+word <= PASTE_MAX_TOKENS ? small : large).push(+word);
        else if (isCode) codes.push(word);
        else if (teDeflector) {
            // Always #TE, whatever its size, and the deflector of that rarity
            large.push(+teDeflector[1]);
            teDeflectors.push({ deflector: `T4${teDeflector[2].toUpperCase()} Defl.`, from: `"${word}"` });
            inName = false;
            continue;
        }
        else if (inName) nameRuns[nameRuns.length - 1].push(word);
        else nameRuns.push([word]);
        inName = !isNumber && !isCode;
    }
    const nameWords = nameRuns.flat();
    const quoteHint = '; a name with a number in it goes in quotes';
    if (large.length > 1) return { problem: `two #TE (${large.join(' and ')})${quoteHint}` };
    if (large[0] > 999) return { problem: `#TE ${large[0]} is more than 999` };
    // Two small numbers are only readable as 0 TE plus a token count ("newbie 0 6")
    if (small.length === 2 && large.length === 0 && small.includes(0)) {
        const zero = small.indexOf(0);
        large.push(0);
        small.splice(zero, 1);
    }
    if (small.length > 1) return { problem: `two token counts (${small.join(' and ')})${quoteHint}` };
    if (small.length) entry.tokens = String(small[0]);
    if (large.length) entry.te = String(large[0]);
    if (quotedName !== null) {
        if (nameWords.length) return { problem: `words outside the quoted name (${nameWords.join(' ')})` };
        entry.name = stripEmoji(quotedName).replace(/\s+/g, ' ').trim();
    } else {
        if (nameRuns.length > 1) {
            const [name, ...rest] = nameRuns.map(run => run.join(' '));
            return { problem: `"${rest.join('", "')}" is separate from the name "${name}"; a name goes in one piece (in quotes if it has a number in it)` };
        }
        entry.name = nameWords.join(' ');
    }
    if (!entry.name) return { problem: 'no name' };
    if (codes.length > 2) return { problem: `more than two artifact codes (${codes.join(' ')})` };

    // One code: the boosted set. Two: the IHR set, then the boosted set.
    entry.boostedCode = codes[codes.length - 1] || null;
    if (entry.boostedCode) {
        const read = readSetCode(entry.boostedCode, BOOSTED_SET_NAMES, 1);
        if (read.problem) return read;
        entry.boosted = read.indices;
    }
    if (codes.length === 2) {
        entry.ihrCode = codes[0];
        const read = readSetCode(entry.ihrCode, IHR_SET_NAMES, 5);
        if (read.problem) return read;
        entry.ihr = read.indices;
    }

    // "144L" deflectors are read like a deflector emoji
    const meanings = [...teDeflectors,
        ...emojis.map(emoji => ({ ...readPasteEmoji(emoji), emoji, from: `:${emoji}:` }))];
    for (const meaning of meanings) {
        const emoji = meaning.emoji;
        if (meaning.problem) return { problem: meaning.problem };
        if (meaning.deflector) {
            if (entry.deflector && entry.deflector !== meaning.deflector)
                return { problem: `two different deflectors (${entry.deflector}, ${meaning.deflector})` };
            if (entry.boosted && slotList(1)[entry.boosted[0]].name !== meaning.deflector)
                return { problem: `"${entry.boostedCode}" gives a ${slotList(1)[entry.boosted[0]].name}, but ${meaning.from} says ${meaning.deflector}` };
            entry.deflector = meaning.deflector;
        } else if (meaning.gussetSIAB) {
            entry.gussetSIAB = meaning.gussetSIAB;
        } else {
            entry.ignoredEmojis.push(emoji);
        }
    }
    return entry;
}

// The whole list → { lines, entries, problems, ignoredEmojis }. lines holds each line's
// reading ({ text, entry } / { text, problem } / { text, skipped }) for the preview.
// When some lines are numbered, lines without a number (a heading, a note) are skipped.
function parsePlayerList(text) {
    const raw = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '');
    const numbered = l => /^\d+\s*[.)\]:-]/.test(l);
    const anyNumbered = raw.some(numbered);
    const lines = raw.map(l => {
        if (anyNumbered && !numbered(l)) return { text: l, skipped: true };
        const read = readPasteLine(l);
        return read.problem ? { text: l, problem: read.problem } : { text: l, entry: read };
    });
    const entries = lines.filter(l => l.entry).map(l => l.entry);
    const problems = lines.filter(l => l.problem).map(l => ({ line: l.text, problem: l.problem }));
    if (entries.length + problems.length === 0) problems.push({ line: '', problem: 'no players found' });
    if (entries.length > 70) problems.push({ line: '', problem: `${entries.length} players; the most is 70` });
    const ignoredEmojis = [...new Set(entries.flatMap(e => e.ignoredEmojis))];
    return { lines, entries, problems, ignoredEmojis };
}

// One player's reading in a few words: "5 tokens · 114 TE · boosted LLLL"
function describePasteEntry(e) {
    const parts = [];
    if (e.tokens !== null) parts.push(`${e.tokens} token${e.tokens === '1' ? '' : 's'}`);
    if (e.te !== null) parts.push(`${e.te} TE`);
    if (e.ihrCode) parts.push(`IHR ${e.ihrCode}`);
    if (e.boostedCode) parts.push(`boosted ${e.boostedCode}`);
    if (e.deflector) parts.push(e.deflector === '3 Slot' ? '3 Slot for defl.' : e.deflector);
    if (e.gussetSIAB) parts.push(`${e.gussetSIAB} for gusset`);
    if (e.ignoredEmojis.length) parts.push('ignored ' + e.ignoredEmojis.map(x => `:${x}:`).join(' '));
    return parts.join(' · ');
}

const ignoredEmojiNote = emojis =>
    `Ignored ${emojis.map(x => `:${escapeHTML(x)}:`).join(' ')} (not known to the parser). Contact staabmia on Discord if you'd like ${emojis.length === 1 ? 'it' : 'them'} added.`;

// The "read as" box beside the list: what each line will fill in, as you type. Its lines
// line up with the list's. While the list is empty it shows how the example (the list's
// grey placeholder) is read, greyed out the same way.
function previewPastedPlayerList() {
    const box = document.getElementById('pastePlayerList');
    const preview = document.getElementById('pastePlayerPreview');
    const isExample = box.value.trim() === '';
    preview.classList.toggle('paste-preview--example', isExample);
    const { lines, entries, ignoredEmojis } = parsePlayerList(isExample ? box.placeholder : box.value);
    let n = 0;
    preview.innerHTML = lines.map(l => {
        // A line without a list number (a heading or note) isn't a player. The example's
        // heading line is where the box's own heading goes.
        if (l.skipped) return `<div class="paste-read paste-read--skip">${isExample ? 'Parsed list:' : 'not a player: ' + escapeHTML(l.text)}</div>`;
        if (l.problem) return `<div class="paste-read paste-read--error">⚠ ${escapeHTML(l.text)}: ${escapeHTML(l.problem)}</div>`;
        const detail = describePasteEntry(l.entry);
        return `<div class="paste-read">${++n}. <b>${escapeHTML(l.entry.name)}</b>${detail ? ' · ' + escapeHTML(detail) : ''}</div>`;
    }).join('') + (entries.length ? `<div class="paste-read paste-read--total">${entries.length} player${entries.length === 1 ? '' : 's'}; anything not listed stays as on the page</div>` : '')
        + (ignoredEmojis.length ? `<div class="paste-read paste-read--skip">${ignoredEmojiNote(ignoredEmojis)}</div>` : '');
}

// "Fill Players" button: applies the pasted list, or lists what couldn't be read
function applyPastedPlayerList() {
    const text = document.getElementById('pastePlayerList').value;
    const msg = document.getElementById('pastePlayerListMsg');
    const { lines, entries, problems, ignoredEmojis } = parsePlayerList(text);
    const say = (html, ok) => { msg.innerHTML = html; msg.className = 'paste-msg ' + (ok ? 'paste-msg--ok' : 'paste-msg--error'); };

    if (problems.length) {
        say('⚠ Nothing was changed. Couldn\'t read:<ul>' + problems.map(p =>
            '<li>' + (p.line ? '<q>' + escapeHTML(p.line) + '</q>: ' : '') + escapeHTML(p.problem) + '</li>').join('') + '</ul>', false);
        return;
    }

    // Coop size first (new rows get the usual defaults), then each player's details
    if (state.players.length !== entries.length) {
        document.getElementById('numPlayers').value = entries.length;
        resetContractHeader();
        generatePlayers(undefined, { run: false });
    }
    entries.forEach((e, i) => {
        setPlayerField(i, 'name', e.name);
        if (e.tokens !== null) setPlayerField(i, 'tokens', e.tokens);
        if (e.te !== null) setPlayerField(i, 'te', e.te);
        if (e.ihr) e.ihr.forEach((idx, k) => setSlot(i, 5 + k, idx));
        if (e.boosted) {
            setSlot(i, 1, e.boosted[0]);
            for (let j = 2; j <= 4; j++) {
                setSlot(i, j, e.boosted[j - 1]);
                handleBoostedSlotChange(i, j);
            }
        }
        if (e.deflector) setSlot(i, 1, slotIndexOf(1, e.deflector));
        // A linked IHR deflector follows the boosted one, unless the IHR set was given
        if ((e.boosted || e.deflector) && !e.ihr) syncDeflector(i, 1);
        if (e.gussetSIAB) setBoostedSIAB(i, 4, e.gussetSIAB);
        if (e.ihr) refreshLinkStateFromSelections(i);
    });
    updateResults();

    const skipped = lines.filter(l => l.skipped).map(l => '<q>' + escapeHTML(l.text) + '</q>');
    say(`✓ Filled ${entries.length} player${entries.length === 1 ? '' : 's'}.`
        + (skipped.length ? ' Not read as players (no list number): ' + skipped.join(', ') + '.' : '')
        + (ignoredEmojis.length ? ' ' + ignoredEmojiNote(ignoredEmojis) : ''), true);
}

// ─── SORT PLAYERS ─────────────────────────────────────────────────────────
// Reorders the boost order: players with a SIAB in their boosted set always come first,
// then everyone else. Within each group, highest first: by #TE, or by delivery rate /
// boosted-set deflector with #TE as the tie-break. Players that still tie keep their
// current order.
function getPlayerSortKeys(mode, n) {
    let primary = () => 0;
    if (mode === 'delivery') {
        // Fresh sim of the current setup, so the rates match the results table
        const simConfig = buildSimConfig(state);
        simConfig.skipUrlUpdate = true;
        const players = buildPlayersFromState(state, simConfig);
        runSimulation(players, simConfig);
        // Compare at the precision the table shows, so rates that display alike tie
        primary = i => Math.round(players[i].rates.deliveryRate / 1e9);
    } else if (mode === 'defl') {
        primary = i => {
            const name = slotValue(state.players[i], 1);
            return itemLists[1].find(a => a.name === name)?.deflectorPercent ?? 0;
        };
    }
    const hasBoostedSIAB = i => [1, 2, 3, 4].some(j => slotValue(state.players[i], j).includes('SIAB'));
    return Array.from({ length: n }, (_, i) => ({
        i,
        siab: hasBoostedSIAB(i) ? 1 : 0,
        primary: primary(i),
        te: parseFloat(state.players[i].te) || 0
    }));
}

function sortPlayers() {
    const n = state.players.length;
    if (n < 2) return;
    const mode = document.getElementById('sortPlayersBy').value;

    const desired = getPlayerSortKeys(mode, n)
        .sort((a, b) => b.siab - a.siab || b.primary - a.primary || b.te - a.te || a.i - b.i)
        .map(k => k.i);
    state.players = desired.map(i => state.players[i]);
    render();
    updateResults();
}

function applyQuickTEInput() {
    const te = document.getElementById("QSetTEInput").value;
    if (te === '') return;
    for (let i = 0; i < state.players.length; i++) {
        setPlayerField(i, 'te', te);
    }
    updateResults();
}

function enforceMinMax(el) {
    if (el.value !== "") {
        if (parseInt(el.value) < parseInt(el.min)) {
            el.value = el.min;
        }
        if (parseInt(el.value) > parseInt(el.max)) {
            el.value = el.max;
        }
        el.value = Math.round(el.value);
    }
}

function enforceMinMaxDec(el) {
    if (el.value !== "") {
        if (parseInt(el.value) < parseInt(el.min)) {
            el.value = el.min;
        }
        if (parseInt(el.value) > parseInt(el.max)) {
            el.value = el.max;
        }
    }
}


const btn = document.getElementById("toggleInfo2Btn");
const assumptionsBox = document.getElementById("info2Container");

btn.addEventListener("click", () => {
    assumptionsBox.classList.toggle("hidden");
});


document.getElementById("runScenariosBtn").addEventListener("click", () => runScenarios());
function showOptimizerError(e) {
    document.getElementById('scenarioHtmlOutput').innerHTML = `<pre>Error: ${e.message}\n${e.stack}</pre>`;
    document.getElementById('scenarioOutputContainer').classList.remove('hidden');
}
document.getElementById("runTokenScenariosBtn").addEventListener("click", () => optimizeTokens(0).catch(showOptimizerError));
document.getElementById("runTokenScenariosMeanBtn").addEventListener("click", () => optimizeTokens(1).catch(showOptimizerError));

function runScenarios() {
    const results = [];

    const simConfig = buildSimConfig(state);
    const basePlayers = buildPlayersFromState(state, simConfig);


    updateResults();
    // Run() already wrote the URL; the scenario sims below don't need to
    simConfig.skipUrlUpdate = true;
    // Establish the pure T4L-legendary baseline (no 3-slot swaps) for comparison
    const baselinePlayers = basePlayers.map(p => clonePlayer(p));
    scenarios[0].apply(baselinePlayers, false, false);
    const baseline = runSimulation(baselinePlayers, simConfig);

    const allLegendaryPlayers = basePlayers.map(p => clonePlayer(p));
    scenarios[0].apply(allLegendaryPlayers, false, false);

    // Edge case checks: does swapping the deflector or compass slot for a
    // "3 Slot" item (across all players) beat the all-legendary baseline?
    const threeSlotForDeflector = test3SlotReplacement(basePlayers, simConfig, baseline, 0, 1, "Deflector") !== null;
    const threeSlotForCompass = test3SlotReplacement(basePlayers, simConfig, baseline, 2, 3, "Compass") !== null;

    // CheckSIAB - players without SIAB use 3 Slot in the deflector/compass slot
    // instead of legendary, if that was shown to beat the baseline above.
    const oneSIABResult = testSinglePlayerSIAB(allLegendaryPlayers, simConfig, baseline, threeSlotForDeflector, threeSlotForCompass);

    // Deflector drop check (legendary and 1-SIAB cases only, to keep output short):
    // with more unused deflector than one whole deflector, some players can swap
    // theirs for a 3 Slot. Skipped when everyone already runs a 3 Slot there.
    // (The legendary case is checked in the scenario loop below.)
    if (oneSIABResult && !threeSlotForDeflector) {
        oneSIABResult.result.dropVariant = testDeflectorDrop(basePlayers, simConfig, threeSlotForCompass, oneSIABResult.slot);
    }


    if (oneSIABResult) {


        if (basePlayers.length > 3) {
            const halfResult = runHalfCoopSIAB(basePlayers, simConfig, oneSIABResult.slot, threeSlotForDeflector, threeSlotForCompass);
            let half = Math.ceil(basePlayers.length / 2);
            let halfSIABName = oneSIABResult.name;
            halfSIABName = halfSIABName.replace("1 SIAB", `${half} SIABs`);

            results.unshift({
                name: halfSIABName,
                ...halfResult
            });
        }

        results.unshift({
            name: oneSIABResult.name,
            ...oneSIABResult.result
        });

    }


    // Run all baseline/legendary-tier scenarios, applying the 3-slot edge case
    // swaps (and updated names) wherever they were shown to beat the baseline.
    scenarios.forEach((scenario, scenarioIndex) => {
        const players = basePlayers.map(p => clonePlayer(p));
        scenario.apply(players, threeSlotForDeflector, threeSlotForCompass);
        const res = runSimulation(players, simConfig);
        if (scenarioIndex === 0 && !threeSlotForDeflector) {
            res.dropVariant = testDeflectorDrop(basePlayers, simConfig, threeSlotForCompass, null);
        }
        results.push({
            name: scenario.getName ? scenario.getName(threeSlotForDeflector, threeSlotForCompass) : scenario.name,
            ...res
        });
    });

    displayScenarioResults(results, oneSIABResult !== null);

}

function applySIAB(player, slot) {
    const list = itemLists[slot + 1];
    const siabIndex = list.findIndex(item => item.name === 'T4L SIAB');
    if (siabIndex !== -1) {
        player.artifacts[slot] = list[siabIndex];
    }
}

function get3SlotItem(listIndex) {
    return itemLists[listIndex].find(item => item.name === '3 Slot');
}

// Sets every player's artifacts to the T4L legendary baseline, except that the
// deflector and/or compass slots use "3 Slot" instead when that has been shown
// to beat the baseline (threeSlotForDeflector / threeSlotForCompass).
function setDefaultArtifacts(players, threeSlotForDeflector, threeSlotForCompass) {
    players.forEach(player => {
        player.artifacts[0] = threeSlotForDeflector ? get3SlotItem(1) : itemLists[1][0];
        player.artifacts[1] = itemLists[2][0];
        player.artifacts[2] = threeSlotForCompass ? get3SlotItem(3) : itemLists[3][0];
        player.artifacts[3] = itemLists[4][0];
    });
}

// Edge case check: replace a single artifact slot with "3 Slot" for every player
// (leaving the rest of the set at T4L legendary) and see if it beats the baseline.
function test3SlotReplacement(basePlayers, simConfig, baseResult, slotIndex, listIndex, label) {
    const players = basePlayers.map(p => clonePlayer(p));
    players.forEach(player => {
        for (let n = 0; n < 4; n++) {
            player.artifacts[n] = itemLists[n + 1][0];
        }
        player.artifacts[slotIndex] = get3SlotItem(listIndex);
    });
    handleArtifactChange(players);
    const res = runSimulation(players, simConfig);

    if (res.maxCS > baseResult.maxCS) {
        return { result: res, name: `3 Slot in place of ${label} + Leggies` };
    }
    return null;
}

function testSinglePlayerSIAB(basePlayers, simConfig, baseResult, threeSlotForDeflector, threeSlotForCompass) {

    let bestResult = null;
    let bestSlot = -1;

    for (let slot = 3; slot > 0; slot--) {

        // Duplicate players, and set all to legendary (3 Slot for deflector/compass
        // if that was shown to beat the baseline, since these players don't have SIAB there)
        const players = basePlayers.map(p => clonePlayer(p));
        setDefaultArtifacts(players, threeSlotForDeflector, threeSlotForCompass);

        applySIAB(players[0], slot);
        handleArtifactChange(players);
        const res = runSimulation(players, simConfig);

        if (!bestResult || res.maxCS > bestResult.maxCS) {
            bestResult = res;
            bestSlot = slot;
        }
    }

    const artifactNames = [
        "Deflector",
        "Metro",
        "Compass",
        "Gusset"
    ];


    if (bestResult && bestResult.maxCS > baseResult.maxCS) {
        let resName = "1 SIAB in place of " + artifactNames[bestSlot] + " + Leggies";

        const restSwaps = [];
        if (threeSlotForDeflector) restSwaps.push("Deflector");
        if (threeSlotForCompass) restSwaps.push("Compass");
        if (restSwaps.length > 0) {
            resName += ", Rest 3 Slot in place of " + restSwaps.join("/");
        }

        return { result: bestResult, slot: bestSlot, name: resName };
    }

    return null;
}

function runHalfCoopSIAB(basePlayers, simConfig, slot, threeSlotForDeflector, threeSlotForCompass) {

    const players = basePlayers.map(p => clonePlayer(p));
    setDefaultArtifacts(players, threeSlotForDeflector, threeSlotForCompass);
    const half = Math.ceil(players.length / 2);

    for (let i = 0; i < half; i++) {
        applySIAB(players[i], slot);
    }
    handleArtifactChange(players);
    return runSimulation(players, simConfig);
}

// T4L legendaries for everyone (3 Slot compass if threeSlotForCompass), optional T4L SIAB for
// player 0, and the last `k` players running a 3 Slot instead of their deflector.
function buildDeflectorDropPlayers(basePlayers, threeSlotForCompass, siabSlot, k) {
    const players = basePlayers.map(p => clonePlayer(p));
    setDefaultArtifacts(players, false, threeSlotForCompass);
    if (siabSlot !== null) applySIAB(players[0], siabSlot);
    const N = players.length;
    for (let i = N - k; i < N; i++) {
        players[i].artifacts[0] = get3SlotItem(1);
    }
    handleArtifactChange(players);
    return players;
}

// Deflector drop check. Simulates the setup above with nobody dropping, reads the
// coop's unused deflector %, and if that covers at least one whole deflector tries
// k = (whole deflectors unused) down to 1 droppers. Droppers are the last players, so
// player 0 keeps the top score. Returns the best { result, k } that beats nobody
// dropping, or null.
function testDeflectorDrop(basePlayers, simConfig, threeSlotForCompass, siabSlot) {
    const N = basePlayers.length;
    if (N < 2) return null;

    const refPlayers = buildDeflectorDropPlayers(basePlayers, threeSlotForCompass, siabSlot, 0);
    const ref = runSimulation(refPlayers, simConfig);
    if (!ref.success) return null;

    // [before SIAB swap, after]; with SIAB, allow the larger and let the sim decide
    const [unusedBefore, unusedAfter] = getUnusedDeflectorPercents(refPlayers, ref.totalDeflectorPercent, ref.siabActive);
    const unused = ref.siabActive ? Math.max(unusedBefore, unusedAfter) : unusedAfter;
    const t4lDeflectorPercent = itemLists[1][0].deflectorPercent;
    const maxDroppers = Math.min(Math.floor(unused / t4lDeflectorPercent), N - 1);

    let best = null;
    for (let k = maxDroppers; k >= 1; k--) {
        const res = runSimulation(buildDeflectorDropPlayers(basePlayers, threeSlotForCompass, siabSlot, k), simConfig);
        const bar = best ? best.result.maxCS : ref.maxCS;
        if (res.success && res.maxCS > bar) best = { result: res, k };
    }
    return best;
}




function displayScenarioResults(results, hasSIAB) {
    const container = document.getElementById("scenarioOutputContainer");
    const textarea = document.getElementById("scenarioOutput");
    const htmlOut = document.getElementById("scenarioHtmlOutput");

    // Clear HTML output
    htmlOut.innerHTML = "";
    textarea.style.display = "block";

    // Player count
    const numPlayers = state.players.length;

    const complTime = approxTime(results[4].completionTime); //estimate completion time using mixed deflectors


    const csRange = r => `${(r.minCS / 1e3).toFixed(1)}k - ${(r.maxCS / 1e3).toFixed(1)}k`;
    const siabCount = hasSIAB ? (numPlayers > 3 ? 2 : 1) : 0;
    let siabLineCount = 0;
    const output = [];
    results.forEach((r, i) => {
        const lines = [`- ${csRange(r)} (${r.name})`];
        // Deflector drop variant: one compact line under its parent scenario
        if (r.dropVariant) {
            lines.push(`  ↳ ${csRange(r.dropVariant.result)} (${r.dropVariant.k} Defl. → 3 Slot)`);
        }
        if (i < siabCount) siabLineCount += lines.length;
        output.push(...lines);
    });

    if (hasSIAB) {
        output.splice(0, 0, "-----");                // before SIAB
        output.splice(siabLineCount + 1, 0, "-----"); // after SIAB
    }

    output.unshift(`${numPlayers}p ${complTime}`); // `, [sim](${url})`);

    if (coopNameFromURL) {
        output.unshift(`${coopNameFromURL}`);
    }

    textarea.value = output.join("\n");
    container.classList.remove("hidden");
}

function approxTime(sec) {
    const minute = 60;
    const hour = 60 * minute;
    const day = 24 * hour;

    if (sec >= day) {
        const d = Math.floor(sec / day);
        const h = Math.round((sec % day) / hour);
        return `~${d}d${h}h`;
    }

    if (sec >= hour) {
        const h = Math.round(sec / hour);
        return `~${h}h`;
    }

    const m = Math.round(sec / minute);
    return `~${m}m`;
}

document.getElementById("copyScenarioBtn").addEventListener("click", async () => {
    const textarea = document.getElementById("scenarioOutput");
    const htmlOut = document.getElementById("scenarioHtmlOutput");

    let textToCopy = "";

    // Case 1: textarea mode (displayScenarioResults)
    if (textarea && textarea.style.display !== "none" && textarea.value.trim()) {
        textToCopy = textarea.value;

        // Build tool URL
        const params = new URLSearchParams(window.location.search);
        const base64Data = params.get('data');

        let url = `${window.location.origin}${window.location.pathname}?data=${base64Data}`;
        let offset = 0;
        if (coopNameFromURL) {
            // Format text
            textToCopy = '### ' + textToCopy;
            const coopEncoded = btoa(encodeURIComponent(coopNameFromURL));
            url += `&c=${coopEncoded}`;
            offset = 1;
        }
        const discordLink = `[Sim](${url})`;

        const lines = textToCopy.split("\n");
        lines[offset] = `**` + lines[offset] + '**' + ` ` + (discordLink);
        textToCopy = lines.join("\n");
    }
    // Case 2: HTML/pre mode (showOptimizerResults)
    else {
        const pre = htmlOut.querySelector("pre");
        if (pre) {
            textToCopy = pre.innerText;
        }
    }

    if (!textToCopy) return;

    await navigator.clipboard.writeText(textToCopy);
});

document.addEventListener("input", hideScenarioOutput);
document.addEventListener("change", hideScenarioOutput);
// Largest coop the token optimizer will run on. No limit for now, while it's timed on
// phones with the event engine (it was 20 with the one-second loop).
const OPTIMIZER_MAX_PLAYERS = Infinity;

async function optimizeTokens(meanFlag) {
    const simConfig = buildSimConfig(state);
    simConfig.skipUrlUpdate = true;

    if (simConfig.numPlayers > OPTIMIZER_MAX_PLAYERS) {
        const textarea = document.getElementById("scenarioOutput");
        textarea.value = `Sorry, Optimization only available for size ${OPTIMIZER_MAX_PLAYERS} or less`;
        textarea.style.display = "block";
        document.getElementById("scenarioHtmlOutput").innerHTML = "";
        document.getElementById('scenarioOutputContainer').classList.remove("hidden");
        return;
    }
    const basePlayers = buildPlayersFromState(state, simConfig);

    const startTime = performance.now();

    // Every token combination tried in this run, with its CS
    const sweepResults = [];
    const seen = new Set();

    let bestCS = -Infinity;

    // Show progress UI
    const container = document.getElementById('scenarioOutputContainer');
    const htmlOut = document.getElementById('scenarioHtmlOutput');
    const textarea = document.getElementById('scenarioOutput');
    textarea.style.display = 'none';
    htmlOut.innerHTML = '<pre>Optimizing... (0 scenarios evaluated)</pre>';
    container.classList.remove('hidden');

    // Yield to browser every YIELD_EVERY evaluations to keep UI responsive.
    // Lower = more responsive but slightly more overhead from setTimeout clamping.
    const YIELD_EVERY = 5;
    let evalCount = 0;

    async function evaluate(tokens) {
        const key = tokenKey(tokens);
        if (seen.has(key)) {
            evaluate.lastImproved = false;
            return undefined; // already seen — caller should skip, not stop
        }
        seen.add(key);

        const players = basePlayers.map((p, i) => {
            const clone = clonePlayer(p);
            clone.tokens = tokens[i];
            return clone;
        });

        evalCount++;
        if (evalCount % YIELD_EVERY === 0) {
            htmlOut.innerHTML = `<pre>Optimizing... (${evalCount} scenarios evaluated)</pre>`;
            await new Promise(resolve => setTimeout(resolve, 0));
        }

        let results;
        try {
            results = runSimulation(players, simConfig);
        } catch {
            evaluate.lastImproved = false;
            return null;
        }

        if (!results.success) {
            evaluate.lastImproved = false;
            return null;
        }

        const csValue = meanFlag ? results.meanCS : results.maxCS;

        evaluate.lastImproved = csValue > bestCS;
        if (evaluate.lastImproved) {
            bestCS = csValue;
        }

        sweepResults.push({
            tokens: [...tokens],
            cs: csValue
        });

        return csValue;
    }
    evaluate.lastImproved = false;

    // Outer sweep: first player
    for (let firstPlayerTokens = 1; firstPlayerTokens <= 8; firstPlayerTokens++) {
        await optimizeOtherPlayersTokens({
            firstPlayerTokens,
            basePlayers,
            evaluate
        });
    }

    if (sweepResults.length === 0) return;

    showOptimizerResults({ meanFlag, sweepResults, elapsedMs: performance.now() - startTime, evalCount });
}

// "1.3 s" under a minute, "2 min 5 s" after
function formatDuration(ms) {
    const sec = ms / 1000;
    if (sec < 60) return `${sec.toFixed(1)} s`;
    return `${Math.floor(sec / 60)} min ${Math.round(sec % 60)} s`;
}


async function optimizeOtherPlayersTokens({
    firstPlayerTokens,
    basePlayers,
    evaluate
}) {
    const N = basePlayers.length;

    // --- Case A: uniform sweep on players 1..N-1
    let bestUniform = {
        cs: -Infinity,
        tokens: null
    };

    for (let t = 0; t <= 8; t++) {
        const tokens = Array(N).fill(t);
        tokens[0] = firstPlayerTokens;

        const cs = await evaluate(tokens);
        if (cs !== null && cs !== undefined && cs > bestUniform.cs) {
            bestUniform = { cs, tokens: [...tokens] };
        }
    }

    if (!bestUniform.tokens) return;

    // --- Case B: front-loaded permutations (players 1 →)
    await nestedSweep({
        baseTokens: bestUniform.tokens,
        evaluate,
        slotsAt: frontLoadedSlots
    });

    // --- Case C: back-loaded permutations (players N-1 ←)
    await nestedSweep({
        baseTokens: bestUniform.tokens,
        evaluate,
        slotsAt: backLoadedSlots
    });

    // --- Case D: symmetric front/back loading
    await nestedSweep({
        baseTokens: bestUniform.tokens,
        evaluate,
        slotsAt: symmetricSlots
    });
}

function tokenKey(tokens) {
    return tokens.join(",");
}

function clonePlayer(player) {
    const clone = Object.assign(
        Object.create(Object.getPrototypeOf(player)),
        player
    );

    // Deep-clone mutable sim state
    clone.stats = structuredClone(player.stats);
    clone.rates = structuredClone(player.rates);
    clone.flags = structuredClone(player.flags);
    clone.artifacts = structuredClone(player.artifacts);


    // Explicit reset if needed

    return clone;
}

// Raises tokens one at a time, depth by depth, keeping a raise only while CS improves.
// slotsAt(depth, N) gives the players raised together at that depth (null when done):
// front-loaded goes 1 → N-1, back-loaded N-1 → 1, symmetric pairs both ends inward.
async function nestedSweep({
    baseTokens,
    evaluate,
    slotsAt,
    tokenCap = 12
}) {
    const N = baseTokens.length;
    const tokens = [...baseTokens];

    async function sweepAt(depth, localBestCS) {
        const slots = slotsAt(depth, N);
        if (!slots) return localBestCS;

        while (slots.every(i => tokens[i] < tokenCap)) {
            slots.forEach(i => tokens[i]++);

            const cs = await evaluate(tokens);
            if (cs === undefined) {
                // Already seen — don't roll back, just try next token value
                continue;
            }
            if (cs === null || cs <= localBestCS) {
                slots.forEach(i => tokens[i]--);
                break;
            }
            localBestCS = cs;
            localBestCS = await sweepAt(depth + 1, localBestCS);
        }

        return localBestCS;
    }

    await sweepAt(0, -Infinity);
}

const frontLoadedSlots = (depth, N) => (1 + depth < N ? [1 + depth] : null);
const backLoadedSlots = (depth, N) => (N - 1 - depth > 0 ? [N - 1 - depth] : null);
const symmetricSlots = (depth, N) => (1 + depth < N - 1 - depth ? [1 + depth, N - 1 - depth] : null);

function showOptimizerResults({ meanFlag, sweepResults, elapsedMs, evalCount }) {
    const container = document.getElementById("scenarioOutputContainer");
    const textarea = document.getElementById("scenarioOutput");
    const htmlOut = document.getElementById("scenarioHtmlOutput");

    const headerText = meanFlag ? "\nOptimized Tokens for Mean CS" : "\nOptimized Tokens for Max CS";

    // Clear only HTML output
    htmlOut.innerHTML = "";

    // Hide textarea
    textarea.style.display = "none";

    const sorted = [...sweepResults].sort((a, b) => b.cs - a.cs);

    // Build URL for best result
    const [data, data2, repeatedPrefix] = encodeState(state, { tokens: sorted[0].tokens });
    const base64Data = dataToBase64(data, data2);
    const version = repeatedPrefix ? currentURLEncodeVer.replace('-', '_') : currentURLEncodeVer;
    const url = `${window.location.origin}${window.location.pathname}?data=${version + base64Data}`;

    const pre = document.createElement("pre");
    pre.style.margin = "0";
    pre.appendChild(document.createTextNode(headerText));
    pre.appendChild(document.createTextNode("\n"));
    pre.appendChild(document.createTextNode(`Completed in ${formatDuration(elapsedMs)} (${evalCount} scenarios)\n`));

    // Best result link
    const bestLine = document.createElement("a");
    bestLine.href = url;
    bestLine.target = "_blank";
    bestLine.textContent = `Optimal Found: ${Math.round(sorted[0].cs)} — ${sorted[0].tokens.join(' ')}`;
    bestLine.style.color = "inherit";
    bestLine.style.textDecoration = "underline";
    bestLine.style.cursor = "pointer";

    pre.appendChild(bestLine);
    pre.appendChild(document.createTextNode("\n"));
    pre.appendChild(document.createTextNode(`\nCS - Tokens:\n`));



    for (let i = 0; i < Math.min(sorted.length, 10); i++) {
        const r = sorted[i];
        pre.appendChild(
            document.createTextNode(`${Math.round(r.cs)} — ${r.tokens.join(' ')}\n`)
        );
    }
    if (sorted.length > 10) {
        pre.appendChild(
            document.createTextNode(`And ` + (sorted.length - 10) + ` other cases checked... \n`)
        );
    }

    htmlOut.appendChild(pre);

    container.classList.remove("hidden");
}

// ─── PAGE CONTROLS ───────────────────────────────────────────────────────
// Collapsible cards: clicking a card header folds its body; the state is remembered
function toggleCard(header) {
    const body = header.nextElementSibling;
    const chevron = header.querySelector('.card-chevron');
    const collapsed = body.classList.toggle('card-body--collapsed');
    chevron.style.transform = collapsed ? 'rotate(180deg)' : '';
    const key = 'card-collapsed:' + header.querySelector('.card-title').textContent.trim();
    localStorage.setItem(key, collapsed ? '1' : '0');
}

document.addEventListener('click', e => {
    const header = e.target.closest('.card-header.collapsible');
    if (header) toggleCard(header);
});

// Number boxes with data-enforce clamp to their min/max as you type: "int" boxes
// (counts) round to whole numbers, "dec" boxes keep decimals
document.addEventListener('keyup', e => {
    const mode = e.target.dataset && e.target.dataset.enforce;
    if (mode === 'int') enforceMinMax(e.target);
    else if (mode === 'dec') enforceMinMaxDec(e.target);
});

// Quick Deflector / TE / SIAB inputs, the Sort button and Paste Player List
(function () {
    const input = document.getElementById("QPlayerInput");
    const errorMsg = document.getElementById("errorMsg");
    input.addEventListener("input", function () {
        let clean = this.value.replace(/[^\d\s]/g, '');
        const entries = clean.trim().split(/\s+/).filter(n => n !== '');
        if (entries.length > 5) {
            clean = entries.slice(0, 5).join(' ') + ' ';
            errorMsg.style.display = 'inline';
        } else {
            errorMsg.style.display = 'none';
        }
        this.value = clean;
    });
    input.onchange = () => applyQuickDeflectorInput();
    document.getElementById("QSetTEInput").onchange = () => applyQuickTEInput();

    const siabInput = document.getElementById("QSIABInput");
    siabInput.addEventListener("input", function () {
        let clean = this.value.replace(/[^\d\s]/g, '');
        const entries = clean.trim().split(/\s+/).filter(n => n !== '');
        if (entries.length > 3) clean = entries.slice(0, 3).join(' ') + ' ';
        this.value = clean;
    });
    siabInput.onchange = () => applyQuickSIABInput();
    document.getElementById("QSIABSlot").onchange = () => applyQuickSIABInput();
    document.getElementById("sortPlayersBtn").onclick = () => sortPlayers();
    document.getElementById("pastePlayerListBtn").onclick = () => applyPastedPlayerList();
    const pasteBox = document.getElementById("pastePlayerList");
    pasteBox.addEventListener("input", previewPastedPlayerList);
    // The "read as" box scrolls with the list, so their lines stay side by side
    pasteBox.addEventListener("scroll", () => { document.getElementById("pastePlayerPreview").scrollTop = pasteBox.scrollTop; });
    previewPastedPlayerList();
})();

// ── Sticky Summary Panel ──────────────────────
(function () {
    const panel      = document.getElementById('stickySummary');
    const header     = document.getElementById('stickySummaryHeader');
    const body       = document.getElementById('stickySummaryBody');
    const toggleIcon = document.getElementById('stickySummaryToggleIcon');
    const headRow    = document.getElementById('stickySummaryHead');
    const bodyRows   = document.getElementById('stickySummaryRows');
    const coopStats  = document.getElementById('stickySummaryCoopStats');
    const sourceTable = document.getElementById('playersTable');
    const coopTable   = document.getElementById('coopTable');

    let collapsed = false;

    header.addEventListener('click', () => {
        collapsed = !collapsed;
        body.classList.toggle('collapsed', collapsed);
        toggleIcon.textContent = collapsed ? '▼' : '▲';
    });

    function refreshCoopStats() {
        const rows = coopTable.querySelectorAll('tr');
        if (rows.length < 2) { coopStats.innerHTML = ''; return; }
        const cells = rows[1].querySelectorAll('td');
        const maxCSCell  = cells[2];
        const meanCSCell = cells[3];
        if (!maxCSCell || !meanCSCell) { coopStats.innerHTML = ''; return; }

        function statHTML(cell, label, refKey) {
            const firstText = Array.from(cell.childNodes)
                .find(n => n.nodeType === Node.TEXT_NODE);
            const val = firstText ? firstText.textContent.trim() : (cell.textContent.trim().split(' ')[0] || '—');
            if (!val) return '';

            const refVal = parseFloat(cell.dataset[refKey]);
            const curVal = parseFloat(val);
            let deltaSpan = '';
            let refLine = '';
            if (!isNaN(refVal) && !isNaN(curVal)) {
                const diff = Math.round((curVal - refVal) * 1e2) / 1e2;
                const sign = diff > 0 ? '+' : '';
                const colour = diff > 0 ? 'var(--green,#34d399)' : diff < 0 ? 'var(--red,#f87171)' : 'var(--text-muted)';
                if (diff !== 0) deltaSpan = ` <span style="color:${colour};font-size:10px">(${sign}${diff})</span>`;
                refLine = `<span style="font-size:9px;color:var(--text-muted);white-space:nowrap">ref:${refVal}</span>`;
            }
            return `<div style="display:flex;flex-direction:column;min-width:0">
                    <span class="coop-stat-label">${label}</span>
                    <span class="coop-stat-value" style="white-space:nowrap">${val}${deltaSpan}</span>
                    ${refLine}
                </div>`;
        }

        const maxHTML  = statHTML(maxCSCell,  'max CS',  'refMax');
        const meanHTML = statHTML(meanCSCell, 'mean CS', 'refMean');
        if (!maxHTML && !meanHTML) { coopStats.innerHTML = ''; return; }
        coopStats.innerHTML = maxHTML + `<div class="coop-stat-sep"></div>` + meanHTML;
    }

    function refreshSummary() {
        const rows = sourceTable.querySelectorAll('tbody tr, tr:not(:first-child)');
        const headerCells = sourceTable.querySelectorAll('th');

        // Find column indices
        let nameIdx = -1, csIdx = -1, refIdx = -1;
        headerCells.forEach((th, i) => {
            const text = th.textContent.trim().toLowerCase();
            if (text === 'player') nameIdx = i;
            if (text === 'cs') csIdx = i;
            if (th.classList.contains('reference-col')) refIdx = i;
        });

        // Fallback: player is col 0, CS is last col before ref
        if (nameIdx === -1) nameIdx = 0;
        if (csIdx === -1) csIdx = headerCells.length - 1 - (refIdx !== -1 ? 1 : 0);

        const dataRows = Array.from(rows).filter(r => r.querySelectorAll('td').length > 1);

        // Always show the panel (even with 0 rows — shows empty state)
        panel.classList.add('visible');

        // Build header
        headRow.innerHTML = '';
        const headers = ['Player', 'CS'];
        if (refIdx !== -1) headers.push('Ref CS');
        headers.forEach(h => {
            const th = document.createElement('th');
            th.textContent = h;
            headRow.appendChild(th);
        });

        // Build rows
        bodyRows.innerHTML = '';

        if (dataRows.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = refIdx !== -1 ? 3 : 2;
            td.textContent = 'No results yet';
            td.style.cssText = 'color:var(--text-muted);font-style:italic;text-align:center;padding:10px 8px;';
            tr.appendChild(td);
            bodyRows.appendChild(tr);
            return;
        }

        dataRows.forEach(row => {
            const cells = row.querySelectorAll('td');
            if (cells.length === 0) return;

            const tr = document.createElement('tr');

            // Name
            const nameTd = document.createElement('td');
            nameTd.textContent = cells[nameIdx]?.textContent?.trim() || '';
            tr.appendChild(nameTd);

            // CS — may contain "95<br>(+2)" from scripts.js
            const csTd = document.createElement('td');
            const sourceCS = cells[csIdx];
            const csRaw = sourceCS?.innerHTML?.trim() || '';
            const csParts = csRaw.split(/<br\s*\/?>/i);
            if (csParts.length > 1) {
                csTd.innerHTML = csParts[0].trim() + '<br><span class="diff-line">' + csParts[1].trim() + '</span>';
            } else {
                // Always render two lines so row height is stable
                csTd.innerHTML = (sourceCS?.textContent?.trim() || '') + '<br><span class="diff-line">&nbsp;</span>';
            }
            if (sourceCS?.classList.contains('increase')) csTd.classList.add('increase');
            if (sourceCS?.classList.contains('decrease')) csTd.classList.add('decrease');
            tr.appendChild(csTd);

            // Ref CS — always render two lines for stable height
            if (refIdx !== -1) {
                const refTd = document.createElement('td');
                const refSource = cells[refIdx];
                const refRaw = refSource?.textContent?.trim() || '';
                const match = refRaw.match(/^([^\(]+)(\(.*\))?$/s);
                const mainVal = match ? match[1].trim() : refRaw;
                const diffVal = (match && match[2]) ? match[2].trim() : '&nbsp;';
                refTd.innerHTML = mainVal + '<br><span class="diff-line">' + diffVal + '</span>';
                tr.appendChild(refTd);
            }

            bodyRows.appendChild(tr);
        });
    }

    // Show panel immediately; refreshSummary will populate it
    panel.classList.add('visible');
    refreshCoopStats();
    refreshSummary();
    const observer = new MutationObserver(refreshSummary);
    observer.observe(sourceTable, { childList: true, subtree: true, characterData: true });
    const coopObserver = new MutationObserver(refreshCoopStats);
    coopObserver.observe(coopTable, { childList: true, subtree: true, characterData: true });

    // Also re-check when ref column is added/removed
    const saveBtn = document.getElementById('saveReference');
    if (saveBtn) saveBtn.addEventListener('click', () => setTimeout(refreshSummary, 100));
})();

// Floating tooltip for .info-tip--down (escapes table overflow). With a mouse it shows on
// hover; on a touch screen a tap shows it and a second tap (or a tap anywhere else) hides it.
(function () {
    const tip = document.getElementById('floatingTip');
    let lastPointer = 'mouse';
    let shownFor = null;

    function positionTip(e) {
        const pad = 12;
        let x = e.clientX + pad;
        let y = e.clientY + pad;
        if (x + 220 > window.innerWidth) x = Math.max(pad, e.clientX - 220 - pad);
        if (y + tip.offsetHeight > window.innerHeight) y = e.clientY - tip.offsetHeight - pad;
        tip.style.left = x + 'px';
        tip.style.top  = y + 'px';
    }
    function show(el, e) {
        tip.textContent = el.dataset.tip;
        tip.classList.add('visible');
        shownFor = el;
        positionTip(e);
    }
    function hide() {
        tip.classList.remove('visible');
        shownFor = null;
    }

    // Touch taps also send mouse events; remember what the last pointer was so they're ignored
    document.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType || 'mouse'; }, true);

    // Use delegation so it works for dynamically generated elements (e.g. mean CS header)
    document.addEventListener('mouseover', function (e) {
        if (lastPointer === 'touch') return;
        const el = e.target.closest('.info-tip--down');
        if (el) show(el, e);
    });
    document.addEventListener('mousemove', function (e) {
        if (lastPointer !== 'touch' && tip.classList.contains('visible')) positionTip(e);
    });
    document.addEventListener('mouseout', function (e) {
        if (lastPointer === 'touch') return;
        if (e.target.closest('.info-tip--down')) hide();
    });
    document.addEventListener('click', function (e) {
        if (lastPointer !== 'touch') return;
        const el = e.target.closest('.info-tip--down');
        if (el && el !== shownFor) show(el, e);
        else hide();
    });
})();

// Apply the remembered collapsed state to each card
document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.card-header.collapsible').forEach(function (header) {
        const title = header.dataset.title;
        const key = 'card-collapsed:' + title;
        if (localStorage.getItem(key) === '1') {
            header.nextElementSibling.classList.add('card-body--collapsed');
            header.querySelector('.card-chevron').style.transform = 'rotate(180deg)';
        }
    });
    // Remove the temporary FOUC-prevention style now that classes are applied
    const fouc = document.getElementById('card-collapsed-fouc');
    if (fouc) fouc.remove();
});
