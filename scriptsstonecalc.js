'use strict';

// Used to encode integer to base 62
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

// ─── ARTIFACTS ───────────────────────────────────────────────────────────────
// Each list is one dropdown, in display order. Share links store each slot's position in
// its list, so moving, inserting or removing an entry changes what existing links load.
// An artifact has a name, its stone slots, its picture over its rarity background, and
// the multipliers the calculator reads; most artifacts change only one of them.
const IMAGES = 'https://staabass.netlify.app/images/';

const NEUTRAL_STATS = {
    layRateMult: 1,         // lay rate
    shipRateMult: 1,        // shipping rate
    habSpaceMult: 1,        // hab capacity
    deflectorPercent: 0     // coop lay-rate bonus, %
};

// type: 'metronome', 'compass', 'gusset', 'deflector', 'siab', 'threeSlot' or 'empty'
// rarity: 'L', 'E', 'R' or 'C'
function artifact(name, type, rarity, image, slots, stats = {}) {
    return { name, type, rarity, image, bgGif: `${IMAGES}${rarity}.gif`, slots, ...NEUTRAL_STATS, ...stats };
}

// A maker per artifact type. The name gives the tier picture and the rarity:
// metronome('T4L Metro', 3, 1.35) is afx_quantum_metronome_4.png over L.gif, 3 slots, layRateMult 1.35
const ofType = (type, file, stat) => (name, slots, value) =>
    artifact(name, type, name[2], `${IMAGES}afx_${file}_${name[1]}.png`, slots, stat ? { [stat]: value } : {});
const metronome = ofType('metronome', 'quantum_metronome', 'layRateMult');
const compass = ofType('compass', 'interstellar_compass', 'shipRateMult');
const gusset = ofType('gusset', 'ornate_gusset', 'habSpaceMult');
const deflector = ofType('deflector', 'tachyon_deflector', 'deflectorPercent');
const siab = ofType('siab', 'ship_in_a_bottle');    // no rate the calculator uses

// Placeholders: any legendary with 3 slots, and no artifact (standard permit)
const THREE_SLOT = artifact('3 Slot', 'threeSlot', 'L', IMAGES + 'RandomLeg.png', 3);
const EMPTY = artifact('Empty', 'empty', 'C', IMAGES + 'C.gif', 0);
const SIABS = [siab('T4L SIAB', 2), siab('T4E SIAB', 2), siab('T4R SIAB', 1)];

const itemsMetronome = [
    metronome('T4L Metro', 3, 1.35),
    metronome('T4E Metro', 2, 1.3),
    metronome('T4R Metro', 1, 1.27),
    metronome('T4C Metro', 0, 1.25),
    metronome('T3E Metro', 2, 1.2),
    THREE_SLOT,
    metronome('T3R Metro', 1, 1.17),
    metronome('T3C Metro', 0, 1.15),
    metronome('T2R Metro', 1, 1.12),
    metronome('T2C Metro', 0, 1.1),
    metronome('T1C Metro', 0, 1.05),
    ...SIABS,
    EMPTY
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
    THREE_SLOT,
    ...SIABS,
    EMPTY
];

const itemsGusset = [
    gusset('T4L Gusset', 3, 1.25),
    gusset('T4E Gusset', 2, 1.22),
    gusset('T2E Gusset', 2, 1.12),
    THREE_SLOT,
    gusset('T4C Gusset', 0, 1.2),
    gusset('T3R Gusset', 1, 1.16),
    gusset('T3C Gusset', 0, 1.15),
    gusset('T2C Gusset', 0, 1.1),
    gusset('T1C Gusset', 0, 1.05),
    ...SIABS,
    EMPTY
];

const itemsDeflector = [
    deflector('T4L Defl.', 2, 20),
    deflector('T4E Defl.', 2, 19),
    deflector('T4R Defl.', 1, 17),
    deflector('T4C Defl.', 0, 15),
    deflector('T3R Defl.', 1, 13),
    deflector('T3C Defl.', 0, 12),
    deflector('T2C Defl.', 0, 8),
    deflector('T1C Defl.', 0, 5),
    THREE_SLOT,
    EMPTY
];

const itemLists = [itemsMetronome, itemsCompass, itemsGusset, itemsDeflector];

// The four artifact dropdowns, in itemLists order
const ARTIFACT_IDS = ['Metro', 'Comp', 'Gusset', 'Defl'];

// Fills the four artifact dropdowns from their lists
function fillArtifactDropdowns() {
    ARTIFACT_IDS.forEach((id, index) => {
        document.getElementById(id).innerHTML = itemLists[index].map(item => `<option value="${item.name}">${item.name}</option>`).join('');
    });
}

// Shows the selected artifact's picture over its rarity background
function updateArtifactImages() {
    ARTIFACT_IDS.forEach((id, index) => {
        const name = document.getElementById(id).value;
        const slotItem = itemLists[index].find(item => item.name === name);
        const largeImg = document.getElementById(`${id}-large-img`);
        if (slotItem.image) {
            largeImg.src = slotItem.image;
            largeImg.style.display = 'block';
            largeImg.style.backgroundImage = `url(${slotItem.bgGif})`;
            largeImg.style.backgroundSize = 'cover';
        } else {
            largeImg.style.display = 'none';
        }
    });
}

// Picture of the artifact selected in one of the ARTIFACT_IDS dropdowns
function getArtifactImage(id) {
    const selectedName = document.getElementById(id).value;
    return itemLists[ARTIFACT_IDS.indexOf(id)].find(item => item.name === selectedName).image;
}

