import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { filterStatisticsPlays, getStatisticsYears } from "../src/utils/statisticsPeriod.js";

const require = createRequire(import.meta.url);

function loadModule(path, mocks, external = []) {
  const code = buildSync({
    entryPoints: [new URL(path, import.meta.url).pathname],
    bundle: true,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    external: ["react", "react/jsx-runtime", ...external],
    write: false,
  }).outputFiles[0].text;
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(
    (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
    module,
    module.exports,
  );
  return module.exports;
}

const at = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour).getTime();
const plays = [
  { id: "one", groupId: "g", playedAt: at(2024, 12, 31, 23), playedGameIds: ["a"], participantIds: ["u"], resultMode: "ranked", placements: [{ userId: "u", place: 1 }] },
  { id: "two", groupId: "g", playedAt: at(2025, 1, 1, 0), playedGameIds: ["b"], participantIds: ["u"], resultMode: "coop-loss" },
  { id: "undated", groupId: "g", playedAt: null, playedGameIds: ["a"], participantIds: ["u"], resultMode: "coop-win" },
];

test("periods use local session years, omit invalid dates, and retain all records for all time", () => {
  const records = [...plays, { playedAt: "invalid" }, { playedAt: { toMillis: () => at(2023, 5, 1) } }];
  assert.deepEqual(getStatisticsYears(records), [2025, 2024, 2023]);
  assert.deepEqual(filterStatisticsPlays(records, "2024"), [plays[0]]);
  assert.deepEqual(filterStatisticsPlays(records, "2025"), [plays[1]]);
  assert.deepEqual(filterStatisticsPlays(records, "2022"), []);
  assert.deepEqual(filterStatisticsPlays(records, "all"), records);
});

function personalAnalytics(period) {
  const states = [
    { scopeUserId: "u", ids: ["g"], ready: true },
    { scopeKey: "u:g", byGroup: new Map([["g", plays]]), ready: true },
    { scopeUserId: "u", rows: [plays[0]], ready: true },
    { byId: new Map([["a", { title: "Alpha", tags: ["Strategy"] }], ["b", { title: "Beta", tags: ["Co-op"] }]]), ready: true },
    { scopeUserId: "u", gameIds: new Set(["a"]), ready: true },
    { scopeUserId: "u", byGameId: new Map([["a", 5]]), ready: true },
  ];
  const react = { ...React, useState: () => [states.shift(), () => {}], useEffect: () => {}, useMemo: (fn) => fn() };
  const { useUserAnalytics } = loadModule("../src/hooks/useUserAnalytics.js", {
    react,
    "firebase/firestore": {},
    "../firebase": { db: {} },
  }, ["firebase/firestore", "../firebase"]);
  return useUserAnalytics("u", period);
}

test("personal statistics filter before aggregation and deduplicate guest plays", () => {
  const all = personalAnalytics("all");
  assert.equal(all.loading, false);
  assert.deepEqual(all.years, [2025, 2024]);
  assert.equal(all.analytics.totalSessions, 3);
  assert.equal(all.analytics.coopSessions, 2);
  assert.equal(all.analytics.mostPlayedGame.title, "Alpha");

  const yearly = personalAnalytics("2024").analytics;
  assert.equal(yearly.totalSessions, 1);
  assert.equal(yearly.rankedSessions, 1);
  assert.equal(yearly.winRate, 1);
  assert.equal(yearly.coopSessions, 0);
  assert.deepEqual(yearly.gameTypes, [{ tag: "Strategy", count: 1 }]);
  assert.equal(personalAnalytics("2025").analytics.coopLosses, 1);
  assert.equal(personalAnalytics("2023").analytics.lastPlayedAt, null);
});

function renderPersonal(period) {
  let requestedPeriod;
  const react = { ...React, useState: () => [period, () => {}], useMemo: (fn) => fn() };
  const UserAnalyticsPanel = loadModule("../src/components/UserAnalyticsPanel.jsx", {
    react,
    "../hooks/useUserAnalytics": {
      useUserAnalytics: (userId, selectedPeriod) => {
        assert.equal(userId, "u");
        requestedPeriod = selectedPeriod;
        return personalAnalytics(selectedPeriod);
      },
    },
  }, ["../hooks/useUserAnalytics"]).default;
  const markup = renderToStaticMarkup(React.createElement(UserAnalyticsPanel, { userId: "u" }));
  assert.equal(requestedPeriod, period);
  return markup;
}

test("personal statistics show the selected period and keep current ratings out of yearly views", () => {
  const all = renderPersonal("all");
  assert.match(all, /value="2024"/);
  assert.match(all, /Total sessions<\/div><div[^>]*>3<\/div>/);
  assert.match(all, /Current ratings for games in your collection/);

  const yearly = renderPersonal("2024");
  assert.match(yearly, /Total sessions<\/div><div[^>]*>1<\/div>/);
  assert.match(yearly, /Alpha/);
  assert.doesNotMatch(yearly, /Beta|Rated games/);
  assert.match(renderPersonal("2023"), /No recorded sessions in 2023/);
});

function renderGroup(period, props = {}) {
  const react = { ...React, useState: () => [period, () => {}], useMemo: (fn) => fn() };
  const GroupStatisticsPanel = loadModule("../src/components/GroupStatisticsPanel.jsx", { react }).default;
  return renderToStaticMarkup(React.createElement(GroupStatisticsPanel, {
    sessionHistory: plays,
    games: [{ id: "a", title: "Alpha" }, { id: "b", title: "Beta" }],
    currentUserId: "u",
    ...props,
  }));
}

test("group statistics and selector reflect the chosen period, including an empty year", () => {
  const all = renderGroup("all");
  assert.match(all, /Statistics period/);
  assert.match(all, /value="2025"/);
  assert.match(all, /value="2024"/);
  assert.match(all, /Total sessions<\/div><div[^>]*>3<\/div>/);

  const yearly = renderGroup("2024");
  assert.match(yearly, /Total sessions<\/div><div[^>]*>1<\/div>/);
  assert.match(yearly, /Alpha/);
  assert.doesNotMatch(yearly, /Beta/);
  assert.match(yearly, /Win rate<\/div><div[^>]*>100%<\/div>/);
  assert.match(yearly, /Co-op sessions<\/div><div[^>]*>0<\/div>/);
  const empty = renderGroup("2023");
  assert.match(empty, /No recorded sessions in 2023/);
  assert.match(empty, /value="all"/);
});

test("group statistics distinguish loading and failed history from an empty history", () => {
  assert.match(renderGroup("all", { loading: true }), /role="status"[^>]*>Loading session history/);
  const failed = renderGroup("all", { error: new Error("offline"), onRetry: () => {} });
  assert.match(failed, /role="alert"/);
  assert.match(failed, />Retry<\/button>/);
});
