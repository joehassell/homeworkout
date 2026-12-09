// Workout generator: body-region focus (include / increase / exclude).
(function () {
  'use strict';
  const G = (window.App = window.App || {}).generator = window.App.generator || {};

  G.catFocusState = function (cat, focus) {
    const REGIONS = G.REGIONS;
    // Check 'upper' region first for push/pull categories (acts as a master toggle)
    const upperCats = REGIONS.upper || [];
    if (upperCats.includes(cat)) {
      const upperState = focus.upper || 'include';
      if (upperState === 'exclude') return 'exclude';
      // Also check the specific sub-region (push/pull)
      for (const [region, cats] of Object.entries(REGIONS)) {
        if (region === 'upper') continue;
        if (cats.includes(cat)) {
          const subState = focus[region] || 'include';
          if (subState === 'exclude') return 'exclude';
          // Boost if either upper or sub-region is set to increase
          if (upperState === 'increase' || subState === 'increase') return 'increase';
          return 'include';
        }
      }
      return upperState;
    }
    // Non-upper categories
    for (const [region, cats] of Object.entries(REGIONS)) {
      if (region === 'upper') continue;
      if (cats.includes(cat)) return focus[region] || 'include';
    }
    return 'include';
  };

  G.focusWeight = function (exercise, focus) {
    const s = G.catFocusState(exercise.cat, focus);
    if (s === 'exclude') return 0;
    if (s === 'increase') return 2;
    return 1;
  };

  // Expand a pool by focus weight, then shuffle, then dedupe by name preserving order.
  G.focusOrderedPool = function (pool, focus) {
    return G.weightedShuffle(pool, e => G.focusWeight(e, focus));
  };
})();