// ─── CALCULATOR ──────────────────────────────────────────────────────────────

// With max research, before colleggtibles, modifier and artifacts (the Sandbox's
// baseShipRate, baseLayRate per chicken and habSpace)
const BASE_SHIP_RATE = 2978359222414.5 * 2400;   // eggs/hr
const LAY_RATE_PER_CHICKEN = 332640;             // eggs/hr
const BASE_HAB_SPACE = 11340000000;              // chickens

// Stone pictures, as the results, cut-off table, coop lines and assumptions show them
const STONE_NAMES = { tachyon: 'Tachyon stone', quantum: 'Quantum stone' };
const stoneIcon = (stone, size) => `<img src="${IMAGES}afx_${stone}_stone_4.png" width="${size}" height="${size}" alt="${STONE_NAMES[stone]}">`;
const TACH_ICON = stoneIcon('tachyon', 35);
const QUANT_ICON = stoneIcon('quantum', 35);
const TACH_ICON_SM = stoneIcon('tachyon', 20);
const QUANT_ICON_SM = stoneIcon('quantum', 20);
const TACH_ICON_TXT = stoneIcon('tachyon', 15);
const QUANT_ICON_TXT = stoneIcon('quantum', 15);
// Picture of the selected Metronome or Gusset, for the cut-off table
const artifactIcon = id => '<img src="' + getArtifactImage(id) + '" width="20" height="20" alt="' + document.getElementById(id).value + '">';

const DEFLECTOR_ERROR = 'Error: When \"Total (incl. yours)\" is selected for deflector bonus, the input percentage should not be less than your own deflector. Increase the input percentage, or change to \"From Coop Mates\" if you do not wish to include your deflector in the percentage.';
const BAD_LINK = 'This link couldn\'t be read, so the default setup is shown below. <br>';
const WELCOME = 'Welcome! The URL updates with your inputs - You can set up your arti\'s and bookmark the link after for quick access. You can also just screenshot the stone cut off table at the bottom and never visit here again until you upgrade your arti\'s. For any issues or feature requests, contact @staabmia on discord <br>';

// Works out the rates and stones for the selected setup and updates the whole page.
// Runs on every change. notice (the welcome, or the bad-link note) replaces the
// edge-case comments.
function updateResults(notice = null) {
    updateArtifactImages();

    const setup = readSetup();
    const [layRate, shipRate, numTach, numQuant] = optimizeStones(setup.layRate, setup.shipRate, setup.stoneSlots);
    // "Total (incl. yours)" below your own deflector: an error replaces the results
    const deflectorError = setup.otherDeflectorPercent < 0 && document.getElementById('DeflectorSelect').selectedIndex === 1;

    showAssumptions();
    // showColleggtibleNotice();   // GATOREGG-NOTICE-TEMP (disabled)
    showResults(layRate, shipRate, numTach, numQuant, deflectorError);

    let infoHTML = notice || edgeCaseComments(setup, layRate, shipRate, numQuant);
    // Standard permit, or an artifact missing: no edge cases
    if (setup.numEmpty > 0) infoHTML = '';
    if (deflectorError) infoHTML = DEFLECTOR_ERROR;
    document.getElementById('info2Container').innerHTML = infoHTML;
    document.getElementById('info3Container').innerHTML = populationComment(setup, layRate, shipRate);

    updateUrlWithBase64('v-7' + encodeLink());
    showStoneCutOff(setup);
    showCoopStones(setup, deflectorError);
}

// Reads the inputs and sweeps the four artifacts. layRate and shipRate are the rates with the
// deflector bonus, colleggtibles, modifier and artifacts, before stones; the flags feed
// the edge-case comments and the cut-off table.
function readSetup() {
    let shipRate = BASE_SHIP_RATE * getColleggtibleShipRateMult() * getShipRateModifier();
    const { otherDeflectorPercent, otherDeflectorMult, totalDeflectorPercent } = getDeflectorBonus();
    let layRate = LAY_RATE_PER_CHICKEN * getLayRateModifier() * getColleggtibleLayRateMult() * BASE_HAB_SPACE * otherDeflectorMult * getColleggtibleHabSpaceMult();

    const setup = {
        otherDeflectorPercent,                      // deflector % from coopmates (0: solo)
        otherDeflectorMult,                         // its lay-rate multiplier
        totalDeflectorPercent,                      // total coop deflector %
        colleggtiblesMaxed: allColleggtiblesMaxed(),
        stoneSlots: 0,                              // # of stone slots
        hasT4RMetronome: false,                     // T4R Metro is equipped
        hasMetronome: false,                        // any Metro is equipped
        hasCompass: false,                          // any Compass is equipped
        hasGusset: false,                           // any Gusset is equipped
        metronomeMult: 1,                           // equipped Metro's lay-rate multiplier
        shipRateMult: 1,                            // product of all shipping multipliers
        metronomeSlots: 0,                          // slots in the Metronome-slot artifact
        habSpaceMult: 1,                            // product of all hab multipliers
        gussetSlots: undefined,                     // slots in the Gusset (if one is equipped)
        numSIABs: 0,                                // # of SIABs equipped
        numEmpty: 0,                                // # of Empty slots (standard permit)
        allLegendary: true                          // Metronome, Compass and Gusset slots all legendary
    };
    ARTIFACT_IDS.forEach((id, index) => {
        const name = document.getElementById(id).value;
        const slotItem = itemLists[index].find(item => item.name === name);
        // The coop list needs legendaries in these slots (a T4L SIAB counts, a 3 Slot doesn't)
        if (index < 3 && !(slotItem.rarity === 'L' && slotItem.type !== 'threeSlot')) {
            setup.allLegendary = false;
        }
        if (slotItem.type === 'empty')
            setup.numEmpty++;
        if (name === 'T4R Metro')
            setup.hasT4RMetronome = true;
        if (index === 0) {
            if (slotItem.type === 'metronome') {
                setup.hasMetronome = true;
                setup.metronomeMult = slotItem.layRateMult;
            }
            setup.metronomeSlots = slotItem.slots;
        }
        if (slotItem.type === 'compass') {
            setup.hasCompass = true;
        }
        if (slotItem.type === 'gusset') {
            setup.hasGusset = true;
            setup.gussetSlots = slotItem.slots;
        }
        if (slotItem.type === 'siab') {
            setup.numSIABs++;
        }
        setup.shipRateMult *= slotItem.shipRateMult;
        setup.habSpaceMult *= slotItem.habSpaceMult;
        setup.stoneSlots += slotItem.slots;

        layRate *= slotItem.layRateMult * slotItem.habSpaceMult;
        shipRate *= slotItem.shipRateMult;
    });
    setup.layRate = layRate;
    setup.shipRate = shipRate;
    return setup;
}

