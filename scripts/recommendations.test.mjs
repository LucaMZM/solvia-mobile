import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// Resolve the same root alias used by Expo without starting a native runtime.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const url = new URL('../' + specifier.slice(2) + '.ts', import.meta.url);
      return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { runRecommendationRegressionChecks } = await import(
  '../src/features/recommendations/recommendationRegressionChecks.ts'
);
const { buildWeatherRiskProfileFromPoint, mergeWeatherRiskProfiles } = await import(
  '../src/features/recommendations/weatherRisk.ts'
);
const { getSafeRecommendationLabel, capScoreForRisk } = await import(
  '../src/features/recommendations/recommendationPolicy.ts'
);

const point = {
  timeISO: '2026-08-05T13:00',
  temperatureC: 24,
  apparentTemperatureC: 24,
  weatherCode: 0,
  isDay: true,
  windSpeedKmh: 10,
  windGustKmh: 16,
  uvIndex: 3,
  precipitationProbability: 0,
  precipitationMm: 0,
  cloudCoverPct: 0,
  humidityPct: 55,
};

test('existing recommendation regressions', runRecommendationRegressionChecks);

test('heavy future rain is not a current severe weather alert', () => {
  const risk = buildWeatherRiskProfileFromPoint(point, [
    { ...point, timeISO: '2026-08-05T14:00', precipitationMm: 2, weatherCode: 61 },
  ]);
  assert.equal(risk.flags.heavyRain, false);
  assert.equal(risk.flags.rainNow, false);
  assert.equal(risk.flags.rainSoon, true);
  assert.equal(getSafeRecommendationLabel('caminar', risk, 95), 'Mejor corto');
});

test('high UV requires protection and caps sun exposure score', () => {
  const risk = buildWeatherRiskProfileFromPoint({ ...point, uvIndex: 8 });
  assert.equal(risk.flags.highUv, true);
  assert.equal(getSafeRecommendationLabel('tomar_sol', risk, 100), 'Con protección');
  assert.equal(capScoreForRisk('tomar_sol', 100, risk), 64);
});

test('route risk preserves a storm at any sampled location', () => {
  const clear = buildWeatherRiskProfileFromPoint(point);
  const storm = buildWeatherRiskProfileFromPoint({ ...point, weatherCode: 95 });
  const risk = mergeWeatherRiskProfiles([clear, storm]);
  assert.equal(risk.flags.stormNow, true);
  assert.equal(risk.severity, 'severe');
  assert.equal(getSafeRecommendationLabel('caminar', risk, 100), 'No recomendado');
});

test('missing route data cannot produce a strong recommendation', () => {
  const risk = mergeWeatherRiskProfiles([]);
  assert.equal(risk.flags.dataUncertain, true);
  assert.notEqual(getSafeRecommendationLabel('caminar', risk, 100), 'Recomendado');
});
