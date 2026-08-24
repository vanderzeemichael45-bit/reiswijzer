import assert from 'node:assert/strict';
import test from 'node:test';
import { candidateSource, loadFunctions } from './helpers/candidate-harness.mjs';

const location = { href: 'https://9292.nl/' };
const { rwApiEndpointKey, rwComparablePlanUrl } = loadFunctions(
  ['rwApiEndpointKey', 'rwComparablePlanUrl'],
  { URL, location }
);

const { rwAmsterdamWallTimeIso } = loadFunctions(
  ['rwTimeZoneOffsetMinutes', 'rwAmsterdamWallTimeIso'],
  { Date, Intl, Object, Number, String }
);

const { segmentTotals } = loadFunctions(['segmentTotals'], { Math, Number });

test('temporary validation headers are scoped to their API endpoint', () => {
  assert.equal(rwApiEndpointKey('https://web-api.9292.nl/api/v1/locations?query=Sneek'), '/api/v1/locations');
  assert.equal(rwApiEndpointKey('https://web-api.9292.nl/api/v1/plans?from=a&to=b'), '/api/v1/plans');
  assert.equal(rwApiEndpointKey('https://web-api.9292.nl/api/v1/journey/abc'), '/api/v1/journey');
  assert.notEqual(rwApiEndpointKey('https://web-api.9292.nl/api/v1/locations'), rwApiEndpointKey('https://web-api.9292.nl/api/v1/plans'));
});

test('native plan capture matching ignores harmless planner defaults', () => {
  const requested = 'https://web-api.9292.nl/api/v1/plans?from=a&to=b&requestType=Departure&dateTime=2026-08-20T09%3A29%3A00.000Z&previewsAfter=7';
  const native = 'https://web-api.9292.nl/api/v1/plans?to=b&from=a&requestType=Departure&dateTime=2026-08-20T09%3A29%3A00.000Z&previewsAfter=5';
  assert.equal(rwComparablePlanUrl(requested), rwComparablePlanUrl(native));
});

test('gear button has a standalone diagnostics fallback', () => {
  assert.match(candidateSource, /if\(!d\)\{rwOpenNativeDiagnostics\(\);return;\}/);
});