function showAssumptions() {
    document.getElementById('assContainer').innerHTML =
        'Max Common Research, Max Epic Research, Max Hyperloop, Full Habs (unless shipping limited), and enough T4 ' + TACH_ICON_TXT + '&' + QUANT_ICON_TXT + ' to reach optimal rate. <br>'
        + 'If you don\'t have enough T4 Stones available, you can use ' + '<a href=https://ei-coop-assistant.netlify.app/laying-set>Kaylier\'s website</a> that can use your EI# to lookup and optimize lower tier stones you have available';

}

// ===== GATOREGG-NOTICE-TEMP: START (added 2026-07-30, remove after ~2026-08-13) =====
// Disabled; kept as a skeleton for the next colleggtible. To use it again, uncomment this
// function and its call in updateResults(), the #gatoreggNotice span in stone-calc.html and the
// .gatoregg-popup rules in stone-calc-styles.css.
// One-time migration nudge: warn users still using the Modifier field to manually
// simulate the +5% lay rate bonus that Gatoregg now provides via its own dropdown.
// Auto-hides after 9s so it doesn't linger and become annoying.
// function showColleggtibleNotice() {
//     const gatoreggNotice = document.getElementById('gatoreggNotice');
//     if (!gatoreggNotice) return;
//     const modIdx = document.getElementById('Modifiers').selectedIndex; // 1 = "Lay Rate"
//     const modVal = parseFloat(document.getElementById('ModifierMultiplier').value);
//     const shouldShow = (modIdx === 1 && Math.abs(modVal - 1.05) < 0.0001);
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
// }
// ===== GATOREGG-NOTICE-TEMP: END =====

// Results table: lay rate + tachyon stones, shipping rate + quantum stones, delivery rate (q/hr)
function showResults(layRate, shipRate, numTach, numQuant, deflectorError) {
    const cells = document.getElementById('resultsTable').getElementsByTagName('tr')[1].getElementsByTagName('td');
    const quadrillions = rate => (Math.round(rate / 1e9) / 1e6).toString();
    cells[0].innerHTML = deflectorError ? ' ' : quadrillions(layRate) + "<br>" + numTach.toString() + " " + TACH_ICON;
    cells[1].innerHTML = deflectorError ? ' ' : quadrillions(shipRate) + "<br>" + numQuant.toString() + " " + QUANT_ICON;
    cells[2].innerHTML = deflectorError ? ' ' : quadrillions(Math.min(layRate, shipRate));
}

// Artifact swaps that could give a better rate ('No edge cases found.' if none)
function edgeCaseComments(setup, layRate, shipRate, numQuant) {
    const found = [];
    if (layRate > shipRate * 1.27 / 1.2 && setup.hasT4RMetronome)
        found.push('If available, T3E Metro gives better rate over T4R.  <br>');
    if (layRate / shipRate > setup.metronomeMult && setup.metronomeSlots < 3)
        found.push('If available, 3 slot legendary in place of ' + document.getElementById('Metro').value + ' in Metronome slot gives better rate.  <br>');
    if (shipRate / layRate > setup.shipRateMult && setup.hasCompass) {
        found.push('If available, 3 slot legendary in place of ' + document.getElementById('Comp').value + ' in Compass slot gives better rate.  <br>');
        if (!setup.hasMetronome)
            found.push('If available, a metronome should give a better rate.  <br>');
    }
    if (!setup.hasCompass && numQuant > 0)
        found.push('If available, any compass should give a better rate. It is rare, but possible for this issue to be a false-positive. <br>');
    if (layRate / shipRate > setup.habSpaceMult && setup.hasGusset)
        found.push('It may also be possible, once any other issues are resolved, to remove gusset for a 3 slot legendary <br>');
    if (shipRate > layRate && !setup.hasGusset)
        found.push('It may be possible that swapping in a gusset gives higher rate. It is rare, but possible for this issue to be a false-positive. <br>');
    if (setup.numSIABs > 1)
        found.push('How do you plan to equip more than 1 siab? Reporting you as an editor /s. <br>');
    return found.length ? 'One (or more) of the following conditions apply:  <br>' + found.join('') : 'No edge cases found. <br>';
}