test('automatic diagnostics never operate the hidden native planner', () => {
  const start = candidateSource.indexOf('async function rwRunSelfDiagnostics');
  const end = candidateSource.indexOf('function rwResetToPlannerHome', start);
  const diagnostics = candidateSource.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(diagnostics, /rw9292JsonSelfHealing\(/);
  assert.match(diagnostics, /rwHealthRequestUrls\.add\(plansUrl\)/);
});

test('planner opens the native calendar from the full date field', () => {
  assert.doesNotMatch(candidateSource, /id="rwPlannerDatePicker"/);
  assert.match(candidateSource, /data-rw-date-control><input id="rwPlannerDate" type="date" aria-label="Datum"/);
  assert.match(candidateSource, /dateControl\?\.addEventListener\('click',\(\)=>openPicker\(ownDate\)\)/);
  assert.match(candidateSource, /typeof input\.showPicker==='function'/);
});

test('planner has a browser-independent hour and minute picker', () => {
  assert.match(candidateSource, /id="rwPlannerTimePicker"/);
  assert.match(candidateSource, /id="rwPlannerTimePopover"/);
  assert.match(candidateSource, /id="rwPlannerHour"/);
  assert.match(candidateSource, /id="rwPlannerMinute"/);
  assert.match(candidateSource, /id="rwPlannerTimeApply"/);
  assert.match(candidateSource, /ownTime\.value=`\$\{hour\}:\$\{minute\}`;syncTime\(\)/);
});

test('profile save and header controls return to a compact planner state', () => {
  assert.match(candidateSource, /closest\('\[data-rw-dashboard="profile"\]'\)/);
  assert.match(candidateSource, /if\(d\?\.open\)\{rwResetToPlannerHome\(\);return;\}/);
  assert.match(candidateSource, /rw-native-diagnostics/);
});

test('result date metadata only reads a journey captured for the selected result', () => {
  assert.doesNotMatch(candidateSource, /rwRawJourneyFor\(/);
  assert.match(candidateSource, /const raw=rwJourneyReadyFor\(journey\)\?lastCapturedJourney:null/);
});

test('native planner fallback uses the visible 9292 date format and radio mode', () => {
  assert.match(candidateSource, /padStart\(2,'0'\)\}-\$\{String\(dateTime\.getMonth\(\)\+1\)\.padStart\(2,'0'\)\}-\$\{dateTime\.getFullYear\(\)\}/);
  assert.match(candidateSource, /querySelectorAll\('input\[type="radio"\]'\)/);
  assert.match(candidateSource, /rwSelectNativeRequestMode\(requestType\)/);
});

test('native API bootstrap restores focus to the ReisWijzer location field', () => {
  assert.match(candidateSource, /const active=document\.activeElement/);
  assert.match(candidateSource, /restoreVisibleFocus\(\)/);
  assert.match(candidateSource, /setSelectionRange\(selection\.start,selection\.end\)/);
  assert.match(candidateSource, /input\.focus\?\.\(\{preventScroll:true\}\);\s*restoreVisibleFocus\(\);\s*const enc=/);
});

test('Dutch planner wall time is converted to UTC across summer and winter time', () => {
  assert.equal(rwAmsterdamWallTimeIso('2026-09-05', '10:37'), '2026-09-05T08:37:00.000Z');
  assert.equal(rwAmsterdamWallTimeIso('2026-01-05', '10:37'), '2026-01-05T09:37:00.000Z');
  assert.equal(rwAmsterdamWallTimeIso('2026-09-05', '10:37', 90), '2026-09-05T10:07:00.000Z');
});

test('new trip keeps the planner home visible over stale native journey data', () => {
  assert.match(candidateSource, /rwPlannerUiState\.forceHome=true/);
  assert.match(candidateSource, /if\(rwPlannerUiState\.forceHome\|\|!js\.length\)/);
  assert.match(candidateSource, /rwPlannerUiState\.forceHome=false;\s*rememberPlansJson/);
});

test('resolved FareGroups can provide the hero total when native fareInfo is incomplete', () => {
  assert.match(candidateSource, /const detailedSegments=journeyReady\s*\? pricedSegmentsQuick\(s,picks\.selected\)\s*:\s*\[\]/);
  assert.doesNotMatch(candidateSource, /journeyReady && rwOfficialJourneyFareInfo\(picks\.selected\)\s*\? pricedSegmentsQuick/);
  const totals = segmentTotals([
    { mode: 'Trein', fare: { value: 12.45, source: '9292 journey fareInfo' } },
    { mode: 'Veerboot', fare: { value: 32.68, source: 'Rederij Doeksen tarieven personen 2026' } },
    { mode: 'Veerboot', fare: { value: 11.31, source: 'Rederij Doeksen tarieven personen 2026' } }
  ]);
  assert.equal(totals.exact, 56.44);
  assert.equal(totals.min, 56.44);
  assert.equal(totals.max, 56.44);
  assert.equal(totals.unknown, 0);
  assert.equal(totals.complete, true);
});

test('an explicit ReisWijzer journey choice outranks the stale native DOM selection', () => {
  assert.match(candidateSource, /let selectedId=rwExplicitJourneyId&&byId\.has\(rwExplicitJourneyId\)\?rwExplicitJourneyId:''/);
  assert.match(candidateSource, /function rwNavigateToJourney\(journey\)[\s\S]*?rwExplicitJourneyId=id/);
  assert.match(candidateSource, /if\(rwExplicitJourneyId&&!previewIds\.has\(rwExplicitJourneyId\)\)rwExplicitJourneyId=''/);
  assert.match(candidateSource, /rwResetToPlannerHome\(\)[\s\S]*?rwExplicitJourneyId=''/);
});

test('journey recommendations and alternatives use one selectable list', () => {
  assert.doesNotMatch(candidateSource, /function recommendationCards/);
  assert.doesNotMatch(candidateSource, /function pickCard/);
  assert.match(candidateSource, /\$\{selectableJourneyList\(js,picks,s,operators\)\}/);
  assert.match(candidateSource, /journeyBadges\(j,picks,s,operators\)/);
});

test('a new direct plan keeps its loading view until plans and journey are ready', () => {
  assert.match(candidateSource, /rwPlannerUiState\.directPlanning=true;\s*rwPlannerUiState\.forceHome=false/);
  assert.match(candidateSource, /if\(first\?\.id\)await rwLoadJourneyDirect\(first\.id\);\s*rwPlannerUiState\.directPlanning=false;\s*renderBusy=false;\s*await render\(\)/);
  assert.match(candidateSource, /if\(rwPlannerUiState\.directPlanning\)return;\s*renderBusy=true/);
});

test('profile presents one save action and groups secondary controls as advanced', () => {
  const start = candidateSource.indexOf('function subscriptionForm');
  const end = candidateSource.indexOf('function wireSettings', start);
  const profileSource = candidateSource.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(profileSource, /rwSaveTop/);
  assert.doesNotMatch(profileSource, /Abonnementen & profiel/);
  assert.equal((profileSource.match(/id="rwSave"/g) || []).length, 1);
  assert.match(profileSource, /rw-advanced-profile/);
  assert.match(profileSource, /⚙ Geavanceerd/);
  assert.match(profileSource, /Wijzigingen opslaan/);
});

test('candidate architecture has no shadowed function declarations or retired planner paths', () => {
  const declarations = [...candidateSource.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)]
    .map(match => match[1]);
  const duplicates = declarations.filter((name, index) => declarations.indexOf(name) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
  for (const retiredName of [
    'plannerState',
    'segmentModel',
    'segmentProgress',
    'statusBadgeHtml',
    'rwCloakNativePlanner',
    'rwRenderOwnSuggestions'
  ]) {
    assert.doesNotMatch(candidateSource, new RegExp(`function\\s+${retiredName}\\s*\\(`));
  }
});

test('planner supports recent routes, favorites, editing and a reversed return journey', () => {
  assert.match(candidateSource, /RW_RECENT_ROUTES_KEY='recentRoutes'/);
  assert.match(candidateSource, /RW_FAVORITE_ROUTES_KEY='favoriteRoutes'/);
  assert.match(candidateSource, /function rwRememberCurrentRoute\(\)/);
  assert.match(candidateSource, /data-rw-stored-route=/);
  assert.match(candidateSource, /data-rw-home>Wijzig reis/);
  assert.match(candidateSource, /data-rw-return data-rw-selected-journey=/);
  assert.match(candidateSource, /Kies heenreis & plan terug/);
  assert.match(candidateSource, /const nextLeg=rwFlightResultLeg\(\)==='inbound'\?'outbound':'inbound'/);
  assert.match(candidateSource, /rwPrepareFlightTransferLeg\(nextLeg,panel,null\)/);
  assert.match(candidateSource, /rwApplyStoredRoute\(route,true\)/);
});

test('result explains partial prices and surfaces journey warnings', () => {
  assert.match(candidateSource, /function rwJourneyWarnings\(journey\)/);
  assert.match(candidateSource, /Krappe overstap van/);
  assert.match(candidateSource, /rw-price-explain/);
  assert.match(candidateSource, /ReisWijzer toont alleen het betrouwbare deel/);
  assert.match(candidateSource, /rw-journey-warning/);
});

test('profile summary and narrow-screen result layout stay compact', () => {
  assert.match(candidateSource, /function rwProfileSummary\(s\)/);
  assert.match(candidateSource, /Profiel & abonnementen[\s\S]*?rwProfileSummary\(s\)/);
  assert.match(candidateSource, /@media\(max-width:760px\)\{\.rw-route-head/);
});

test('planner keeps secondary information compact and optional', () => {
  assert.match(candidateSource, /<details class="rw-health-strip/);
  assert.match(candidateSource, /healthy\?'✓ Verbonden':title/);
  assert.match(candidateSource, /<details class="rw-quick-panel"><summary>Opgeslagen reizen/);
  assert.match(candidateSource, />Reisvoorkeuren<\/button>/);
  assert.match(candidateSource, /id="rwPlannerStatus" class="rw-note"><\/div>/);
  assert.match(candidateSource, /\.rw-note:empty\{display:none\}/);
  assert.match(candidateSource, /<details class="rw-planner-moment"/);
  assert.match(candidateSource, /id="rwPlannerMomentSummary"/);
  assert.match(candidateSource, /updateMomentSummary/);
});

test('only the selected journey receives a native-card detail fallback', () => {
  assert.match(candidateSource, /function rwLoadSelectedJourneyViaNativeCard\(id\)/);
  assert.match(candidateSource, /store\.domById\.get\(String\(id\)\)/);
  assert.match(candidateSource, /card\.click\(\)/);
  assert.match(candidateSource, /rwWaitForJourneyCache\(id,10000\)/);
  assert.match(candidateSource, /await rwLoadSelectedJourneyViaNativeCard\(id\)/);
  assert.doesNotMatch(candidateSource, /Promise\.all\([^)]*previews[^)]*rwLoadJourneyDirect/);
});

test('selected journey details are compact and collapsed by default', () => {
  assert.match(candidateSource, /<details class="rw-journey-details" \$\{rwOpenJourneyDetailsId===picks\.selected\.id\?'open':''\}><summary>/);
  assert.match(candidateSource, /Reisverloop en prijsopbouw/);
  assert.match(candidateSource, /voertuigdelen<\/span><span>\$\{rwPricedFareGroups/);
  assert.match(candidateSource, /Details bekijken \+/);
  assert.doesNotMatch(candidateSource, /<details class="rw-journey-details" open/);
});

test('alternative journeys render as compact comparison rows', () => {
  assert.match(candidateSource, /class="rw-result-btn rw-result-row/);
  assert.match(candidateSource, /class="rw-result-time"/);
  assert.match(candidateSource, /class="rw-result-summary"/);
  assert.match(candidateSource, /class="rw-result-price"/);
  assert.match(candidateSource, /grid-template-columns:minmax\(115px,auto\) minmax\(220px,1fr\) auto/);
});

test('alternative journey list initially shows at most four rows', () => {
  assert.match(candidateSource, /const selectedFirst=\[\.\.\.sorted\]\.sort/);
  assert.match(candidateSource, /const visible=selectedFirst\.slice\(0,4\)/);
  assert.match(candidateSource, /const additional=selectedFirst\.slice\(4\)/);
  assert.match(candidateSource, /<details class="rw-additional-journeys">/);
  assert.match(candidateSource, /Toon nog \$\{additional\.length\}/);
});

test('selecting an alternative opens and scrolls to its loaded details', () => {
  assert.match(candidateSource, /rwOpenJourneyDetailsId=id/);
  assert.match(candidateSource, /rwOpenJourneyDetailsId===picks\.selected\.id\?'open':''/);
  assert.match(candidateSource, /journeyReady&&rwOpenJourneyDetailsId===picks\.selected\.id/);
  assert.match(candidateSource, /journeyDetails\?\.scrollIntoView\(\{behavior:'smooth',block:'start'\}\)/);
});

test('result header converts the UTC request timestamp back to Dutch local time', () => {
  assert.match(candidateSource, /function rwDutchRequestDateTime\(value\)/);
  assert.match(candidateSource, /timeZone:'Europe\/Amsterdam'/);
  assert.match(candidateSource, /hourCycle:'h23'/);
  assert.doesNotMatch(candidateSource, /dt\.match\(\/T\(\\d\{2\}\):\(\\d\{2\}\)\//);
});

test('car comparison prefers exact 9292 coordinates and safe place geocoding', () => {
  assert.match(candidateSource, /function rwCoordinatesFromLocation\(value\)/);
  assert.match(candidateSource, /coordinates:rwCoordinatesFromLocation\(obj\.latLong/);
  assert.match(candidateSource, /const direct=rwCoordinatesFromLocation\(location\?\.coordinates\|\|location\?\.latLong\)/);
  assert.match(candidateSource, /if\(type==='woonplaats'\)n\+=25/);
  assert.match(candidateSource, /type==='adres'\)n\+=addressLike\?15:-10/);
  assert.match(candidateSource, /geocode\(fromLocation\),geocode\(toLocation\)/);
});

test('operator metadata is not rendered as a disruption warning', () => {
  assert.match(candidateSource, /const informational=t=>/);
  assert.match(candidateSource, /HTM\|RET\|GVB\|EBS\|Qbuzz/);
  assert.match(candidateSource, /if\(!informational\(textOf\(v\)\)\)add\(v\)/);
});

test('document-start boot shield prevents native 9292 flashes', () => {
  assert.match(candidateSource, /function rwInstallBootShield\(\)/);
  assert.match(candidateSource, /body>\*:not\(#\$\{PANEL_ID\}\)\{visibility:hidden!important\}/);
  assert.match(candidateSource, /classList\.remove\('rw-booting'\)/);
  assert.match(candidateSource, /setTimeout\(\(\)=>document\.documentElement\?\.classList\.remove\('rw-booting'\),8000\)/);
  assert.match(candidateSource, /setTimeout\(render,0\)/);
});

test('Weekend Wegwijzer transfer validates input and keeps flight and OV prices separate', () => {
  assert.match(candidateSource, /function rwReadFlightTransfer\(hash=location\.hash\)/);
  assert.match(candidateSource, /raw\?\.v!==1\|\|raw\?\.source!=='weekend-wegwijzer'/);
  assert.match(candidateSource, /airportBufferMinutes/);
  assert.match(candidateSource, /postLandingMinutes/);
  assert.match(candidateSource, /De vluchtprijs blijft apart van het OV-tarief/);
  assert.match(candidateSource, /data-rw-flight-leg="outbound"/);
  assert.match(candidateSource, /data-rw-flight-leg="inbound"/);
  assert.match(candidateSource, /AMS:\{id:'station-schiphol-airport'/);
  assert.match(candidateSource, /EIN:\{id:'eindhoven\/airport-eindhoven'/);
  assert.match(candidateSource, /RTM:\{id:'rotterdam\/rotterdam-the-hague-airport'/);
  assert.match(candidateSource, /GRQ:\{id:'eelde\/groningen-airport-eelde'/);
  assert.match(candidateSource, /RW_DEFAULT_HOME_LOCATION=\{[\s\S]*?id:'station-sneek-noord'/);
  assert.match(candidateSource, /rwPlannerUiState\.selected\[otherRole\]=\{\.\.\.RW_DEFAULT_HOME_LOCATION\}/);
  assert.match(candidateSource, /selected\.from\?\.label\|\|rwPlannerUiState\.selected\.from\?\.displayLabel/);
  assert.match(candidateSource, /selected\.to\?\.label\|\|rwPlannerUiState\.selected\.to\?\.displayLabel/);
  assert.match(candidateSource, /function rwFlightResultProgressHtml\(selected\)/);
  assert.match(candidateSource, /Complete luchthavenreis/);
  assert.match(candidateSource, /rwRememberFlightJourneyChoice\('outbound'/);
  assert.match(candidateSource, /RW_FLIGHT_PROGRESS_KEY='reiswijzer-flight-progress-v1'/);
  assert.match(candidateSource, /Kies deze terugreis & toon compleet overzicht/);
  assert.match(candidateSource, /rwRememberFlightJourneyChoice\('inbound'/);
  assert.match(candidateSource, /data-rw-flight-edit="outbound"/);
  assert.match(candidateSource, /data-rw-flight-edit="inbound"/);
  assert.match(candidateSource, /Jouw complete reis/);
});