// Chickens needed for the max delivery rate, and how much deflector can be lost before it drops
function populationComment(setup, layRate, shipRate) {
    if (!(layRate > shipRate))
        return 'You will need full habs to reach the above max delivery rate <br>';
    const otherDeflectorMult = setup.otherDeflectorMult;
    const chickens = Math.ceil(BASE_HAB_SPACE * setup.habSpaceMult * shipRate / layRate * getHabSpaceModifier() * getColleggtibleHabSpaceMult());
    return 'You will need at least ' + commafy(chickens) + ' chickens to reach the above max delivery rate. '
        + 'With Full Habs, you can lose up to ' + Math.min(Math.floor((otherDeflectorMult - 1) * 100 - (otherDeflectorMult * shipRate / layRate - 1) * 100), Math.round((otherDeflectorMult - 1) * 100)) + '% in deflectors before your delivery rate starts decreasing. <br>';
}

// Stone cut-off table: which stones to run at each coop deflector %, then from which
// deflector % the Gusset and/or Metronome can be swapped for 3-slot legendaries
function showStoneCutOff(setup) {
    const table = document.getElementById('stoneCutOff');
    const deflectorSelect = document.getElementById('DeflectorSelect');
    const row = (...cells) => '<tr><th>' + cells.join('</th><th>') + '</th></tr>';
    if (setup.stoneSlots == 0) {
        table.innerHTML = row('No Stones Needed');
        return;
    }

    // "Total (incl. yours)" adds your own deflector to every % shown; its header (and the
    // select) turn amber so it isn't mistaken for "From Coop Mates"
    const includesOwn = deflectorSelect.selectedIndex != 0;
    const ownDeflectorPercent = includesOwn ? itemLists[3].find(item => item.name === document.getElementById('Defl').value).deflectorPercent : 0;
    const color = includesOwn ? '#b45309' : '';
    deflectorSelect.style.backgroundColor = color;
    const shownPercent = p => (p + ownDeflectorPercent).toString() + '%';
    const stones = (tach, quant) => tach.toString() + TACH_ICON_SM + '  ' + quant.toString() + QUANT_ICON_SM;
    const swapRow = (fromPercent, maxRate, swapLabel) => row(fromPercent + ' and higher <br>(Max Rate @ ' + maxRate + ')', swapLabel);

    // Stones at 0% deflector (with no deflector in the lay rate)
    const [layRateAtZero, shipRateAtZero, , quantAtZero] = optimizeStones(setup.layRate / setup.otherDeflectorMult, setup.shipRate, setup.stoneSlots);
    let html = row(includesOwn ? 'Deflector (Total Incl. Yours)' : 'Deflector (From Coop Mates)', 'Stones');

    // Each step of deflector swaps one tachyon for a quantum. lastSwapPercent is the deflector %
    // at the last swap; before any swap (every stone already quantum) it is the step below 0%.
    let lastSwapPercent = (shipRateAtZero / layRateAtZero * Math.pow(1.05, -1) - 1) * 100;
    let rangeStart = 0;
    let quant = quantAtZero;
    for (let step = 0; quant < setup.stoneSlots; step++, quant++) {
        lastSwapPercent = (shipRateAtZero / layRateAtZero * Math.pow(1.05, step * 2 + 1) - 1) * 100;
        const rangeEnd = Math.ceil(lastSwapPercent);
        html += row(Math.round(rangeStart + ownDeflectorPercent).toString() + '% - ' + Math.round(rangeEnd - 1 + ownDeflectorPercent).toString() + '%', stones(setup.stoneSlots - quant, quant));
        rangeStart = rangeEnd;
    }
    // A lay-rate multiplier (relative to 0% deflector) as a deflector %, never below 0%
    const deflectorPercentFor = mult => Math.max(0, Math.ceil((mult - 1) * 100));
    const lastSwapMult = 1 + lastSwapPercent / 100;
    // Every stone quantum from here; max rate once lay rate passes the last quantum's shipping
    html += row((rangeStart + ownDeflectorPercent).toString() + '% and higher <br> (Max Rate @ ' + shownPercent(deflectorPercentFor(lastSwapMult * 1.05)) + ')', stones(setup.stoneSlots - quant, quant));

    // Swapping in a 3-slot legendary trades the artifact's bonus for (3 - its slots) stones
    const habSpaceMult = setup.habSpaceMult, metronomeMult = setup.metronomeMult;
    if (setup.hasGusset) {
        html += swapRow(shownPercent(deflectorPercentFor(lastSwapMult * habSpaceMult * 1.05 / Math.pow(1.05, 3 - setup.gussetSlots))), shownPercent(deflectorPercentFor(lastSwapMult * habSpaceMult * 1.05 * Math.pow(1.05, 3 - setup.gussetSlots))),
            artifactIcon('Gusset') + ' to 3 slot');
    }
    if (setup.hasMetronome) {
        html += swapRow(shownPercent(deflectorPercentFor(lastSwapMult * metronomeMult * 1.05 / Math.pow(1.05, 3 - setup.metronomeSlots))), shownPercent(deflectorPercentFor(lastSwapMult * metronomeMult * 1.05 * Math.pow(1.05, 3 - setup.metronomeSlots))),
            artifactIcon('Metro') + ' to 3 slot');
        if (setup.hasGusset) {
            const freedSlots = 6 - setup.gussetSlots - setup.metronomeSlots;
            html += swapRow(shownPercent(deflectorPercentFor(lastSwapMult * habSpaceMult * metronomeMult * 1.05 / Math.pow(1.05, freedSlots))), shownPercent(deflectorPercentFor(lastSwapMult * habSpaceMult * metronomeMult * 1.05 * Math.pow(1.05, freedSlots))),
                artifactIcon('Metro') + '&' + artifactIcon('Gusset') + ' to 3 slots');
        }
    }
    table.innerHTML = html;
    table.rows[0].cells[0].style.backgroundColor = color;
}

// Coop stones for other deflectors: shown when the Metronome, Compass and Gusset slots are
// all legendary with a compass equipped and every colleggtible at 5%. Not shown when there
// is no deflector from coopmates (solo: the box is 0, or your own deflector % for the
// total), or while the deflector error shows (total below your own deflector).
function showCoopStones(setup, deflectorError) {
    const solo = setup.otherDeflectorPercent === 0;
    document.getElementById('coopOutput').style.display = 'none';
    document.getElementById('coopLines').textContent = '';
    document.getElementById('copyCoopBtn').disabled = true;
    if (setup.allLegendary && setup.hasCompass && !solo && setup.colleggtiblesMaxed && !deflectorError) {
        writeCoopStones(setup.layRate / setup.otherDeflectorMult, setup.shipRate, setup.totalDeflectorPercent, TACH_ICON_SM, QUANT_ICON_SM, setup.habSpaceMult);
    }
}

// Lists the stones (and minimum population) for each deflector a coopmate might run,
// with a copy button that formats the list for Discord
function writeCoopStones(layRate, shipRate, totalDeflectorPercent, tachIcon, quantIcon, habSpaceMult) {
    // One row per deflector a coopmate might run: their stone slots, and the deflector % the
    // rest of the coop gives them. A total below that deflector's own % means nobody in the
    // coop can be running it, so that row is left out (and with no rows, so is the list).
    const scenarios = [
        { name: 'T4L Deflector', stoneSlots: 10, otherDeflectorPercent: totalDeflectorPercent - 20 },
        { name: 'T4E Deflector', stoneSlots: 10, otherDeflectorPercent: totalDeflectorPercent - 19 },
        { name: 'T4R Deflector', stoneSlots: 9, otherDeflectorPercent: totalDeflectorPercent - 17 },
        { name: 'T4C Deflector', stoneSlots: 8, otherDeflectorPercent: totalDeflectorPercent - 15 },
        { name: 'T3R Deflector', stoneSlots: 9, otherDeflectorPercent: totalDeflectorPercent - 13 }
    ].filter(scene => scene.otherDeflectorPercent >= 0);
    if (scenarios.length === 0) return;

    const lines = [];
    lines.push('Coop Stones:');
    document.getElementById('copyCoopBtn').disabled = false;

    // Max population (full habs) for these configs. This function only runs when all leggies are
    // equipped, so the gusset is always T4L here - same maxPop applies to every scenario below.
    const maxPop = BASE_HAB_SPACE * habSpaceMult * getHabSpaceModifier() * getColleggtibleHabSpaceMult();
    // Round hab space DOWN to the nearest 0.1b, so it's never overstated
    const maxPopRounded = Math.floor(maxPop / 1e8) / 10;
    let anyPop = false;

    scenarios.forEach(scene => {
        const [scenarioLayRate, scenarioShipRate, numTach, numQuant] =
            optimizeStones(layRate * (1 + scene.otherDeflectorPercent / 100), shipRate, scene.stoneSlots);
        const tachPad = numTach < 10 ? ' ' : '';
        const quantPad = numQuant < 10 ? ' ' : '';

        // Population needed to hit the max delivery rate for this config. Only shipping-limited
        // setups (layRate > shipRate) cap out below full habs - otherwise max pop is required, so show nothing.
        let popStr = '';
        if (scenarioLayRate > scenarioShipRate) {
            // Round required chickens UP to the nearest 0.1b, so it's never understated
            const popRounded = Math.ceil(maxPop * scenarioShipRate / scenarioLayRate / 1e8) / 10;
            // Compare the two rounded figures. Anything that lands on (or above) rounded hab space
            // is effectively full habs, so show nothing rather than a number that reads like max.
            if (popRounded < maxPopRounded) {
                anyPop = true;
                popStr = '   ' + (popRounded.toFixed(1) + 'b').padStart(6) + ' pop';
            }
        }
        lines.push(
            `${scene.name}:   ` + tachPad + `${numTach} ${tachIcon} ` + quantPad + `${numQuant} ${quantIcon}   ${(Math.round(Math.min(scenarioLayRate, scenarioShipRate) / 1e12) / 1e3).toFixed(3).padStart(6) } q/hr` + popStr
        );
    });

    const base64Data = encodeLink([0, 0, 0, 0, totalDeflectorPercent]);
    const url = `${window.location.origin}${window.location.pathname}?data=${'v-7' + base64Data}`;
    lines.push('Assuming all colleggtibles. Based on T4L metro / compass / gusset and total coop deflector boost of ' + totalDeflectorPercent + `%`);
    if (anyPop)
        lines.push('Pop = minimum chickens needed to hit that rate. No pop listed = full habs required.');

    document.getElementById('coopOutput').style.display = 'block';
    document.getElementById('coopLines').innerHTML = lines.join('\n');

    document.getElementById('copyCoopBtn').onclick = () => {
        const copyText = lines
            .join('\n')
            .replaceAll(tachIcon, ':afx_tachyon_stone_4:')
            .replaceAll(quantIcon, ':afx_quantum_stone_4: ')
            .replaceAll(totalDeflectorPercent + '%', '[' + totalDeflectorPercent + '%](' + url + ')')
            .replaceAll('Coop', '## Coop');

        navigator.clipboard.writeText(copyText);
    };
}

// Spends stoneSlots stones one at a time, each on whichever rate is lower.
// Returns [layRate, shipRate, numTach, numQuant].
function optimizeStones(layRate, shipRate, stoneSlots) {
    let numTach = 0;
    let numQuant = 0;
    for (let i = 0; i < stoneSlots; i++) {
        if (layRate < shipRate) {
            layRate *= 1.05;
            numTach++;
        } else {
            shipRate *= 1.05;
            numQuant++;
        }
    }
    return [layRate, shipRate, numTach, numQuant];
}

// String formatting to add commas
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

// Colleggtible dropdowns list 5%, 3%, 2%, 1%, 0% (4% was removed): how many percent
// short of 5% the selected option is
function colleggtibleMissingPercent(id) {
    const index = document.getElementById(id).selectedIndex;
    return index > 0 ? index + 1 : index;
}
function colleggtibleMult(id) {
    return 1 + (5 - colleggtibleMissingPercent(id)) / 100;
}

const COLLEGGTIBLE_IDS = ['ShipColleggtibles', 'ShipColleggtibles2', 'ELRColleggtibles', 'ELRColleggtibles2', 'HabColleggtibles'];
function allColleggtiblesMaxed() {
    return COLLEGGTIBLE_IDS.every(id => colleggtibleMissingPercent(id) == 0);
}

// Shipping colleggtibles (Carbon Fiber, Pumpkin)
function getColleggtibleShipRateMult() {
    return colleggtibleMult('ShipColleggtibles') * colleggtibleMult('ShipColleggtibles2');
}
// Lay-rate colleggtibles (Silicon, Gatoregg)
function getColleggtibleLayRateMult() {
    return colleggtibleMult('ELRColleggtibles') * colleggtibleMult('ELRColleggtibles2');
}
// Hab colleggtible (Pegg)
function getColleggtibleHabSpaceMult() {
    return colleggtibleMult('HabColleggtibles');
}

// Modifier dropdown: 0 = Hab Capacity, 1 = Lay Rate, 2 = Shipping Rate
function modifierType() {
    return document.getElementById('Modifiers').selectedIndex;
}

// The modifier multiplier box; empty (or not a number) counts as 1x
function modifierMult() {
    const m = parseFloat(document.getElementById('ModifierMultiplier').value);
    return isNaN(m) ? 1 : m;
}

// Shipping-rate multiplier from the modifier
function getShipRateModifier() {
    return (modifierType() > 1) ? modifierMult() : 1;
}

// Lay-rate multiplier from the modifier (hab capacity also raises lay rate)
function getLayRateModifier() {
    return (modifierType() < 2) ? modifierMult() : 1;
}

// Hab-capacity multiplier from the modifier
function getHabSpaceModifier() {
    return (modifierType() < 1) ? modifierMult() : 1;
}

// Deflector bonus. The select says whether the typed % is from coopmates only (0) or
// includes yours (1); an empty box means no deflector from coopmates (0%, or your own
// deflector % for the total). Returns the coopmates' deflector % (whole number), its
// lay-rate multiplier, and the total coop deflector %.
function getDeflectorBonus() {
    const includesOwn = document.getElementById('DeflectorSelect').selectedIndex !== 0;
    const ownDeflector = itemLists[3].find(item => item.name === document.getElementById('Defl').value);
    let typedPercent = parseInt(document.getElementById('DeflBonus').value);
    if (isNaN(typedPercent)) typedPercent = includesOwn ? ownDeflector.deflectorPercent : 0;

    const otherDeflectorPercent = includesOwn ? typedPercent - ownDeflector.deflectorPercent : typedPercent;
    return {
        otherDeflectorPercent,
        otherDeflectorMult: 1 + otherDeflectorPercent / 100,
        totalDeflectorPercent: includesOwn ? typedPercent : typedPercent + ownDeflector.deflectorPercent
    };
}

// ─── SHARE LINKS ─────────────────────────────────────────────────────────────
// ?data=<3-character version><base64 typed values>=<base62 dropdown indices>
// The typed values are the modifier multiplier and the deflector %. The indices start with
// a '1', then the dark-mode digit (not in v-1), then two digits per dropdown below.
// v-2 links are not read; anything that can't be read shows the default setup.
const SEPARATOR = '-';
const LINK_BASE = ['Metro', 'Comp', 'Gusset', 'Defl', 'ShipColleggtibles'];
const LINK_FIELDS = {
    'v-1': [...LINK_BASE, 'Modifiers'],
    'v-3': [...LINK_BASE, 'ShipColleggtibles2', 'Modifiers', 'DeflectorSelect'],
    'v-4': [...LINK_BASE, 'ShipColleggtibles2', 'Modifiers', 'DeflectorSelect'],
    'v-5': [...LINK_BASE, 'ShipColleggtibles2', 'ELRColleggtibles', 'Modifiers', 'DeflectorSelect'],
    'v-6': [...LINK_BASE, 'ShipColleggtibles2', 'ELRColleggtibles', 'HabColleggtibles', 'Modifiers', 'DeflectorSelect'],
    'v-7': [...LINK_BASE, 'ShipColleggtibles2', 'ELRColleggtibles', 'ELRColleggtibles2', 'HabColleggtibles', 'Modifiers', 'DeflectorSelect']
};
// In v-3 and v-4 links the shipping colleggtibles still had a 4% option
const OLD_SHIPPING_OPTIONS = ['v-3', 'v-4'];

// Loads the page from its link (or the default setup) and runs the calculator
function loadDataFromUrl() {
    fillArtifactDropdowns();
    const base64Data = new URLSearchParams(window.location.search).get('data');
    if (!base64Data) {
        updateResults(WELCOME);
        return;
    }
    try {
        decodeLink(base64Data);
        updateResults();
    } catch (e) {
        resetInputs();
        updateResults(BAD_LINK);
    }
}

// Puts every input back to its default (the first option, the box's starting value)
function resetInputs() {
    document.querySelectorAll('.container select').forEach(el => { el.selectedIndex = 0; });
    for (const id of ['ModifierMultiplier', 'DeflBonus']) {
        const el = document.getElementById(id);
        el.value = el.defaultValue;
    }
}

// Reads a share link into the page; throws if it can't be read
function decodeLink(base64Data) {
    const ver = base64Data.slice(0, 3);
    const fields = LINK_FIELDS[ver];
    if (!fields) throw new Error('unknown link version ' + ver);
    const splitData = base64Data.slice(3).split('=');
    const data = base64ToData(splitData[0]).split(SEPARATOR);
    const singleStr = unchunk16(splitData[1]).split('');

    document.getElementById('ModifierMultiplier').value = convertStringBack(data[0]);
    document.getElementById('DeflBonus').value = convertStringBack(data[1]);

    let cnt = 1; // skip the leading '1'
    if (ver !== 'v-1') {
        setDarkMode(singleStr[cnt] !== '0');
        cnt++;
    }
    fields.forEach((id, position) => {
        let index = parseInt(singleStr[cnt] + singleStr[cnt + 1]);
        if (OLD_SHIPPING_OPTIONS.includes(ver) && (position == 4 || position == 5))
            index = Math.max(index - 1, 0);
        document.getElementById(id).selectedIndex = index;
        cnt += 2;
    });
}

// Builds the share-link data (everything after the version): base64 of the typed values,
// '=', base62 of the dropdown indices. With coopArtifacts ([4 artifact indices, deflector %])
// it builds the link for the coop-stones list instead: those artifacts, "Total (incl. yours)".
function encodeLink(coopArtifacts = null) {
    const data = [];
    const indexArrayStr = [];
    // Start with a leading 1. This way, converting chunks of 16 to integers will not remove leading 0's (e.g. '00045' => int 100045, instead of int 45)
    // This actually might be redundant to the added '8' inside chunk16(), but don't want to remove
    indexArrayStr.push('1');
    // Dark mode preference
    indexArrayStr.push(document.getElementById('modeToggle').checked ? 1 : 0);
    // Index of each dropdown, two digits each
    let itemsToSweep = LINK_FIELDS['v-7'];
    if (coopArtifacts != null) {
        for (let i = 0; i < 4; i++) {
            indexArrayStr.push(coopArtifacts[i] < 10 ? '0' + coopArtifacts[i] : coopArtifacts[i]);
        }
        // the colleggtibles and modifier, then "Total (incl. yours)"
        itemsToSweep = LINK_FIELDS['v-7'].slice(4, -1);
    }
    itemsToSweep.forEach(item => {
        const index = document.getElementById(item).selectedIndex;
        indexArrayStr.push(index < 10 ? '0' + index : index);
    });
    // Force to total deflector
    if (coopArtifacts != null)
        indexArrayStr.push('01');
    const indexData = chunk16(indexArrayStr.join(''));

    // Typed values are encoded with base64
    data.push(convertString(document.getElementById('ModifierMultiplier').value));
    if (coopArtifacts != null) {
        data.push(convertString(coopArtifacts[4]));
    } else {
        data.push(convertString(document.getElementById('DeflBonus').value));
    }

    // base64 of the typed values, without its '=' padding
    const dataB64 = btoa(encodeURIComponent(data.join(SEPARATOR))).split('=');
    return dataB64[0] + "=" + indexData;
}

// Splits a string of digits into chunks of 15, puts an '8' in front of each (so leading
// zeros survive and every chunk encodes to 9 characters) and encodes each with base62
function chunk16(x) {
    let dataEncoded62 = '';
    // If length of input < 16, just encode the whole thing
    if (x.length < 16)
        return base62.encode(parseInt(x));
    else {
        const n = Math.floor(x.length / 15);
        for (let i = 0; i < n; i++) {
            const tmp = '8' + x.slice(i * 15, 15 + i * 15);
            dataEncoded62 += base62.encode(parseInt(tmp));
        }
        // Get remaining chunk of data, encode, and save
        const tmp = x.slice(n * 15);
        dataEncoded62 += base62.encode(parseInt('8' + tmp));
    }
    return dataEncoded62;
}

// This does the exact opposite of chunk16()
function unchunk16(dataEncoded62) {
    let x = '';
    const len = 9; // All encoded chunks should be len of 9
    // If length of input < 10, just decode the whole thing
    if (dataEncoded62.length < 10)
        return base62.decode(dataEncoded62).toString();
    else {
        const n = Math.floor(dataEncoded62.length / len);
        for (let i = 0; i < n; i++) {
            // Convert back to integer, convert to string, remove the first '8'
            x += base62.decode(dataEncoded62.slice(i * len, len + i * len)).toString().slice(1);
        }
        // Get remaining chunk of data, decode, and save
        const tmp = dataEncoded62.slice(n * len, dataEncoded62.length);
        x += base62.decode(tmp).toString().slice(1);
    }
    return x;
}

// Typed values go into links with '.' written as 'p'
function convertString(data) {
    return data.toString().replace(/\./g, 'p');
}

// Reverses convertString (only the first 'p', as links have always been read)
function convertStringBack(data) {
    return data.replace('p', '.');
}

// Function to decode base64 string to data
function base64ToData(base64) {
    return decodeURIComponent(atob(base64));
}

// Replaces the page URL (without a new history entry) with this link data
function updateUrlWithBase64(base64Data) {
    const newUrl = `${window.location.origin}${window.location.pathname}?data=${base64Data}`;
    window.history.replaceState({}, '', newUrl);
}

// ─── PAGE CONTROLS ───────────────────────────────────────────────────────────

// Dark/light mode (the toggle starts checked in the HTML)
function setDarkMode(on) {
    document.getElementById('modeToggle').checked = on;
    document.body.classList.toggle('dark-mode', on);
    document.body.classList.toggle('light-mode', !on);
}
document.getElementById('modeToggle').addEventListener('change', e => {
    setDarkMode(e.target.checked);
    updateResults();
});

// The dropdowns re-run the calculator when changed, the two number boxes as you type
const CALCULATOR_SELECTS = new Set([...ARTIFACT_IDS, ...COLLEGGTIBLE_IDS, 'Modifiers', 'DeflectorSelect']);
document.addEventListener('change', e => {
    if (CALCULATOR_SELECTS.has(e.target.id)) updateResults();
});
document.addEventListener('input', e => {
    if (e.target.id === 'ModifierMultiplier' || e.target.id === 'DeflBonus') updateResults();
});

// Shows / hides the stone cut-off table
const toggleButton = document.getElementById('toggleStoneCutOff');
toggleButton.addEventListener('click', () => {
    const cutOffTable = document.getElementById('stoneCutOff');
    if (cutOffTable.style.display === 'none' || cutOffTable.style.display === '') {
        cutOffTable.style.display = 'table';
        toggleButton.textContent = 'Hide Stone Cut Off Table';
    } else {
        cutOffTable.style.display = 'none';
        toggleButton.textContent = 'View Stone Cut Off Table';
    }
});

// Shows / hides the assumptions
const assumptionsButton = document.getElementById('assVis');
assumptionsButton.addEventListener('click', () => {
    const assumptionsHeading = document.getElementById('assHead');
    const assumptionsBox = document.getElementById('assContainer');
    if (assumptionsHeading.style.display === 'none') {
        assumptionsHeading.style.display = '';
        assumptionsBox.style.display = '';
        assumptionsButton.textContent = 'Hide Assumptions';
    } else {
        assumptionsHeading.style.display = 'none';
        assumptionsBox.style.display = 'none';
        assumptionsButton.textContent = 'View Assumptions';
    }
});

// Saved card states. Some browsers block site storage (reading it throws); the page then
// works the same, it just doesn't remember collapsed cards.
function readStored(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
}
function store(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* storage blocked */ }
}

// Collapsible cards. The open/closed state is stored per card title, so it survives reloads.
function toggleCard(header) {
    const body = header.nextElementSibling;
    const chevron = header.querySelector('.card-chevron');
    const collapsed = body.classList.toggle('card-body--collapsed');
    chevron.style.transform = collapsed ? 'rotate(180deg)' : '';
    const key = 'card-collapsed:' + header.querySelector('.card-title').textContent.trim();
    store(key, collapsed ? '1' : '0');
}

// Artifact card: only collapse the dropdowns (label+image stay visible)
function toggleArtifactCard(header) {
    const card = header.closest('.card');
    const chevron = header.querySelector('.card-chevron');
    const dropdowns = card.querySelectorAll('.arti-dropdown');
    const labels = card.querySelectorAll('.arti-label');
    const isCollapsed = dropdowns[0].classList.contains('arti-dropdown--hidden');
    dropdowns.forEach(d => d.classList.toggle('arti-dropdown--hidden', !isCollapsed));
    labels.forEach(l => l.classList.toggle('arti-dropdown--hidden', !isCollapsed));
    chevron.style.transform = !isCollapsed ? 'rotate(180deg)' : '';
    const key = 'card-collapsed:Artifact Selection';
    store(key, !isCollapsed ? '1' : '0');
}

// Collapses the cards that were collapsed last visit
function applyCollapsedStates() {
    document.querySelectorAll('.card-header.collapsible').forEach(header => {
        const titleEl = header.querySelector('.card-title');
        const title = titleEl ? titleEl.textContent.trim() : '';
        const key = 'card-collapsed:' + title;
        const stored = readStored(key);
        if (stored === '1') {
            if (title === 'Artifact Selection') {
                const card = header.closest('.card');
                const chevron = header.querySelector('.card-chevron');
                card.querySelectorAll('.arti-dropdown').forEach(d => d.classList.add('arti-dropdown--hidden'));
                card.querySelectorAll('.arti-label').forEach(l => l.classList.add('arti-dropdown--hidden'));
                chevron.style.transform = 'rotate(180deg)';
            } else {
                const body = header.nextElementSibling;
                const chevron = header.querySelector('.card-chevron');
                body.classList.add('card-body--collapsed');
                chevron.style.transform = 'rotate(180deg)';
            }
        }
    });
}

// Card headers (data-collapse="dropdowns": the artifact card, which keeps its pictures)
document.addEventListener('click', e => {
    const header = e.target.closest('.card-header.collapsible');
    if (!header) return;
    if (header.dataset.collapse === 'dropdowns') toggleArtifactCard(header);
    else toggleCard(header);
});

applyCollapsedStates();

// The script is at the end of <body>, so the page is ready: load the link now
loadDataFromUrl();
